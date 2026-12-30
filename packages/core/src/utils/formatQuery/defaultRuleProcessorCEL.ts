import type { FormatQueryFinalOptions, RuleGroupType, RuleProcessor } from '../../types';
import { toArray, trimIfString } from '../arrayUtils';
import { lc, nullOrUndefinedOrEmpty } from '../misc';
import { parseNumber } from '../parseNumber';
import { transformQuery } from '../transformQuery';
import { defaultRuleGroupProcessorCEL } from './defaultRuleGroupProcessorCEL';
import { escapeNewlines, getNonFiniteLiteral } from './internalUtils';
import { toPlainNumber } from './toPlainNumber';
import {
  getSubqueryElementAlias,
  processMatchMode,
  shouldRenderAsNumber,
  toInlineFlagsRegex,
} from './utils';

const shouldNegate = (op: string) => op.startsWith('not') || op.startsWith('doesnot');

const nonFiniteCEL = ['double("NaN")', 'double("Infinity")', 'double("-Infinity")'] as const;

const minInt64 = BigInt('-9223372036854775808');
const maxInt64 = BigInt('9223372036854775807');
const maxUint64 = BigInt('18446744073709551615');

// Unsuffixed integer literals are `int`s (64-bit) in CEL; larger values need `u` or `.0`
const toCELNumber = (v: unknown) => {
  const s = `${trimIfString(v)}`;
  if (!/^[+-]?\d+$/.test(s)) return s;
  const n = BigInt(s);
  if (n >= minInt64 && n <= maxInt64) return s;
  return typeof v !== 'number' && n > 0 && n <= maxUint64 ? `${s}u` : `${s}.0`;
};

const escapeDoubleQuotes = (v: unknown, escapeQuotes?: boolean) =>
  escapeNewlines(escapeQuotes ? `${v}`.replaceAll(/(["\\])/g, '\\$1') : `${v}`);

/**
 * Default rule processor used by {@link formatQuery} for "cel" format.
 *
 * @group Export
 */
export const defaultRuleProcessorCEL: RuleProcessor = (
  rule,
  // v8 ignore next
  opts = {}
) => {
  const { escapeQuotes, parseNumbers, preserveValueOrder } = opts;
  const { field, operator, value, valueSource } = rule;
  // Paradigm A: parameters render as bare variable references (like field sources),
  // since CEL has no external bind-parameter concept.
  const valueIsField = valueSource === 'field' || valueSource === 'parameter';
  const operatorTL = lc(operator === '=' ? '==' : operator);
  const shouldRenderBare = (v: unknown) =>
    typeof v === 'number' ||
    typeof v === 'boolean' ||
    typeof v === 'bigint' ||
    shouldRenderAsNumber(v, parseNumbers);
  const renderBare = (v: unknown) =>
    getNonFiniteLiteral(v, nonFiniteCEL, parseNumbers) ??
    toCELNumber(shouldRenderAsNumber(v, parseNumbers) ? toPlainNumber(v, parseNumbers) : v);

  const matchEval = processMatchMode(rule);

  if (matchEval === false) {
    return '';
  } else if (matchEval) {
    const { mode, threshold } = matchEval;

    const subqueryDepth = opts.subqueryDepth ?? 0;
    const arrayElementAlias = getSubqueryElementAlias(subqueryDepth);

    const celQuery = transformQuery(rule.value as RuleGroupType, {
      ruleProcessor: r => ({
        ...r,
        field: `${arrayElementAlias}${r.field ? `.${r.field}` : ''}`,
      }),
    });
    const nestedArrayFilter = defaultRuleGroupProcessorCEL(celQuery, {
      ...(opts as FormatQueryFinalOptions),
      subqueryDepth: subqueryDepth + 1,
    });

    switch (mode) {
      case 'all':
        return `${field}.all(${arrayElementAlias}, ${nestedArrayFilter})`;

      case 'none':
      case 'some':
        return `${mode === 'none' ? '!' : ''}${field}.exists(${arrayElementAlias}, ${nestedArrayFilter})`;

      case 'atleast':
      case 'atmost':
      case 'exactly': {
        const totalCount = `double(${field}.size())`;
        const filteredCount = `${field}.filter(${arrayElementAlias}, ${nestedArrayFilter}).size()`;

        const op = mode === 'atleast' ? '>=' : mode === 'atmost' ? '<=' : '==';

        if (threshold > 0 && threshold < 1) {
          return `double(${filteredCount}) ${op} (${totalCount} * ${threshold})`;
        }
        return `${filteredCount} ${op} ${threshold}`;
      }
    }
  }

  switch (operatorTL) {
    case '<':
    case '<=':
    case '==':
    case '!=':
    case '>':
    case '>=':
      return `${field} ${operatorTL} ${
        valueIsField
          ? trimIfString(value)
          : shouldRenderBare(value)
            ? renderBare(value)
            : `"${escapeDoubleQuotes(value, escapeQuotes)}"`
      }`;

    case 'contains':
    case 'doesnotcontain': {
      const negate = shouldNegate(operatorTL) ? '!' : '';
      return `${negate}${field}.contains(${
        valueIsField ? trimIfString(value) : `"${escapeDoubleQuotes(value, escapeQuotes)}"`
      })`;
    }

    case 'beginswith':
    case 'doesnotbeginwith': {
      const negate = shouldNegate(operatorTL) ? '!' : '';
      return `${negate}${field}.startsWith(${
        valueIsField ? trimIfString(value) : `"${escapeDoubleQuotes(value, escapeQuotes)}"`
      })`;
    }

    case 'endswith':
    case 'doesnotendwith': {
      const negate = shouldNegate(operatorTL) ? '!' : '';
      return `${negate}${field}.endsWith(${
        valueIsField ? trimIfString(value) : `"${escapeDoubleQuotes(value, escapeQuotes)}"`
      })`;
    }

    case 'matches':
    case 'doesnotmatch': {
      // always escape (backslashes are significant)
      const negate = shouldNegate(operatorTL) ? '!' : '';
      return `${negate}${field}.matches(${
        valueIsField
          ? trimIfString(value)
          : `"${escapeDoubleQuotes(toInlineFlagsRegex(`${value}`, rule.regexFlags), true)}"`
      })`;
    }

    case 'null':
      return `${field} == null`;

    case 'notnull':
      return `${field} != null`;

    case 'in':
    case 'notin': {
      const [prefix, suffix] = shouldNegate(operatorTL) ? ['!(', ')'] : ['', ''];
      const valueAsArray = toArray(value);
      return `${prefix}${field} in [${valueAsArray
        .map(val =>
          valueIsField
            ? `${trimIfString(val)}`
            : shouldRenderBare(val)
              ? `${renderBare(val)}`
              : `"${escapeDoubleQuotes(val, escapeQuotes)}"`
        )
        .join(', ')}]${suffix}`;
    }

    case 'between':
    case 'notbetween': {
      const valueAsArray = toArray(value);
      if (
        valueAsArray.length >= 2 &&
        !nullOrUndefinedOrEmpty(valueAsArray[0]) &&
        !nullOrUndefinedOrEmpty(valueAsArray[1])
      ) {
        const [first, second] = valueAsArray;
        // For backwards compatibility, default to parsing numbers for between operators
        // unless parseNumbers is explicitly set to false
        const shouldParseNumbers = !(parseNumbers === false);
        const firstNum = shouldRenderAsNumber(first, shouldParseNumbers)
          ? parseNumber(first, { parseNumbers: shouldParseNumbers })
          : Number.NaN;
        const secondNum = shouldRenderAsNumber(second, shouldParseNumbers)
          ? parseNumber(second, { parseNumbers: shouldParseNumbers })
          : Number.NaN;
        let firstValue = Number.isNaN(firstNum)
          ? valueIsField
            ? `${first}`
            : `"${escapeDoubleQuotes(first, escapeQuotes)}"`
          : firstNum;
        let secondValue = Number.isNaN(secondNum)
          ? valueIsField
            ? `${second}`
            : `"${escapeDoubleQuotes(second, escapeQuotes)}"`
          : secondNum;

        if (
          !preserveValueOrder &&
          firstValue === firstNum &&
          secondValue === secondNum &&
          secondNum < firstNum
        ) {
          const tempNum = secondNum;
          secondValue = firstNum;
          firstValue = tempNum;
        }

        const render = (raw: unknown, val: unknown) =>
          valueIsField
            ? val
            : (getNonFiniteLiteral(raw, nonFiniteCEL, shouldParseNumbers) ?? toCELNumber(val));
        // Raw values swap along w/ parsed ones
        const [lo, hi] = firstValue === secondNum ? [second, first] : [first, second];

        return operatorTL === 'between'
          ? `(${field} >= ${render(lo, firstValue)} && ${field} <= ${render(hi, secondValue)})`
          : `(${field} < ${render(lo, firstValue)} || ${field} > ${render(hi, secondValue)})`;
      } else {
        return '';
      }
    }
  }
  return '';
};
