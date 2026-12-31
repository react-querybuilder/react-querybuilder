import type { RuleGroupProcessor, RuleGroupType } from '../../types';
import { convertFromIC } from '../convertQuery';
import { isRuleGroup } from '../isRuleGroup';
import { isRuleOrGroupValid } from '../isRuleOrGroupValid';
import { lc } from '../misc';
import { getOption } from '../optGroupUtils';
import { trackOmissions } from './internalUtils';

const isBracketed = (str: string) => str.startsWith('{') && str.endsWith('}');

/**
 * Rule group processor used by {@link formatQuery} for "mongodb" format.
 *
 * Note that the "mongodb" format is deprecated in favor of the "mongodb_query" format.
 *
 * @group Export
 */
export const defaultRuleGroupProcessorMongoDB: RuleGroupProcessor<string> = (
  ruleGroup,
  options,
  meta
) => {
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
  const omissions = trackOmissions(query, options.subqueryDepth);

  const processRuleGroup = (rg: RuleGroupType, outermost?: boolean) => {
    if (
      !isRuleOrGroupValid(
        rg,
        validationMap[
          rg.id ?? /* v8 ignore start -- @preserve */ '' /* v8 ignore stop -- @preserve */
        ]
      )
    ) {
      return outermost ? fallbackExpression : '';
    }

    const combinator = `"$${lc(rg.combinator)}"`;
    let hasChildRules = false;

    const expressions: string[] = rg.rules
      .map(rule => {
        if (isRuleGroup(rule)) {
          const processedRuleGroup = processRuleGroup(rule);
          if (processedRuleGroup) {
            hasChildRules = true;
            // Don't wrap in curly braces if the result already is.
            return isBracketed(processedRuleGroup) ? processedRuleGroup : `{${processedRuleGroup}}`;
          }
          return '';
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
        const result = ruleProcessor(
          rule,
          {
            ...options,
            parseNumbers: getParseNumberBoolean(fieldData?.inputType),
            fieldData,
          },
          meta
        );
        omissions.rule(rule, result);
        return result;
      })
      .filter(Boolean);

    if (expressions.length === 0 && omissions.group(rg)) return '';

    const result =
      expressions.length > 0
        ? expressions.length === 1 && !hasChildRules
          ? expressions[0]
          : `${combinator}:[${expressions.join(',')}]`
        : fallbackExpression;

    return rg.not ? `"$nor":[${isBracketed(result) ? result : `{${result}}`}]` : result;
  };

  const processedQuery = processRuleGroup(query, true);
  return isBracketed(processedQuery) ? processedQuery : `{${processedQuery}}`;
};
