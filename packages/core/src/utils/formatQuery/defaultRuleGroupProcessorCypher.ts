import type { DefaultCombinatorName, RuleGroupProcessor, RuleGroupTypeAny } from '../../types';
import { isRuleGroup, isRuleGroupType } from '../isRuleGroup';
import { isRuleOrGroupValid } from '../isRuleOrGroupValid';
import { getFieldData, isEmptyGroup, mergeCombinators, normalizeCombinator } from './internalUtils';

/**
 * Maps a {@link DefaultCombinatorName} to a Cypher combinator keyword.
 *
 * @group Export
 */
export const cypherCombinatorMap: {
  and: 'AND';
  or: 'OR';
} = {
  and: 'AND',
  or: 'OR',
} satisfies Record<DefaultCombinatorName, 'AND' | 'OR'>;

/**
 * Rule group processor used by {@link formatQuery} for "cypher" and "gql" formats.
 *
 * @group Export
 */
export const defaultRuleGroupProcessorCypher: RuleGroupProcessor<string> = (ruleGroup, options) => {
  const {
    fields,
    fallbackExpression,
    getParseNumberBoolean,
    placeholderFieldName,
    placeholderOperatorName,
    placeholderValueName,
    ruleProcessor,
    validateRule,
    validationMap,
  } = options;

  const processRuleGroup = (rg: RuleGroupTypeAny, outermost?: boolean): string => {
    if (
      !isRuleOrGroupValid(
        rg,
        validationMap[
          rg.id ?? /* v8 ignore start -- @preserve */ '' /* v8 ignore stop -- @preserve */
        ]
      )
    ) {
      return outermost && !options.subqueryDepth ? fallbackExpression : '';
    }

    const processedRules = [];
    let precedingCombinator = '';
    let firstRule = true;

    for (const rule of rg.rules) {
      // Independent combinators
      if (typeof rule === 'string') {
        precedingCombinator = mergeCombinators(
          precedingCombinator,
          cypherCombinatorMap[normalizeCombinator(rule) as DefaultCombinatorName]
        );
        continue;
      }

      // Groups
      if (isRuleGroup(rule)) {
        const processedGroup = processRuleGroup(rule);
        if (processedGroup) {
          if (!firstRule && precedingCombinator) {
            processedRules.push(precedingCombinator);
          }
          precedingCombinator = '';
          firstRule = false;
          processedRules.push(processedGroup);
        }
        continue;
      }

      // Rules
      const [validationResult, fieldValidator] = validateRule(rule);
      if (
        !isRuleOrGroupValid(rule, validationResult, fieldValidator) ||
        rule.field === placeholderFieldName ||
        rule.operator === placeholderOperatorName ||
        /* v8 ignore next -- @preserve */
        (placeholderValueName !== undefined && rule.value === placeholderValueName)
      ) {
        continue;
      }

      const fieldData = getFieldData(rule, fields);
      const processedRule = ruleProcessor(rule, {
        ...options,
        parseNumbers: getParseNumberBoolean(fieldData?.inputType),
        // Parameter names are exported as string literals
        escapeQuotes: rule.valueSource !== 'field',
        fieldData,
      });

      if (processedRule) {
        if (!firstRule && precedingCombinator) {
          processedRules.push(precedingCombinator);
        }
        precedingCombinator = '';
        firstRule = false;
        processedRules.push(processedRule);
      }
    }

    const expression = processedRules.join(
      isRuleGroupType(rg)
        ? ` ${cypherCombinatorMap[normalizeCombinator(rg.combinator) as DefaultCombinatorName]} `
        : ' '
    );

    if (!expression) {
      // A fallback for an emptied group would widen the query, so omit it instead
      if (!isEmptyGroup(rg) && (rg !== ruleGroup || options.subqueryDepth)) return '';
      return rg.not && isEmptyGroup(rg) ? 'NOT (1 = 1)' : fallbackExpression;
    }

    const [prefix, suffix] = rg.not || !outermost ? [`${rg.not ? 'NOT ' : ''}(`, ')'] : ['', ''];

    return `${prefix}${expression}${suffix}`;
  };

  return processRuleGroup(ruleGroup, true);
};
