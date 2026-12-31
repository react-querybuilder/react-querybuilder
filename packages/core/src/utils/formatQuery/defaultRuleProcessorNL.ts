import type {
  DefaultOperatorName,
  ExportOperatorMap,
  FullField,
  FullOption,
  RuleProcessor,
} from '../../types';
import { toArray } from '../arrayUtils';
import { lc } from '../misc';
import { getOption, toFlatOptionArray, toFullOptionList } from '../optGroupUtils';
import { defaultRuleGroupProcessorNL } from './defaultRuleGroupProcessorNL';
import { defaultValueProcessorNL } from './defaultValueProcessorNL';
import { scopeSubquery } from './internalUtils';
import {
  getQuotedFieldName,
  isRegexOperator,
  normalizeConstituentWordOrder,
  processMatchMode,
  sanitizeRegexFlags,
} from './utils';

/**
 * Default operator map used by {@link formatQuery} for "natural_language" format.
 *
 * @group Export
 */
export const defaultExportOperatorMap: ExportOperatorMap = {
  '=': ['is', 'is the same as the value in'],
  '!=': ['is not', 'is not the same as the value in'],
  '<': ['is less than', 'is less than the value in'],
  '>': ['is greater than', 'is greater than the value in'],
  '<=': ['is less than or equal to', 'is less than or equal to the value in'],
  '>=': ['is greater than or equal to', 'is greater than or equal to the value in'],
  contains: ['contains', 'contains the value in'],
  beginswith: ['starts with', 'starts with the value in'],
  endswith: ['ends with', 'ends with the value in'],
  doesnotcontain: ['does not contain', 'does not contain the value in'],
  doesnotbeginwith: ['does not start with', 'does not start with the value in'],
  doesnotendwith: ['does not end with', 'does not end with the value in'],
  null: 'is null',
  notnull: 'is not null',
  in: ['is one of the values', 'is the same as a value in'],
  notin: ['is not one of the values', 'is not the same as any value in'],
  between: ['is between', 'is between the values in'],
  notbetween: ['is not between', 'is not between the values in'],
  matches: ['matches regular expression', 'matches the regular expression in'],
  doesnotmatch: ['does not match regular expression', 'does not match the regular expression in'],
};

/* v8 ignore next -- @preserve */
const defaultGetOperators = () => [];

/**
 * Default operator processor used by {@link formatQuery} for "natural_language" format.
 *
 * @group Export
 */
export const defaultOperatorProcessorNL: RuleProcessor = (
  rule,
  // v8 ignore next
  opts = {}
) => {
  const { field, operator, valueSource = 'value' } = rule;
  // v8 ignore next
  const {
    getOperators = defaultGetOperators,
    operatorMap: operatorMapParam = defaultExportOperatorMap,
  } = opts;

  // Build the merged operator map (default + custom overrides)
  const mergedOperatorMap = new Map<string, string | [string, string]>(
    Object.entries(defaultExportOperatorMap)
  );
  for (const [key, value] of Object.entries(operatorMapParam)) {
    mergedOperatorMap.set(lc(key), value);
  }
  const operatorMap = Object.fromEntries(mergedOperatorMap);

  // For single-valued in/notin, use the = or != operator labels for clarity
  const operatorLC = lc(operator);

  var normalizedOperator = operator;

  const hasSingleValue = toArray(rule.value).length === 1;

  if (operatorLC === 'in' && hasSingleValue) {
    normalizedOperator = '=';
  } else if (operatorLC === 'notin' && hasSingleValue) {
    normalizedOperator = '!=';
  }

  const { value: operatorNL, label } = getOption(
    toFullOptionList(
      getOperators(field, {
        fieldData: opts.fieldData ?? {
          name: field,
          value: field,
          label: field,
        },
      }) ?? /* v8 ignore start -- @preserve */ [] /* v8 ignore stop -- @preserve */
    ) as FullOption[],
    normalizedOperator
  ) ?? {
    name: normalizedOperator,
    value: normalizedOperator,
    label: normalizedOperator,
  };

  // Retrieve the natural language translation for the operator
  const operatorTL = operatorMap[operatorNL as DefaultOperatorName] ??
    operatorMap[lc(operatorNL) as Lowercase<DefaultOperatorName>] ?? [label, label];

  // Return field-aware translation (e.g., "is" vs "is the same as the value in")
  return typeof operatorTL === 'string' ? operatorTL : operatorTL[valueSource === 'field' ? 1 : 0];
};

/**
 * Default rule processor used by {@link formatQuery} for "natural_language" format.
 *
 * @group Export
 */
export const defaultRuleProcessorNL: RuleProcessor = (rule, opts) => {
  const { field, operator } = rule;
  // v8 ignore next
  const {
    fieldData,
    quoteFieldNamesWith = ['', ''] as [string, string],
    fieldIdentifierSeparator = '',
    quoteValuesWith = `'`,
    operatorProcessor = defaultOperatorProcessorNL,
    valueProcessor = defaultValueProcessorNL,
    concatOperator = '||',
    wordOrder = 'SVO',
  } = opts ?? /* v8 ignore start -- @preserve */ {}; /* v8 ignore stop -- @preserve */

  const processedField = getQuotedFieldName(
    // Array elements w/o properties use the array's field data, but its label isn't repeated
    fieldData && (field || !fieldData.name) ? fieldData.label : field,
    {
      quoteFieldNamesWith,
      fieldIdentifierSeparator,
    },
    false
  );

  const matchEval = processMatchMode(rule);

  if (matchEval === false) {
    return '';
  } else if (matchEval) {
    const { mode, threshold } = matchEval;

    const [subquery, subqueryOptions] = scopeSubquery(rule, opts ?? {}, {
      ruleProcessor: defaultRuleProcessorNL,
      fallbackExpression: '1 is 1',
      translations: {},
    });
    const nestedArrayFilter = defaultRuleGroupProcessorNL(subquery, {
      ...subqueryOptions,
      // For labels of fields used as values
      fields: [
        ...toFlatOptionArray(toFullOptionList<FullField>(fieldData?.subproperties ?? [])),
        ...toFlatOptionArray(subqueryOptions.fields),
      ],
      // Post-process once, at top level only
      nlPostProcessor: undefined,
    });
    // Every subquery rule was omitted
    if (!nestedArrayFilter) return '';

    // (H)as (S)ub(P)roperties
    const hsp = (fieldData?.subproperties?.length ?? 0) > 0;

    switch (mode) {
      case 'all':
        return `(${hsp ? 'for ' : ''}every item in ${processedField}${hsp ? ',' : ''} ${nestedArrayFilter})`;

      case 'none':
        return `(${hsp ? 'for ' : ''}no item in ${processedField}${hsp ? ',' : ''} ${nestedArrayFilter})`;

      case 'some':
        return `(${hsp ? 'for ' : ''}at least one item in ${processedField}${hsp ? ',' : ''} ${nestedArrayFilter})`;

      case 'atleast':
      case 'atmost':
      case 'exactly': {
        const mm = mode.replace('at', 'at ');
        if (threshold > 0 && threshold < 1) {
          return `(${hsp ? 'for ' : ''}${mm} ${threshold * 100}% of the items in ${processedField}${hsp ? ',' : ''} ${nestedArrayFilter})`;
        }
        return `(${hsp ? 'for ' : ''}${mm} ${threshold} of the items in ${processedField}${hsp ? ',' : ''} ${nestedArrayFilter})`;
      }
    }
  }

  const value = valueProcessor(rule, {
    ...opts,
    quoteFieldNamesWith,
    fieldIdentifierSeparator,
    quoteValuesWith,
    concatOperator,
  });

  const operatorLC = lc(operator);
  if (
    (operatorLC === 'in' ||
      operatorLC === 'notin' ||
      operatorLC === 'between' ||
      operatorLC === 'notbetween') &&
    !value
  ) {
    return '';
  }

  const processedOperator = operatorProcessor(rule, opts);

  const flags = isRegexOperator(operator) ? sanitizeRegexFlags(rule.regexFlags, 'imsu') : '';

  const wordOrderMap = {
    S: processedField,
    V: processedOperator,
    O: flags ? `${value} with flags ${quoteValuesWith}${flags}${quoteValuesWith}` : value,
  };

  const translations = opts?.translations ?? {};
  const suffixMap: Record<string, string> = {
    S: translations.afterSubject ?? ' ',
    V: translations.afterVerb ?? ' ',
    O: translations.afterObject ?? ' ',
  };

  const wordOrderTuple = normalizeConstituentWordOrder(wordOrder).filter(
    term => wordOrderMap[term] !== ''
  );
  return wordOrderTuple
    .map(
      (term, i) => `${wordOrderMap[term]}${i < wordOrderTuple.length - 1 ? suffixMap[term] : ''}`
    )
    .join('')
    .trim();
};
