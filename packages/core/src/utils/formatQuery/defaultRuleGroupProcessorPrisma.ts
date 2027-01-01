import type { RuleGroupProcessor, RuleGroupType } from '../../types';
import { convertFromIC } from '../convertQuery';
import { isRuleGroup } from '../isRuleGroup';
import { isRuleOrGroupValid } from '../isRuleOrGroupValid';
import { getOption } from '../optGroupUtils';
import { isEmptyGroup } from './internalUtils';

/**
 * Default fallback object used by {@link formatQuery} for "prisma" format.
 *
 * @group Export
 */
export const prismaFallback = {} as const;

/**
 * Rule group processor used by {@link formatQuery} for "prisma" format.
 *
 * @group Export
 */
export const defaultRuleGroupProcessorPrisma: RuleGroupProcessor<
  Record<string, unknown> | undefined
> = (ruleGroup, options) => {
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

  // Prisma ignores these within `AND`, `OR`, and `NOT`, so groups containing them are simplified
  const matchNone = { OR: [] };
  const matchAll = prismaFallback;

  const processRuleGroup = (rg: RuleGroupType, outermost?: boolean) => {
    if (
      !isRuleOrGroupValid(
        rg,
        validationMap[
          rg.id ?? /* v8 ignore start -- @preserve */ '' /* v8 ignore stop -- @preserve */
        ]
      )
    ) {
      return outermost ? prismaFallback : undefined;
    }

    const combinator = rg.combinator.toUpperCase();
    let hasChildRules = false;

    const expressions: Record<string, unknown>[] = rg.rules
      .map(rule => {
        if (isRuleGroup(rule)) {
          const processedRuleGroup = processRuleGroup(rule);
          if (processedRuleGroup) {
            hasChildRules = true;
            return processedRuleGroup;
          }
          return undefined;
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
        const fieldData = getOption(fields, rule.field);
        return ruleProcessor(rule, {
          ...options,
          parseNumbers: getParseNumberBoolean(fieldData?.inputType),
          fieldData,
        });
      })
      .filter(Boolean);

    if (expressions.length === 0) {
      // A fallback for an emptied group would widen the query, so omit it instead
      if (!isEmptyGroup(rg) && (rg !== query || options.subqueryDepth)) return undefined;
      return rg.not && isEmptyGroup(rg) ? matchNone : prismaFallback;
    }

    // One `absorbing` member determines the result of the group, and `neutral` ones don't affect it
    const [absorbing, neutral] =
      combinator === 'OR' ? [matchAll, matchNone] : [matchNone, matchAll];
    const remaining = expressions.filter(e => e !== neutral);

    if (remaining.length === 0 || remaining.includes(absorbing)) {
      const matchesAll = (remaining.length === 0 ? neutral : absorbing) === matchAll;
      return matchesAll === !rg.not ? matchAll : matchNone;
    }

    const result =
      remaining.length === 1 && !hasChildRules
        ? remaining[0]
        : { [combinator]: combinator === 'OR' ? remaining : expressions };

    return rg.not ? { NOT: result } : result;
  };

  return processRuleGroup(query, true);
};
