import type { RuleProcessor } from '../../types';
import { toArray, trimIfString } from '../arrayUtils';
import { escapeNewlines, orderBetweenValues, renderNumber } from './internalUtils';
import {
  processMatchMode,
  regexFallbackRule,
  shouldRenderAsNumber,
  toInlineFlagsRegex,
} from './utils';

const escapeSingleQuotes = (v: unknown, escapeQuotes?: boolean) =>
  escapeNewlines(escapeQuotes ? `${v}`.replaceAll(/(['\\])/g, '\\$1') : `${v}`);

/**
 * Default rule processor used by {@link formatQuery} for "gremlin" format.
 *
 * Each rule becomes a `.has()` step (or `.hasNot()`/`.has()` for null checks).
 *
 * @group Export
 */
export const defaultRuleProcessorGremlin: RuleProcessor = (
  rule,
  // v8 ignore next
  opts = {}
) => {
  // Match modes are not supported in this format
  if (processMatchMode(rule) !== null) return '';

  const { escapeQuotes, parseNumbers, preserveValueOrder } = opts;
  const { field, operator, value, valueSource } = rule;
  const valueIsField = valueSource === 'field';
  const operatorTL = operator.toLowerCase();

  // Last segment of dotted field names is the property key; always escaped (string literal)
  const prop = escapeSingleQuotes(field.includes('.') ? field.split('.').pop()! : field, true);

  const fmtVal = (v: unknown): string => {
    if (v === null || v === undefined) return 'null';
    if (typeof v === 'boolean' || typeof v === 'bigint') return String(v);
    if (valueIsField) return trimIfString(v) as string;
    if (typeof v === 'number' || shouldRenderAsNumber(v, parseNumbers)) return renderNumber(v);
    return `'${escapeSingleQuotes(v, escapeQuotes)}'`;
  };
  // For string operators, which don't work with numbers etc.
  const fmtStr = (v: unknown): string =>
    valueIsField || v === null || v === undefined
      ? fmtVal(v)
      : `'${escapeSingleQuotes(v, escapeQuotes)}'`;

  switch (operatorTL) {
    case '=':
      return `.has('${prop}', ${fmtVal(value)})`;
    case '!=':
    case '<>':
      return `.has('${prop}', neq(${fmtVal(value)}))`;
    case '<':
      return `.has('${prop}', lt(${fmtVal(value)}))`;
    case '>':
      return `.has('${prop}', gt(${fmtVal(value)}))`;
    case '<=':
      return `.has('${prop}', lte(${fmtVal(value)}))`;
    case '>=':
      return `.has('${prop}', gte(${fmtVal(value)}))`;
    case 'contains':
      return `.has('${prop}', containing(${fmtStr(value)}))`;
    case 'doesnotcontain':
      return `.has('${prop}', notContaining(${fmtStr(value)}))`;
    case 'beginswith':
      return `.has('${prop}', startingWith(${fmtStr(value)}))`;
    case 'doesnotbeginwith':
      return `.has('${prop}', notStartingWith(${fmtStr(value)}))`;
    case 'endswith':
      return `.has('${prop}', endingWith(${fmtStr(value)}))`;
    case 'doesnotendwith':
      return `.has('${prop}', notEndingWith(${fmtStr(value)}))`;
    case 'matches':
    case 'doesnotmatch': {
      if (valueIsField) return defaultRuleProcessorGremlin(regexFallbackRule(rule), opts);
      // TextP.regex = Java find semantics; always escape (backslashes are significant)
      const re = escapeSingleQuotes(toInlineFlagsRegex(`${value}`, rule.regexFlags), true);
      return `.has('${prop}', ${operatorTL === 'matches' ? 'regex' : 'notRegex'}('${re}'))`;
    }
    case 'null':
      return `.hasNot('${prop}')`;
    case 'notnull':
      return `.has('${prop}')`;
    case 'in': {
      const items = toArray(value).map(fmtVal);
      if (!items.length) return '';
      return `.has('${prop}', within(${items.join(', ')}))`;
    }
    case 'notin': {
      const items = toArray(value).map(fmtVal);
      if (!items.length) return '';
      return `.has('${prop}', without(${items.join(', ')}))`;
    }
    case 'between': {
      const arr = toArray(value);
      if (arr.length < 2) return '';
      const [lo, hi] = valueIsField
        ? arr
        : orderBetweenValues(arr, { parseNumbers: !!parseNumbers, preserveValueOrder });
      return `.has('${prop}', between(${fmtVal(lo)}, ${fmtVal(hi)}))`;
    }
    case 'notbetween': {
      const arr = toArray(value);
      if (arr.length < 2) return '';
      const [lo, hi] = valueIsField
        ? arr
        : orderBetweenValues(arr, { parseNumbers: !!parseNumbers, preserveValueOrder });
      return `.has('${prop}', outside(${fmtVal(lo)}, ${fmtVal(hi)}))`;
    }
    default:
      return `.has('${prop}', ${fmtVal(value)})`;
  }
};
