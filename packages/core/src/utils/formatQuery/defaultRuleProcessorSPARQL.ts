import type { RuleProcessor } from '../../types';
import { toArray, trimIfString } from '../arrayUtils';
import { getNonFiniteLiteral, orderBetweenValues } from './internalUtils';
import { regexFallbackRule, sanitizeRegexFlags, shouldRenderAsNumber } from './utils';

const escapeDoubleQuotes = (v: unknown, escapeQuotes?: boolean) =>
  typeof v !== 'string' || !escapeQuotes ? `${v}` : v.replaceAll(/(["\\])/g, '\\$1');

const nonFiniteSPARQL = ['"NaN"^^xsd:double', '"INF"^^xsd:double', '"-INF"^^xsd:double'] as const;

// Complete `?var`, `<IRI>`, or `prefix:local` tokens (partial matches could inject syntax)
const sparqlVarRegex = /^\?[\p{L}\d_]+$/u;
const sparqlIRIRegex = /^<[^\s<>"{}|^`\\\p{Cc}]*>$/u;
const sparqlPrefixedNameRegex =
  /^(?:\p{L}[\p{L}\d_-]*(?:\.+[\p{L}\d_-]+)*)?:(?:(?:[\p{L}\d_:]|%[\da-f]{2}|\\[_~.!$&'()*+,;=/?#@%-])(?:[\p{L}\d_:-]|%[\da-f]{2}|\\[_~.!$&'()*+,;=/?#@%-]|\.+(?=[^.]))*)?$/iu;

const isSPARQLTerm = (s: string) =>
  sparqlVarRegex.test(s) || sparqlIRIRegex.test(s) || sparqlPrefixedNameRegex.test(s);

/** Auto-prefix a SPARQL variable name with `?` unless it's already prefixed, a URI, or a prefixed name.
 *
 * @group Export
 */
export const sparqlVar = (name: string): string =>
  /^[?<]/.test(name) || name.includes(':') ? name : `?${name}`;

/**
 * Default rule processor used by {@link formatQuery} for "sparql" format.
 *
 * @group Export
 */
export const defaultRuleProcessorSPARQL: RuleProcessor = (
  rule,
  // v8 ignore next
  opts = {}
) => {
  const { escapeQuotes, parseNumbers, preserveValueOrder } = opts;
  const { field: rawField, operator, value, valueSource } = rule;
  const valueIsField = valueSource === 'field';
  const operatorTL = operator.toLowerCase();
  const field = sparqlVar(rawField);

  const fmtVal = (v: unknown): string => {
    if (v === null || v === undefined) return '""';
    if (typeof v === 'boolean') return `"${v}"^^xsd:boolean`;
    if (typeof v === 'bigint') return String(v);
    if (valueIsField) return sparqlVar(trimIfString(v) as string);
    const nonFinite = getNonFiniteLiteral(v, nonFiniteSPARQL, parseNumbers);
    if (nonFinite) return nonFinite;
    if (typeof v === 'number' || shouldRenderAsNumber(v, parseNumbers))
      return trimIfString(v) as string;
    /* v8 ignore start -- @preserve */
    const s = typeof v === 'string' ? v : (JSON.stringify(v) ?? '');
    /* v8 ignore stop -- @preserve */
    // Don't quote variable references, IRIs, or prefixed names
    if (isSPARQLTerm(s)) return s;
    return `"${escapeDoubleQuotes(s, escapeQuotes)}"`;
  };

  switch (operatorTL) {
    case '=':
    case '!=':
    case '<':
    case '>':
    case '<=':
    case '>=':
      return `${field} ${operatorTL} ${fmtVal(value)}`;
    case '<>':
      return `${field} != ${fmtVal(value)}`;
    case 'contains':
      return `CONTAINS(${field}, ${fmtVal(value)})`;
    case 'doesnotcontain':
      return `!CONTAINS(${field}, ${fmtVal(value)})`;
    case 'beginswith':
      return `STRSTARTS(${field}, ${fmtVal(value)})`;
    case 'doesnotbeginwith':
      return `!STRSTARTS(${field}, ${fmtVal(value)})`;
    case 'endswith':
      return `STRENDS(${field}, ${fmtVal(value)})`;
    case 'doesnotendwith':
      return `!STRENDS(${field}, ${fmtVal(value)})`;
    case 'matches':
    case 'doesnotmatch': {
      if (valueIsField) return defaultRuleProcessorSPARQL(regexFallbackRule(rule), opts);
      // Always escape (backslashes are significant)
      const re = escapeDoubleQuotes(`${value}`, true);
      const flags = sanitizeRegexFlags(rule.regexFlags, 'ims');
      const fn = `REGEX(${field}, "${re}"${flags ? `, "${flags}"` : ''})`;
      return operatorTL === 'matches' ? fn : `!${fn}`;
    }
    case 'null':
      return `!BOUND(${field})`;
    case 'notnull':
      return `BOUND(${field})`;
    case 'in': {
      const items = toArray(value).map(fmtVal);
      if (!items.length) return '';
      return `${field} IN (${items.join(', ')})`;
    }
    case 'notin': {
      const items = toArray(value).map(fmtVal);
      if (!items.length) return '';
      return `${field} NOT IN (${items.join(', ')})`;
    }
    case 'between': {
      const arr = toArray(value);
      if (arr.length < 2) return '';
      const [lo, hi] = valueIsField
        ? arr
        : orderBetweenValues(arr, { parseNumbers: !!parseNumbers, preserveValueOrder });
      return `${field} >= ${fmtVal(lo)} && ${field} <= ${fmtVal(hi)}`;
    }
    case 'notbetween': {
      const arr = toArray(value);
      if (arr.length < 2) return '';
      const [lo, hi] = valueIsField
        ? arr
        : orderBetweenValues(arr, { parseNumbers: !!parseNumbers, preserveValueOrder });
      return `(${field} < ${fmtVal(lo)} || ${field} > ${fmtVal(hi)})`;
    }
    default:
      return `${field} ${operator} ${fmtVal(value)}`;
  }
};
