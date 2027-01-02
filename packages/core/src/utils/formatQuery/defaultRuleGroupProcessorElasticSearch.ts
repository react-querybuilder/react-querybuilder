import type { RuleGroupProcessor, RuleGroupType } from '../../types';
import { convertFromIC } from '../convertQuery';
import { isRuleGroup } from '../isRuleGroup';
import { isRuleOrGroupValid } from '../isRuleOrGroupValid';
import { getFieldData, isEmptyGroup } from './internalUtils';

/**
 * Rule group processor used by {@link formatQuery} for "elasticsearch" format.
 *
 * @group Export
 */
export const defaultRuleGroupProcessorElasticSearch: RuleGroupProcessor<Record<string, unknown>> = (
  ruleGroup,
  options
) => {
  const {
    fields,
    getParseNumberBoolean,
    placeholderFieldName,
    placeholderOperatorName,
    placeholderValueName,
    ruleProcessor,
    validateRule,
    validationMap,
  } = options;

  // oxlint-disable-next-line typescript/no-explicit-any
  const processRuleGroup = (rg: RuleGroupType): Record<string, any> | false => {
    if (
      !isRuleOrGroupValid(
        rg,
        validationMap[
          rg.id ?? /* v8 ignore start -- @preserve */ '' /* v8 ignore stop -- @preserve */
        ]
      )
    ) {
      return false;
    }

    const processedRules = rg.rules
      .map(rule => {
        if (isRuleGroup(rule)) {
          return processRuleGroup(rule);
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
        return ruleProcessor(rule, {
          ...options,
          parseNumbers: getParseNumberBoolean(fieldData?.inputType),
          fieldData,
        });
      })
      .filter(Boolean);

    if (processedRules.length === 0) {
      return rg.not && isEmptyGroup(rg) ? { match_none: {} } : false;
    }

    return {
      bool: rg.not
        ? {
            must_not: /^or$/i.test(rg.combinator)
              ? { bool: { should: processedRules } }
              : processedRules,
          }
        : { [/^or$/i.test(rg.combinator) ? 'should' : 'must']: processedRules },
    };
  };

  const processedRuleGroup = processRuleGroup(convertFromIC(ruleGroup));
  return processedRuleGroup === false ? {} : processedRuleGroup;
};
