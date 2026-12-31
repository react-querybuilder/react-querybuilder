import type {
  DefaultCombinatorName,
  RQBJsonLogic,
  RuleGroupProcessor,
  RuleGroupType,
} from '../../types';
import { convertFromIC } from '../convertQuery';
import { isRuleGroup } from '../isRuleGroup';
import { isRuleOrGroupValid } from '../isRuleOrGroupValid';
import { getOption } from '../optGroupUtils';
import { normalizeCombinator, trackOmissions } from './internalUtils';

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

  const query = convertFromIC(ruleGroup);

  const omissions = trackOmissions(query, options.subqueryDepth);

  const processRuleGroup = (rg: RuleGroupType, _outermost?: boolean): RQBJsonLogic => {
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
        const fieldData = getOption(fields, rule.field);
        const result = ruleProcessor(rule, {
          ...options,
          parseNumbers: getParseNumberBoolean(fieldData?.inputType),
          fieldData,
        });
        omissions.rule(rule, result);
        return result;
      })
      .filter(Boolean);

    if (processedRules.length === 0) {
      // `null` tells the match mode rule processor to omit the rule
      return omissions.group(rg) ? null : false;
    }

    const jsonRuleGroup: RQBJsonLogic = {
      [normalizeCombinator(rg.combinator)]: processedRules,
    } as {
      [k in DefaultCombinatorName]: [RQBJsonLogic, RQBJsonLogic, ...RQBJsonLogic[]];
    };

    return rg.not ? { '!': jsonRuleGroup } : jsonRuleGroup;
  };

  return processRuleGroup(query, true);
};
