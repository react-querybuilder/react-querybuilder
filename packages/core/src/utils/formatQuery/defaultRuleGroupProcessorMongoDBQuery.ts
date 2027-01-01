import type { RuleGroupProcessor, RuleGroupType } from '../../types';
import { convertFromIC } from '../convertQuery';
import { isRuleGroup } from '../isRuleGroup';
import { isRuleOrGroupValid } from '../isRuleOrGroupValid';
import { lc } from '../misc';
import { getFieldData, isEmptyGroup } from './internalUtils';

/**
 * Default fallback object used by {@link formatQuery} for "mongodb_query" format.
 *
 * @group Export
 */
export const mongoDbFallback = { $and: [{ $expr: true }] } as const;

/**
 * Rule group processor used by {@link formatQuery} for "mongodb_query" format.
 *
 * @group Export
 */
export const defaultRuleGroupProcessorMongoDBQuery: RuleGroupProcessor = (
  ruleGroup,
  options,
  meta
) => {
  const {
    context,
    fields,
    getParseNumberBoolean,
    placeholderFieldName,
    placeholderOperatorName,
    placeholderValueName,
    ruleProcessor,
    validateRule,
    validationMap,
  } = options;

  const { inExpressionContext } = (context ?? {}) as { inExpressionContext?: boolean };

  const query = convertFromIC(ruleGroup);

  const processRuleGroup = (rg: RuleGroupType, outermost?: boolean) => {
    if (
      !isRuleOrGroupValid(
        rg,
        validationMap[
          rg.id ?? /* v8 ignore start -- @preserve */ '' /* v8 ignore stop -- @preserve */
        ]
      )
    ) {
      return outermost && !options.subqueryDepth ? mongoDbFallback : false;
    }

    const combinator = `$${lc(rg.combinator)}`;
    let hasChildRules = false;

    const expressions: Record<string, unknown>[] = rg.rules
      .map(rule => {
        if (isRuleGroup(rule)) {
          const processedRuleGroup = processRuleGroup(rule);
          if (processedRuleGroup) {
            hasChildRules = true;
            return processedRuleGroup;
          }
          return false;
        }
        const [validationResult, fieldValidator] = validateRule(rule);
        if (
          !isRuleOrGroupValid(rule, validationResult, fieldValidator) ||
          rule.field === placeholderFieldName ||
          rule.operator === placeholderOperatorName ||
          /* v8 ignore next -- @preserve */
          (placeholderValueName !== undefined && rule.value === placeholderValueName)
        ) {
          return false;
        }
        const fieldData = getFieldData(rule, fields);
        return ruleProcessor(
          rule,
          {
            ...options,
            parseNumbers: getParseNumberBoolean(fieldData?.inputType),
            fieldData,
          },
          meta
        );
      })
      .filter(Boolean);

    if (expressions.length === 0) {
      // A fallback for an emptied group would widen the query, so omit it instead
      if (!isEmptyGroup(rg) && (rg !== query || options.subqueryDepth)) return false;
      if (!rg.not || !isEmptyGroup(rg)) return mongoDbFallback;
    }

    const result =
      expressions.length > 0
        ? expressions.length === 1 && !hasChildRules
          ? expressions[0]
          : { [combinator]: expressions }
        : mongoDbFallback;

    return rg.not ? (inExpressionContext ? { $not: result } : { $nor: [result] }) : result;
  };

  return processRuleGroup(query, true);
};
