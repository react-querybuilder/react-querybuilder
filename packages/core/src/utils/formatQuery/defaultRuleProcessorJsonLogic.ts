import type {
  JsonLogicVar,
  RQBJsonLogic,
  RuleProcessor,
  RuleType,
  ValueProcessorOptions,
} from '../../types';
import { toArray } from '../arrayUtils';
import { isRuleGroup } from '../isRuleGroup';
import { lc } from '../misc';
import { defaultRuleGroupProcessorJsonLogic } from './defaultRuleGroupProcessorJsonLogic';
import { scopeSubquery, toStringOperand } from './internalUtils';
import {
  isValidValue,
  processMatchMode,
  regexFallbackRule,
  sanitizeRegexFlags,
  shouldRenderAsNumber,
  parseNumberForFormat,
} from './utils';

const convertOperator = (op: '<' | '<=' | '=' | '!=' | '>' | '>=') =>
  op
    .replace(/^(=)$/, '$1=')
    .replace(/^notnull$/i, '!=')
    .replace(/^null$/i, '==') as '<' | '<=' | '==' | '!=' | '===' | '!==' | '>' | '>=';

const negateIfNotOp = (op: string, jsonRule: RQBJsonLogic) =>
  op.startsWith('not') || op.startsWith('doesnot') ? { '!': jsonRule } : jsonRule;

/**
 * Custom JsonLogic operation for the `regex` operator emitted by `matches`/`doesNotMatch`
 * rules (`{ "regex": [{ "var": "f" }, "pattern", "flags"] }`). Unanchored. Returns `false`
 * for non-string inputs or invalid patterns.
 *
 * ```ts
 * jsonLogic.add_operation('regex', jsonLogicRegexOperator.regex);
 * ```
 *
 * @group Export
 */
export const jsonLogicRegexOperator: Record<
  'regex',
  (a: unknown, pattern: unknown, flags?: unknown) => boolean
> = {
  regex: (a, pattern, flags) => {
    if (typeof a !== 'string' || typeof pattern !== 'string') return false;
    try {
      return new RegExp(pattern, sanitizeRegexFlags(flags)).test(a);
    } catch {
      return false;
    }
  },
};

/** Subquery condition; a lone rule isn't wrapped in a group unless negated */
const processSubquery = (rule: RuleType, options: ValueProcessorOptions): RQBJsonLogic => {
  const [rg, subqueryOptions] = scopeSubquery(rule, options, {
    ruleProcessor: defaultRuleProcessorJsonLogic,
  });
  const condition = defaultRuleGroupProcessorJsonLogic(rg, subqueryOptions);
  return condition && rg.rules.length === 1 && !rg.not && !isRuleGroup(rg.rules[0])
    ? (Object.values(condition)[0] as [RQBJsonLogic])[0]
    : condition;
};

/**
 * Default rule processor used by {@link formatQuery} for "jsonlogic" format.
 *
 * @group Export
 */
export const defaultRuleProcessorJsonLogic: RuleProcessor = (rule, options = {}): RQBJsonLogic => {
  const { field, operator, value, valueSource } = rule;
  const { bigIntOnOverflow, parseNumbers, preserveValueOrder } = options;
  const valueIsField = valueSource === 'field';
  const fieldObject: JsonLogicVar = { var: field };
  const fieldOrNumberRenderer = (v: unknown) =>
    valueIsField
      ? { var: `${v}` }
      : shouldRenderAsNumber(v, parseNumbers)
        ? parseNumberForFormat(v, { parseNumbers, bigIntOnOverflow })
        : v;

  const matchEval = processMatchMode(rule);

  if (matchEval === false) {
    return false;
  } else if (matchEval) {
    const { mode, threshold } = matchEval;
    const condition = processSubquery(rule, options);
    // Every subquery rule was omitted (or there are none)
    if (condition === undefined) return false;

    switch (mode) {
      case 'all':
      case 'none':
      case 'some':
        return {
          [mode]: [{ var: field }, condition],
        } as RQBJsonLogic;

      case 'atleast':
      case 'atmost':
      case 'exactly': {
        const op = mode === 'atleast' ? '>=' : mode === 'atmost' ? '<=' : '==';

        const filteredCount = {
          reduce: [
            {
              filter: [{ var: field }, condition],
            },
            { '+': [1, { var: 'accumulator' }] },
            0,
          ],
        };

        if (threshold > 0 && threshold < 1) {
          const totalCount = {
            reduce: [{ var: field }, { '+': [1, { var: 'accumulator' }] }, 0],
          };
          return { [op]: [filteredCount, { '*': [totalCount, threshold] }] } as RQBJsonLogic;
        }
        return { [op]: [filteredCount, threshold] } as RQBJsonLogic;
      }
    }
  }

  const operatorLC = lc(operator);
  // Operand of string operators. Parsing would change what they match, except "contains" also
  // checks array membership, so canonical numeric strings are parsed there.
  const stringOperand = (parseCanonical?: boolean) => {
    const operand = Array.isArray(value) ? toStringOperand(value) : value;
    if (valueIsField) return fieldOrNumberRenderer(operand);
    // Don't parse joined items as one number, e.g. `['1', '234']` as `1,234`
    if (!parseCanonical || (Array.isArray(value) && value.length > 1)) return operand;
    const parsed = fieldOrNumberRenderer(operand);
    // Unchanged objects may not be stringifiable
    return parsed === operand || String(parsed) === String(operand) ? parsed : operand;
  };

  if (operatorLC === 'matches' || operatorLC === 'doesnotmatch') {
    if (valueIsField) return defaultRuleProcessorJsonLogic(regexFallbackRule(rule), options);
    const flags = sanitizeRegexFlags(rule.regexFlags);
    return negateIfNotOp(operatorLC, {
      regex: [
        fieldObject,
        valueSource === 'parameter' ? { var: value } : `${value}`,
        ...(flags ? [flags] : []),
      ],
    } as unknown as RQBJsonLogic);
  }

  switch (operatorLC) {
    case '<':
    case '<=':
    case '=':
    case '!=':
    case '>':
    case '>=':
      return {
        [convertOperator(operatorLC)]: [fieldObject, fieldOrNumberRenderer(value)],
      } as RQBJsonLogic;

    case 'null':
    case 'notnull': {
      return {
        [`${operatorLC === 'notnull' ? '!' : '='}=`]: [fieldObject, null],
      } as RQBJsonLogic;
    }

    case 'in':
    case 'notin': {
      const valueAsArray = toArray(value).map(v => fieldOrNumberRenderer(v));
      return negateIfNotOp(operatorLC, { in: [fieldObject, valueAsArray] });
    }

    case 'between':
    case 'notbetween': {
      const valueAsArray = toArray(value);
      if (
        valueAsArray.length >= 2 &&
        isValidValue(valueAsArray[0]) &&
        isValidValue(valueAsArray[1])
      ) {
        type ValueAsArray = (string | number | { var: string | number })[];
        let [first, second]: ValueAsArray = valueAsArray;
        // For backwards compatibility, default to parsing numbers for between operators
        // unless parseNumbers is explicitly set to false
        const shouldParseNumbers = !(parseNumbers === false);
        if (
          !valueIsField &&
          shouldRenderAsNumber(first, shouldParseNumbers) &&
          shouldRenderAsNumber(second, shouldParseNumbers)
        ) {
          const firstNum = parseNumberForFormat(first, {
            parseNumbers: shouldParseNumbers,
            bigIntOnOverflow,
          });
          const secondNum = parseNumberForFormat(second, {
            parseNumbers: shouldParseNumbers,
            bigIntOnOverflow,
          });
          if (!preserveValueOrder && secondNum < firstNum) {
            const tempNum = secondNum;
            second = firstNum;
            first = tempNum;
          } else {
            first = firstNum;
            second = secondNum;
          }
        } else if (valueIsField) {
          first = { var: first };
          second = { var: second };
        }
        const jsonRule: RQBJsonLogic = { '<=': [first, fieldObject, second] };
        return negateIfNotOp(operatorLC, jsonRule);
      }
      return false;
    }

    case 'contains':
    case 'doesnotcontain': {
      const jsonRule: RQBJsonLogic = {
        in: [stringOperand(true), fieldObject],
      };
      return negateIfNotOp(operatorLC, jsonRule);
    }

    case 'beginswith':
    case 'doesnotbeginwith': {
      const jsonRule: RQBJsonLogic = {
        startsWith: [fieldObject, stringOperand()],
      };
      return negateIfNotOp(operatorLC, jsonRule);
    }

    case 'endswith':
    case 'doesnotendwith': {
      const jsonRule: RQBJsonLogic = {
        endsWith: [fieldObject, stringOperand()],
      };
      return negateIfNotOp(operatorLC, jsonRule);
    }
  }
  return false;
};
