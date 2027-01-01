import type {
  DefaultCombinatorName,
  RQBJsonLogic,
  RuleGroupProcessor,
  RuleGroupType,
} from '../../types';
import { convertFromIC } from '../convertQuery';
import { isRuleGroup } from '../isRuleGroup';
import { isRuleOrGroupValid } from '../isRuleOrGroupValid';
import { getFieldData, isEmptyGroup, normalizeCombinator } from './internalUtils';

/**
 * Rule group processor used by {@link formatQuery} for "jsonlogic" format.
 *
 * @group Export
 */
export const defaultRuleGroupProcessorJsonLogic: RuleGroupProcessor<RQBJsonLogic> = (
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

  // `undefined` means omitted, since `false` is a negated empty group
  const processRuleGroup = (rg: RuleGroupType): RQBJsonLogic | undefined => {
    if (
      !isRuleOrGroupValid(
        rg,
        validationMap[
          rg.id ?? /* v8 ignore start -- @preserve */ '' /* v8 ignore stop -- @preserve */
        ]
      )
    ) {
      return undefined;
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
          return undefined;
        }
        const fieldData = getFieldData(rule, fields);
        const result = ruleProcessor(rule, {
          ...options,
          parseNumbers: getParseNumberBoolean(fieldData?.inputType),
          fieldData,
        });
        return result || undefined;
      })
      .filter(r => r !== undefined);

    if (processedRules.length === 0) {
      return rg.not && isEmptyGroup(rg) ? false : undefined;
    }

    const jsonRuleGroup: RQBJsonLogic = {
      [normalizeCombinator(rg.combinator)]: processedRules,
    } as {
      [k in DefaultCombinatorName]: [RQBJsonLogic, RQBJsonLogic, ...RQBJsonLogic[]];
    };

    return rg.not ? { '!': jsonRuleGroup } : jsonRuleGroup;
  };

  const result = processRuleGroup(convertFromIC(ruleGroup));
  // Subqueries w/ nothing left return `undefined` so the rule can be omitted
  return (options.subqueryDepth ? result : (result ?? false)) as RQBJsonLogic;
};
