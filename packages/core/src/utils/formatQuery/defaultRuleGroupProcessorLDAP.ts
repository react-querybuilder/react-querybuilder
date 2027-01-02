import type { RuleGroupProcessor, RuleGroupType } from '../../types';
import { convertFromIC } from '../convertQuery';
import { isRuleGroup } from '../isRuleGroup';
import { isRuleOrGroupValid } from '../isRuleOrGroupValid';
import { lc } from '../misc';
import { getOption } from '../optGroupUtils';
import { isEmptyGroup } from './internalUtils';

/**
 * Rule group processor used by {@link formatQuery} for "ldap" format.
 *
 * @group Export
 */
export const defaultRuleGroupProcessorLDAP: RuleGroupProcessor<string> = (ruleGroup, options) => {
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
      return outermost && !options.subqueryDepth ? fallbackExpression : '';
    }

    const rules: string[] = rg.rules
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
          return '';
        }
        const fieldData = getOption(fields, rule.field);
        return ruleProcessor(rule, {
          ...options,
          parseNumbers: getParseNumberBoolean(fieldData?.inputType),
          escapeQuotes: (rule.valueSource ?? 'value') === 'value',
          fieldData,
        });
      })
      .filter(Boolean);

    const expression = rules.join('');

    if (!expression) {
      // A fallback for an emptied group would widen the query, so omit it instead
      if (!isEmptyGroup(rg) && (rg !== query || options.subqueryDepth)) return '';
      return rg.not && isEmptyGroup(rg) ? '(!(objectClass=*))' : fallbackExpression;
    }

    const [notPrefix, notSuffix] = rg.not ? ['(!', ')'] : ['', ''];
    const [prefix, suffix] =
      rules.length > 1
        ? [`${notPrefix}(${lc(rg.combinator) === 'or' ? '|' : '&'}`, `)${notSuffix}`]
        : [notPrefix, notSuffix];

    return `${prefix}${expression}${suffix}`;
  };

  return processRuleGroup(query, true);
};
