import type {
  FormatQueryFinalOptions,
  JsonLogicVar,
  RQBJsonLogic,
  RuleGroupType,
  RuleProcessor,
} from '../../types';
import { toArray } from '../arrayUtils';
import { isRuleGroup } from '../isRuleGroup';
import { lc } from '../misc';
import { getOption } from '../optGroupUtils';
import { parseNumber } from '../parseNumber';
import { defaultRuleGroupProcessorJsonLogic } from './defaultRuleGroupProcessorJsonLogic';
import {
  isValidValue,
  processMatchMode,
  regexFallbackRule,
  sanitizeRegexFlags,
  shouldRenderAsNumber,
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
const processSubquery = (rg: RuleGroupType, options: Parameters<RuleProcessor>[1] = {}) => {
  const [rule] = rg.rules;
  if (rg.rules.length === 1 && !rg.not && !isRuleGroup(rule)) {
    const result = (options.ruleProcessor ?? defaultRuleProcessorJsonLogic)(rule, {
      ...options,
      fieldData: getOption(options.fields ?? [], rule.field),
      subqueryDepth: (options.subqueryDepth ?? 0) + 1,
    });
    // `null` if omitted, like the group processor
    return !result && rule.match?.mode ? null : result;
  }
  return defaultRuleGroupProcessorJsonLogic(rg, {
    // Defaults for direct calls w/ partial options (formatQuery supplies all of these)
    fields: [],
    validationMap: {},
    validateRule: () => [undefined, undefined] as const,
    getParseNumberBoolean: () =>
      typeof options.parseNumbers === 'boolean' ? options.parseNumbers : undefined,
    ruleProcessor: defaultRuleProcessorJsonLogic,
    ...options,
    subqueryDepth: (options.subqueryDepth ?? 0) + 1,
  } as FormatQueryFinalOptions);
};

/**
 * Default rule processor used by {@link formatQuery} for "jsonlogic" format.
 *
 * @group Export
 */
export const defaultRuleProcessorJsonLogic: RuleProcessor = (rule, options = {}): RQBJsonLogic => {
  const { field, operator, value, valueSource } = rule;
  const { parseNumbers, preserveValueOrder } = options;
  const valueIsField = valueSource === 'field';
  const fieldObject: JsonLogicVar = { var: field };
  const fieldOrNumberRenderer = (v: unknown) =>
    valueIsField
      ? { var: `${v}` }
      : shouldRenderAsNumber(v, parseNumbers)
        ? parseNumber(v, { parseNumbers })
        : v;

  const matchEval = processMatchMode(rule);

  if (matchEval === false) {
    return false;
  } else if (matchEval) {
    const { mode, threshold } = matchEval;
    const condition = processSubquery(value, options);
    // Every subquery rule was omitted
    if (condition === null) return false;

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
          const firstNum = parseNumber(first, { parseNumbers: shouldParseNumbers });
          const secondNum = parseNumber(second, { parseNumbers: shouldParseNumbers });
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
        in: [fieldOrNumberRenderer(value), fieldObject],
      };
      return negateIfNotOp(operatorLC, jsonRule);
    }

    case 'beginswith':
    case 'doesnotbeginwith': {
      const jsonRule: RQBJsonLogic = {
        startsWith: [fieldObject, fieldOrNumberRenderer(value)],
      };
      return negateIfNotOp(operatorLC, jsonRule);
    }

    case 'endswith':
    case 'doesnotendwith': {
      const jsonRule: RQBJsonLogic = {
        endsWith: [fieldObject, fieldOrNumberRenderer(value)],
      };
      return negateIfNotOp(operatorLC, jsonRule);
    }
  }
  return false;
};
