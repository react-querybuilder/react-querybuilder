import type { RuleProcessor } from '../../types';
import { toArray, trimIfString } from '../arrayUtils';
import { orderBetweenValues } from './internalUtils';
import { toPlainNumber } from './toPlainNumber';
import {
  quoteCypherIdentifier,
  regexFallbackRule,
  shouldRenderAsNumber,
  toInlineFlagsRegex,
} from './utils';

const escapeSingleQuotes = (v: unknown, escapeQuotes?: boolean) =>
  escapeQuotes ? `${v}`.replaceAll(/(['\\])/g, '\\$1') : `${v}`;

/**
 * Default rule processor used by {@link formatQuery} for "cypher" and "gql" formats.
 *
 * @group Export
 */
export const defaultRuleProcessorCypher: RuleProcessor = (
  rule,
  // v8 ignore next
  opts = {}
) => {
  const { escapeQuotes, parseNumbers, preserveValueOrder } = opts;
  const { operator, value, valueSource } = rule;
  const field = quoteCypherIdentifier(rule.field);
  const valueIsField = valueSource === 'field';
  const operatorTL = operator.toLowerCase();

  const fmtVal = (v: unknown): string => {
    if (v === null || v === undefined) return 'null';
    if (typeof v === 'boolean' || typeof v === 'bigint') return String(v);
    if (valueIsField) return quoteCypherIdentifier(trimIfString(v) as string);
    if (typeof v === 'number' || shouldRenderAsNumber(v, parseNumbers))
      return toPlainNumber(v, parseNumbers) as string;
    return `'${escapeSingleQuotes(v, escapeQuotes)}'`;
  };

  switch (operatorTL) {
    case '=':
      return `${field} = ${fmtVal(value)}`;
    case '!=':
    case '<>':
      return `${field} <> ${fmtVal(value)}`;
    case '<':
    case '>':
    case '<=':
    case '>=':
      return `${field} ${operatorTL} ${fmtVal(value)}`;
    case 'contains':
      return `${field} CONTAINS ${fmtVal(value)}`;
    case 'doesnotcontain':
      return `NOT ${field} CONTAINS ${fmtVal(value)}`;
    case 'beginswith':
      return `${field} STARTS WITH ${fmtVal(value)}`;
    case 'doesnotbeginwith':
      return `NOT ${field} STARTS WITH ${fmtVal(value)}`;
    case 'endswith':
      return `${field} ENDS WITH ${fmtVal(value)}`;
    case 'doesnotendwith':
      return `NOT ${field} ENDS WITH ${fmtVal(value)}`;
    case 'matches':
    case 'doesnotmatch': {
      if (valueIsField) return defaultRuleProcessorCypher(regexFallbackRule(rule), opts);
      // `=~` is full-match Java regex; always escape (backslashes are significant)
      const re = escapeSingleQuotes(
        toInlineFlagsRegex(`${value}`, rule.regexFlags, { full: true }),
        true
      );
      return `${operatorTL === 'matches' ? '' : 'NOT '}${field} =~ '${re}'`;
    }
    case 'null':
      return `${field} IS NULL`;
    case 'notnull':
      return `${field} IS NOT NULL`;
    case 'in':
    case 'notin': {
      const values = toArray(value).map(fmtVal);
      if (!values.length) return '';
      const prefix = operatorTL === 'notin' ? 'NOT ' : '';
      return `${prefix}${field} IN [${values.join(', ')}]`;
    }
    case 'between':
    case 'notbetween': {
      const arr = toArray(value);
      if (arr.length < 2) return '';
      const [lo, hi] = valueIsField
        ? arr
        : orderBetweenValues(arr, {
            parseNumbers: !!parseNumbers,
            preserveValueOrder,
          });
      const [low, high] = [fmtVal(lo), fmtVal(hi)];
      const expr = `${low} <= ${field} AND ${field} <= ${high}`;
      return operatorTL === 'notbetween' ? `NOT (${expr})` : expr;
    }
    default:
      return `${field} ${operator} ${fmtVal(value)}`;
  }
};
