import type { FormatQueryFinalOptions, RuleGroupType, RuleProcessor } from '../../types';
import { toArray, trimIfString } from '../arrayUtils';
import { lc, nullOrUndefinedOrEmpty } from '../misc';
import { transformQuery } from '../transformQuery';
import { defaultRuleGroupProcessorJSONata } from './defaultRuleGroupProcessorJSONata';
import {
  getNonFiniteLiteral,
  isRenderedLess,
  parseExactNumber,
  renderNumber,
} from './internalUtils';
import {
  getQuotedFieldName,
  processMatchMode,
  regexFallbackRule,
  sanitizeRegexFlags,
  shouldRenderAsNumber,
} from './utils';

const nonFiniteJSONata = ['(0/0)', '(1/0)', '(-1/0)'] as const;

const shouldNegate = (op: string) => op.startsWith('not') || op.startsWith('doesnot');

// Backslashes escaped first so they can't consume the following quote/char
const quote = (v: unknown, escapeQuotes?: boolean) =>
  `"${escapeQuotes ? `${v}`.replaceAll('\\', '\\\\').replaceAll(`"`, `\\"`) : v}"`;

const negate = (clause: string, neg: boolean) => (neg ? `$not(${clause})` : clause);

const isNaNum = (n: number | bigint) => typeof n === 'number' && Number.isNaN(n);

// Escapes unescaped `/` so pattern fits in a `/.../` literal
const escapeRegexDelimiter = (src: string) => {
  let out = '';
  for (let i = 0; i < src.length; i++) {
    // trailing lone backslash → literal backslash (else escapes closing delimiter)
    if (src[i] === '\\') out += src[i] + (src[++i] ?? '\\');
    else out += src[i] === '/' ? '\\/' : src[i];
  }
  return out;
};

const escapeStringRegex = (s: string) =>
  `${s}`.replaceAll(/[/$()*+.?[\\\]^{|}]/g, String.raw`\$&`).replaceAll('-', String.raw`\x2d`);

/**
 * Default rule processor used by {@link formatQuery} for "jsonata" format.
 *
 * @group Export
 */
export const defaultRuleProcessorJSONata: RuleProcessor = (
  rule,
  // v8 ignore next
  options = {}
) => {
  const { field, operator, value, valueSource } = rule;
  const {
    escapeQuotes,
    parseNumbers,
    preserveValueOrder,
    quoteFieldNamesWith = ['', ''] as [string, string],
    fieldIdentifierSeparator = '',
  } = options;

  const valueIsField = valueSource === 'field';
  const isNumeric = (v: unknown) =>
    typeof v === 'number' || typeof v === 'bigint' || shouldRenderAsNumber(v, parseNumbers);
  const useBareValue =
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint' ||
    shouldRenderAsNumber(value, parseNumbers);
  const nonFinite = (v: unknown) => getNonFiniteLiteral(v, nonFiniteJSONata, parseNumbers);

  const qfn = (f: unknown) =>
    getQuotedFieldName(f as string, { quoteFieldNamesWith, fieldIdentifierSeparator }, false);

  const matchEval = processMatchMode(rule);

  if (matchEval === false) {
    return undefined;
  } else if (matchEval) {
    const { mode, threshold } = matchEval;

    const totalCount = `$count(${qfn(field)})`;
    const nestedArrayFilter = defaultRuleGroupProcessorJSONata(
      transformQuery(value as RuleGroupType, {
        ruleProcessor: r => ({ ...r, field: r.field ? `$v.${r.field}` : '$v' }),
      }),
      {
        ...(options as FormatQueryFinalOptions),
        subqueryDepth: (options.subqueryDepth ?? 0) + 1,
      }
    );
    // Every subquery rule was omitted
    if (!nestedArrayFilter) return '';
    const filteredCount = `$count($filter(${qfn(field)}, function($v) {${nestedArrayFilter}}))`;

    switch (mode) {
      case 'all':
        return `${filteredCount} = ${totalCount}`;

      case 'none':
        return `${filteredCount} = 0`;

      case 'some':
        return `${filteredCount} > 0`;

      case 'atleast':
      case 'atmost':
      case 'exactly': {
        const op = mode === 'atleast' ? '>=' : mode === 'atmost' ? '<=' : '=';

        if (threshold > 0 && threshold < 1) {
          return `${filteredCount} ${op} (${totalCount} * ${threshold})`;
        }
        return `${filteredCount} ${op} ${threshold}`;
      }
    }
  }

  const operatorLC = lc(operator);

  if (operatorLC === 'matches' || operatorLC === 'doesnotmatch') {
    if (valueIsField) {
      return defaultRuleProcessorJSONata(regexFallbackRule(rule), options);
    }
    const flags = sanitizeRegexFlags(rule.regexFlags, 'im');
    return negate(
      `$contains(${qfn(field)}, /${escapeRegexDelimiter(`${value}`) || '(?:)'}/${flags})`,
      operatorLC === 'doesnotmatch'
    );
  }

  switch (operatorLC) {
    case '<':
    case '<=':
    case '=':
    case '!=':
    case '>':
    case '>=':
      return `${qfn(field)} ${operatorLC} ${
        valueIsField
          ? qfn(trimIfString(value))
          : useBareValue
            ? (nonFinite(value) ?? renderNumber(value))
            : quote(value, escapeQuotes)
      }`;

    case 'contains':
    case 'doesnotcontain':
      return negate(
        `$contains(${qfn(field)}, ${valueIsField ? qfn(trimIfString(value)) : quote(value, escapeQuotes)})`,
        shouldNegate(operatorLC)
      );

    case 'beginswith':
    case 'doesnotbeginwith':
      return negate(
        valueIsField
          ? `$substring(${qfn(field)}, 0, $length(${qfn(trimIfString(value))})) = ${qfn(trimIfString(value))}`
          : `$contains(${qfn(field)}, /^${escapeStringRegex(value)}/)`,
        shouldNegate(operatorLC)
      );

    case 'endswith':
    case 'doesnotendwith':
      return negate(
        valueIsField
          ? `$substring(${qfn(field)}, $length(${qfn(field)}) - $length(${qfn(trimIfString(value))})) = ${qfn(trimIfString(value))}`
          : `$contains(${qfn(field)}, /${escapeStringRegex(value)}$/)`,
        shouldNegate(operatorLC)
      );

    case 'null':
      return `${qfn(field)} = null`;

    case 'notnull':
      return `${qfn(field)} != null`;

    case 'in':
    case 'notin': {
      const valueAsArray = toArray(value);
      return negate(
        `${qfn(field)} in [${valueAsArray
          .map(val =>
            valueIsField
              ? `${qfn(trimIfString(val))}`
              : isNumeric(val) || typeof val === 'boolean'
                ? (nonFinite(val) ?? renderNumber(val))
                : quote(val, escapeQuotes)
          )
          .join(', ')}]`,
        shouldNegate(operatorLC)
      );
    }

    case 'between':
    case 'notbetween': {
      const valueAsArray = toArray(value);
      if (
        valueAsArray.length < 2 ||
        nullOrUndefinedOrEmpty(valueAsArray[0]) ||
        nullOrUndefinedOrEmpty(valueAsArray[1])
      ) {
        return '';
      }

      const [first, second] = valueAsArray;
      // For backwards compatibility, default to parsing numbers for between operators
      // unless parseNumbers is explicitly set to false
      const shouldParseNumbers = !(parseNumbers === false);
      // bigint kept as-is for lossless comparison
      const toNum = (v: unknown): number | bigint =>
        typeof v === 'number' || typeof v === 'bigint'
          ? v
          : shouldRenderAsNumber(v, shouldParseNumbers)
            ? parseExactNumber(v)
            : Number.NaN;
      const firstNum = toNum(first);
      const secondNum = toNum(second);
      let firstValue = isNaNum(firstNum) ? (valueIsField ? `${first}` : first) : firstNum;
      let secondValue = isNaNum(secondNum) ? (valueIsField ? `${second}` : second) : secondNum;

      if (
        !preserveValueOrder &&
        firstValue === firstNum &&
        secondValue === secondNum &&
        isRenderedLess(secondNum, firstNum)
      ) {
        const tempNum = secondNum;
        secondValue = firstNum;
        firstValue = tempNum;
      }

      const renderAsNumbers = isNumeric(first) && isNumeric(second);
      const getValueString = (raw: unknown, val: unknown) =>
        valueIsField
          ? qfn(raw)
          : (nonFinite(raw) ?? (renderAsNumbers ? val : quote(val, escapeQuotes)));
      // Raw values swap along w/ parsed ones
      const [lo, hi] =
        !valueIsField && firstValue === secondNum ? [second, first] : [first, second];

      const expression = `${qfn(field)} >= ${getValueString(lo, firstValue)} and ${qfn(field)} <= ${getValueString(hi, secondValue)}`;

      return operatorLC === 'between' ? `(${expression})` : negate(expression, true);
    }
  }

  return '';
};
