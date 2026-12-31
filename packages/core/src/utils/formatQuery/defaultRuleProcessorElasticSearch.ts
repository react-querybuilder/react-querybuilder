import type { DefaultOperatorName, RuleProcessor, ValueProcessorOptions } from '../../types';
import { toArray } from '../arrayUtils';
import { lc } from '../misc';
import { defaultRuleGroupProcessorElasticSearch } from './defaultRuleGroupProcessorElasticSearch';
import { scopeSubquery } from './internalUtils';
import {
  escapeSingleQuotedString,
  isRegexOperator,
  isValidValue,
  processMatchMode,
  regexFallbackRule,
  sanitizeRegexFlags,
  shouldRenderAsNumber,
  containsNonFinite,
  parseNumberForFormat,
} from './utils';

type RangeOperator = 'gt' | 'gte' | 'lt' | 'lte';
type RangeRule = (
  | { gt: string | number }
  | { gte: string | number }
  | { lt: string | number }
  | { lte: string | number }
) & { [k in RangeOperator]?: string | number };
type ElasticSearchRule =
  | { range: Record<string, RangeRule> }
  // oxlint-disable-next-line typescript/no-explicit-any
  | { term: Record<string, any> }
  | { exists: { field: string } }
  | { regexp: { [k: string]: { value: string; case_insensitive?: boolean } } }
  | { nested: { path: string; query: ElasticSearchQuery | ElasticSearchRule } };
type ElasticSearchQuery = {
  bool:
    | { filter: { script: { script: string } } }
    | { must: ElasticSearchRule | ElasticSearchQuery | (ElasticSearchRule | ElasticSearchQuery)[] }
    | {
        must_not:
          | ElasticSearchRule
          | ElasticSearchQuery
          | (ElasticSearchRule | ElasticSearchQuery)[];
      }
    | {
        should: ElasticSearchRule | ElasticSearchQuery | (ElasticSearchRule | ElasticSearchQuery)[];
      };
};

const rangeOperatorMap = { '<': 'lt', '<=': 'lte', '>': 'gt', '>=': 'gte' } satisfies Record<
  '<' | '<=' | '>' | '>=',
  RangeOperator
>;

const negateIfNotOp = (
  op: string,
  elasticSearchRule: ElasticSearchRule
): ElasticSearchQuery | ElasticSearchRule =>
  op.startsWith('not') || op.startsWith('doesnot')
    ? { bool: { must_not: elasticSearchRule } }
    : elasticSearchRule;

const textFunctionMap: Partial<Record<Lowercase<DefaultOperatorName>, string>> = {
  beginswith: 'startsWith',
  doesnotbeginwith: 'startsWith',
  doesnotcontain: 'contains',
  doesnotendwith: 'endsWith',
  endswith: 'endsWith',
};
const getTextScript = (f: string, o: Lowercase<DefaultOperatorName>, v: string) => {
  const script = `doc['${f}'].value.${textFunctionMap[o] ?? o}(doc['${v}'].value)`;
  return o.startsWith('d') ? `!${script}` : script;
};

const valueRenderer = (v: unknown, { parseNumbers, bigIntOnOverflow }: ValueProcessorOptions) =>
  typeof v === 'boolean'
    ? v
    : shouldRenderAsNumber(v, parseNumbers)
      ? parseNumberForFormat(v, { parseNumbers, bigIntOnOverflow })
      : v;

// Lucene regexp reserved chars
const escapeLuceneRegex = (v: unknown) => `${v}`.replaceAll(/[.?+*|{}[\]()"\\#@&<>~]/g, '\\$&');

/**
 * Wraps a pattern for Lucene regexp (always anchored) w/ "find" semantics. Lucene has no
 * `^`/`$` anchors, so a leading `^`/trailing `$` drops the corresponding `.*`. Returns
 * `null` for anchors elsewhere (or w/ top-level alternation), which Lucene can't express.
 */
const toLuceneRegexp = (pattern: string): string | null => {
  let start = false;
  let end = false;
  let topLevelAlt = false;
  let depth = 0;
  let inClass = false;
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '\\') {
      i++;
    } else if (inClass) {
      if (c === ']') inClass = false;
    } else if (c === '[') {
      inClass = true;
      // `[^`/`[]` are part of the class, not anchors/terminators
      if (pattern[i + 1] === '^') i++;
      if (pattern[i + 1] === ']') i++;
    } else if (c === '(') {
      depth++;
    } else if (c === ')') {
      depth--;
    } else if (c === '|') {
      if (depth === 0) topLevelAlt = true;
    } else if (c === '^') {
      if (i !== 0) return null;
      start = true;
    } else if (c === '$') {
      if (i !== pattern.length - 1) return null;
      end = true;
    }
  }
  if ((start || end) && topLevelAlt) return null;
  const inner = pattern.slice(start ? 1 : 0, end ? -1 : undefined);
  return `${start ? '' : '.*'}(${inner})${end ? '' : '.*'}`;
};

const processRule = (
  rule: Parameters<RuleProcessor>[0],
  options: Parameters<RuleProcessor>[1] = {}
): ElasticSearchQuery | ElasticSearchRule | false => {
  const { field, operator, value, valueSource } = rule;
  const { bigIntOnOverflow, parseNumbers, preserveValueOrder } = options;
  const operatorLC = lc(operator) as Lowercase<DefaultOperatorName>;

  const matchEval = processMatchMode(rule);

  if (matchEval === false) {
    return false;
  } else if (matchEval) {
    const { mode } = matchEval;

    const subQuery = defaultRuleGroupProcessorElasticSearch(
      ...scopeSubquery(rule, options, { ruleProcessor: defaultRuleProcessorElasticSearch }, r => ({
        ...r,
        field: r.field ? `${field}.${r.field}` : field,
      }))
    ) as ElasticSearchQuery | ElasticSearchRule;

    // If the subquery didn't produce valid output, return false
    if (Object.keys(subQuery).length === 0) {
      return false;
    }

    switch (mode) {
      case 'some': {
        return {
          nested: {
            path: field,
            query: subQuery,
          },
        };
      }

      case 'none': {
        return {
          bool: {
            must_not: {
              nested: {
                path: field,
                query: subQuery,
              },
            },
          },
        };
      }

      // ElasticSearch nested queries match if _any_ nested document matches, so "all" is not supported
      case 'all':
      // Threshold modes require script-based filtering in ElasticSearch.
      // We cannot easily express "at least N matches" with nested queries alone.
      // For now, return false to indicate these modes are not fully supported.
      // A full implementation would require aggregation or script queries.
      case 'atleast':
      case 'atmost':
      case 'exactly': {
        return false;
      }
    }
  }

  if (isRegexOperator(operator)) {
    // Regex w/ field value not supported; fall back to contains-field script
    if (valueSource === 'field')
      return defaultRuleProcessorElasticSearch(regexFallbackRule(rule), options);
    // Lucene regexp is anchored and lacks `(?:`; plain group wraps for "find" semantics
    const luceneValue = toLuceneRegexp(`${value}`);
    if (luceneValue === null) return false;
    const ci = sanitizeRegexFlags(rule.regexFlags, 'i') === 'i';
    return negateIfNotOp(operatorLC, {
      regexp: { [field]: { value: luceneValue, ...(ci && { case_insensitive: true }) } },
    });
  }

  if (valueSource === 'field') {
    // Bail out if not all values are strings
    if (toArray(value).some(v => typeof v !== 'string')) return false;

    const fieldForScript = escapeSingleQuotedString(field);

    switch (operatorLC) {
      case '=':
      case '!=':
      case '>':
      case '>=':
      case '<':
      case '<=': {
        const operatorForScript = operatorLC === '=' ? '==' : operatorLC;
        const valueForScript = escapeSingleQuotedString(value);
        return valueForScript
          ? {
              bool: {
                filter: {
                  script: {
                    script: `doc['${fieldForScript}'].value ${operatorForScript} doc['${valueForScript}'].value`,
                  },
                },
              },
            }
          : false;
      }

      case 'in':
      case 'notin': {
        const valueAsArray = toArray(value);
        if (valueAsArray.length > 0) {
          const arr = valueAsArray.map(v => ({
            bool: {
              filter: {
                script: {
                  script: `doc['${fieldForScript}'].value == doc['${escapeSingleQuotedString(v)}'].value`,
                },
              },
            },
          }));
          return { bool: operatorLC === 'in' ? { should: arr } : { must_not: arr } };
        }
        return false;
      }

      case 'between':
      case 'notbetween': {
        const valueAsArray = toArray(value);
        if (valueAsArray.length >= 2 && valueAsArray[0] && valueAsArray[1]) {
          const script = `doc['${fieldForScript}'].value >= doc['${escapeSingleQuotedString(valueAsArray[0])}'].value && doc['${fieldForScript}'].value <= doc['${escapeSingleQuotedString(valueAsArray[1])}'].value`;
          return {
            bool: {
              filter: { script: { script: operatorLC === 'notbetween' ? `!(${script})` : script } },
            },
          };
        }
        return false;
      }

      case 'contains':
      case 'doesnotcontain':
      case 'beginswith':
      case 'doesnotbeginwith':
      case 'endswith':
      case 'doesnotendwith': {
        const valueForScript = escapeSingleQuotedString(value);
        if (!valueForScript) return false;
        const script = getTextScript(fieldForScript, operatorLC, valueForScript);
        return {
          bool: {
            filter: {
              script: {
                script,
              },
            },
          },
        };
      }
    }
  }

  switch (operatorLC) {
    case '<':
    case '<=':
    case '>':
    case '>=':
      return {
        range: {
          [field]: {
            [rangeOperatorMap[operatorLC]]: valueRenderer(value, options),
          } as RangeRule,
        },
      };

    case '=':
      return { term: { [field]: valueRenderer(value, options) } };

    case '!=':
      return { bool: { must_not: { term: { [field]: valueRenderer(value, options) } } } };

    case 'null':
      return { bool: { must_not: { exists: { field } } } };

    case 'notnull':
      return { exists: { field } };

    case 'in':
    case 'notin': {
      const valueAsArray = toArray(value).map(v => valueRenderer(v, options));
      if (valueAsArray.length > 0) {
        const arr = valueAsArray.map(v => ({ term: { [field]: valueRenderer(v, options) } }));
        return { bool: operatorLC === 'in' ? { should: arr } : { must_not: arr } };
      }
      return false;
    }

    case 'between':
    case 'notbetween': {
      const valueAsArray = toArray(value);
      if (
        valueAsArray.length >= 2 &&
        isValidValue(valueAsArray[0]) &&
        isValidValue(valueAsArray[1])
      ) {
        let [first, second] = valueAsArray;
        // For backwards compatibility, default to parsing numbers for between operators
        // unless parseNumbers is explicitly set to false
        const shouldParseNumbers = !(parseNumbers === false);
        if (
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
        }
        return negateIfNotOp(operatorLC, { range: { [field]: { gte: first, lte: second } } });
      }
      return false;
    }

    case 'contains':
    case 'doesnotcontain':
      return negateIfNotOp(operatorLC, {
        regexp: { [field]: { value: `.*${escapeLuceneRegex(value)}.*` } },
      });

    case 'beginswith':
    case 'doesnotbeginwith':
      return negateIfNotOp(operatorLC, {
        regexp: { [field]: { value: `${escapeLuceneRegex(value)}.*` } },
      });

    case 'endswith':
    case 'doesnotendwith':
      return negateIfNotOp(operatorLC, {
        regexp: { [field]: { value: `.*${escapeLuceneRegex(value)}` } },
      });
  }
  return false;
};

/**
 * Default rule processor used by {@link formatQuery} for "elasticsearch" format.
 *
 * @group Export
 */
export const defaultRuleProcessorElasticSearch: RuleProcessor = (
  rule,
  options
): ElasticSearchQuery | ElasticSearchRule | false => {
  const result = processRule(rule, options);
  // JSON has no `NaN`/`Infinity` (they'd become `null`)
  return containsNonFinite(result) ? false : result;
};
