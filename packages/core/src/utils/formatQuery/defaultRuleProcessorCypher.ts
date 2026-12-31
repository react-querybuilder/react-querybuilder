import { defaultPlaceholderFieldName, defaultPlaceholderOperatorName } from '../../defaults';
import type {
  FormatQueryFinalOptions,
  FullField,
  RuleGroupType,
  RuleProcessor,
  RuleType,
  ValueProcessorOptions,
} from '../../types';
import { toArray, trimIfString } from '../arrayUtils';
import { lc } from '../misc';
import { toFlatOptionArray, toFullOptionList } from '../optGroupUtils';
import { defaultRuleGroupProcessorCypher } from './defaultRuleGroupProcessorCypher';
import { orderBetweenValues, renderNumber, scopeSubquery } from './internalUtils';
import {
  getSubqueryElementAlias,
  isRegexRuleInvalid,
  processMatchMode,
  quoteCypherIdentifier,
  regexFallbackRule,
  shouldRenderAsNumber,
  toInlineFlagsRegex,
} from './utils';

const escapeSingleQuotes = (v: unknown, escapeQuotes?: boolean) =>
  escapeQuotes ? `${v}`.replaceAll(/(['\\])/g, '\\$1') : `${v}`;

/** Scopes a subquery rule's field(s) to the list element bound to `alias`. */
const scopeToElement = (rule: RuleType, alias: string): RuleType => {
  // Elements w/o properties can only be compared to fields outside the list
  if (!rule.field) return { ...rule, field: alias };
  const scope = (v: unknown) => (typeof v === 'string' ? `${alias}.${v.trim()}` : v);
  const field = `${alias}.${rule.field}`;
  if (rule.valueSource !== 'field' || rule.match?.mode) return { ...rule, field };
  const isMultiValue =
    Array.isArray(rule.value) || /^(?:not)?(?:in|between)$/.test(lc(rule.operator));
  return {
    ...rule,
    field,
    value: isMultiValue ? toArray(rule.value).map(scope) : scope(rule.value),
  };
};

/**
 * Field definitions for the list element bound to `alias` and its properties. Only `value` is
 * aliased, so `fieldData` conditions based on `name` still apply.
 */
const getElementFields = (fieldData: FullField | undefined, alias: string): FullField[] => {
  if (!fieldData) return [];
  const { matchModes: _mm, subproperties, ...elementData } = fieldData;
  return [
    { ...elementData, value: alias },
    ...toFlatOptionArray(toFullOptionList<FullField>(subproperties ?? [])).map(f =>
      Object.assign({}, f, { value: `${alias}.${f.value}` })
    ),
  ];
};

/** Rule group processor options for a subquery. Fills in anything missing from `opts`. */
const getSubqueryOptions = (
  opts: ValueProcessorOptions,
  alias: string
): FormatQueryFinalOptions => {
  const {
    fallbackExpression = '(1 = 1)',
    fields = [],
    getParseNumberBoolean = () => opts.parseNumbers,
    placeholderFieldName = defaultPlaceholderFieldName,
    placeholderOperatorName = defaultPlaceholderOperatorName,
    ruleProcessor = defaultRuleProcessorCypher,
    subqueryDepth = 0,
    validationMap = {},
    validateRule = r => [isRegexRuleInvalid(r) ? false : validationMap[`${r.id}`], undefined],
  } = opts as Partial<FormatQueryFinalOptions>;
  return {
    ...(opts as FormatQueryFinalOptions),
    fallbackExpression,
    fields: [
      ...toFlatOptionArray(toFullOptionList<FullField>(fields)),
      ...getElementFields(opts.fieldData, alias),
    ],
    getParseNumberBoolean,
    placeholderFieldName,
    placeholderOperatorName,
    ruleProcessor,
    subqueryDepth: subqueryDepth + 1,
    validateRule,
    validationMap,
  };
};

/**
 * Default rule processor used by {@link formatQuery} for "cypher" and "gql" formats.
 *
 * Rules with a `match` mode are only supported for "cypher". They are omitted for "gql".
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
  const matchEval = processMatchMode(rule);

  if (matchEval !== null) {
    // List predicates and comprehensions are not part of GQL
    if (!matchEval || opts.format === 'gql') return '';

    const { mode, threshold } = matchEval;

    const elementAlias = getSubqueryElementAlias(opts.subqueryDepth);
    const subqueryOptions = getSubqueryOptions(opts, elementAlias);
    const { placeholderFieldName, placeholderValueName } = subqueryOptions;

    const { subquery, validateRule } = scopeSubquery(
      value as RuleGroupType,
      r =>
        // Placeholders must remain recognizable
        r.field === placeholderFieldName ||
        (placeholderValueName !== undefined && r.value === placeholderValueName)
          ? r
          : scopeToElement(r, elementAlias),
      subqueryOptions.validateRule
    );
    const elementFilter = defaultRuleGroupProcessorCypher(subquery, {
      ...subqueryOptions,
      validateRule,
    });

    // All rules were omitted, or `fallbackExpression` is empty
    if (!elementFilter) return '';

    const filteredList = `${elementAlias} IN ${field} WHERE ${elementFilter}`;

    switch (mode) {
      case 'all':
        return `all(${filteredList})`;

      case 'none':
        return `none(${filteredList})`;

      case 'some':
        return `any(${filteredList})`;

      case 'atleast':
      case 'atmost':
      case 'exactly': {
        const op = mode === 'atleast' ? '>=' : mode === 'atmost' ? '<=' : '=';
        const count =
          threshold > 0 && threshold < 1 ? `(size(${field}) * ${threshold})` : threshold;
        return `size([${filteredList}]) ${op} ${count}`;
      }

      default:
        return '';
    }
  }

  const valueIsField = valueSource === 'field';
  const operatorTL = operator.toLowerCase();

  const fmtVal = (v: unknown): string => {
    if (v === null || v === undefined) return 'null';
    if (typeof v === 'boolean' || typeof v === 'bigint') return String(v);
    if (valueIsField) return quoteCypherIdentifier(trimIfString(v) as string);
    if (typeof v === 'number' || shouldRenderAsNumber(v, parseNumbers)) return renderNumber(v);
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
        : orderBetweenValues(arr, { parseNumbers: !!parseNumbers, preserveValueOrder });
      const [low, high] = [fmtVal(lo), fmtVal(hi)];
      const expr = `${low} <= ${field} AND ${field} <= ${high}`;
      return operatorTL === 'notbetween' ? `NOT (${expr})` : expr;
    }
    default:
      return `${field} ${operator} ${fmtVal(value)}`;
  }
};
