import type { RuleProcessor } from '../../types';
import { toArray, trimIfString } from '../arrayUtils';
import { nameChars, pnBase, pnPrefix } from '../sparqlGrammar';
import {
  escapeNewlines,
  getNonFiniteLiteral,
  orderBetweenValues,
  renderNumber,
} from './internalUtils';
import {
  processMatchMode,
  regexFallbackRule,
  sanitizeRegexFlags,
  shouldRenderAsNumber,
} from './utils';

const escapeDoubleQuotes = (v: string, escapeQuotes?: boolean) =>
  escapeNewlines(escapeQuotes ? v.replaceAll(/(["\\])/g, '\\$1') : v);

const nonFiniteSPARQL = ['"NaN"^^xsd:double', '"INF"^^xsd:double', '"-INF"^^xsd:double'] as const;

// PLX from the SPARQL grammar
const plx = String.raw`%[\dA-Fa-f]{2}|\\[_~.!$&'()*+,;=\/?#@%\-]`;

// Complete `?var`, `<IRI>`, or `prefix:local` tokens (partial matches could inject syntax)
const sparqlVarRegex = new RegExp(String.raw`^\?[${pnBase}_0-9][${nameChars}]*$`, 'u');
const sparqlIRIRegex = /^<[^\0- <>"{}|^`\\]*>$/u;
const sparqlPrefixedNameRegex = new RegExp(
  String.raw`^(?:${pnPrefix})?:` +
    String.raw`(?:(?:[${pnBase}_0-9:]|${plx})` +
    String.raw`(?:(?:[${nameChars}.:\-]|${plx})*(?:[${nameChars}:\-]|${plx}))?)?$`,
  'u'
);

// Escapes are decoded before tokenization, so e.g. `\u003E` would close an IRI.
// Invalid code points become spaces (never valid in an IRI).
const decodeCodepointEscapes = (s: string) =>
  s.replaceAll(/\\u([\dA-Fa-f]{4})|\\U([\dA-Fa-f]{8})/g, (_, u4?: string, u8?: string) => {
    const cp = Number.parseInt((u4 ?? u8)!, 16);
    return cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff) ? ' ' : String.fromCodePoint(cp);
  });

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
  // Match modes are not supported in this format
  if (processMatchMode(rule) !== null) return '';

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
    if (typeof v === 'number' || shouldRenderAsNumber(v, parseNumbers)) return renderNumber(v);
    /* v8 ignore start -- @preserve */
    const s = typeof v === 'string' ? v : (JSON.stringify(v) ?? '');
    /* v8 ignore stop -- @preserve */
    // Don't quote variable references, IRIs, or prefixed names
    if (isSPARQLTerm(s)) return s;
    // Some parsers don't support escapes in IRIs
    const decoded = decodeCodepointEscapes(s);
    if (sparqlIRIRegex.test(decoded)) return decoded;
    return quote(s);
  };

  const quote = (s: string) => `"${escapeDoubleQuotes(s, escapeQuotes)}"`;

  // String functions only accept string literals, not numbers, IRIs, etc. Arrays are comma-joined.
  const fmtStr = (v: unknown): string => {
    if (valueIsField || v === null || v === undefined) return fmtVal(v);
    if (typeof v === 'object' && !Array.isArray(v)) return fmtVal(v);
    const s = `${v}`;
    return sparqlVarRegex.test(s) ? s : quote(s);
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
      return `CONTAINS(${field}, ${fmtStr(value)})`;
    case 'doesnotcontain':
      return `!CONTAINS(${field}, ${fmtStr(value)})`;
    case 'beginswith':
      return `STRSTARTS(${field}, ${fmtStr(value)})`;
    case 'doesnotbeginwith':
      return `!STRSTARTS(${field}, ${fmtStr(value)})`;
    case 'endswith':
      return `STRENDS(${field}, ${fmtStr(value)})`;
    case 'doesnotendwith':
      return `!STRENDS(${field}, ${fmtStr(value)})`;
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
