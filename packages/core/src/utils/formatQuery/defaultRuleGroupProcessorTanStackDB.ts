import type { RuleGroupProcessor, RuleGroupType } from '../../types';
import { convertFromIC } from '../convertQuery';
import { isRuleGroup } from '../isRuleGroup';
import { isRuleOrGroupValid } from '../isRuleOrGroupValid';
import { lc } from '../misc';
import { getOption } from '../optGroupUtils';
import { isEmptyGroup } from './internalUtils';
import type { TanStackDbWhereCallback, TsDbExpression, TsDbOperators } from './tanStackDbTypes.ts';

/**
 * Default rule group processor used by {@link formatQuery} for the "tanstack_db" format.
 * Returns a `WhereCallback` suitable for TanStack DB's `.where()` method.
 *
 * @example
 * const where = formatQuery(query, { format: 'tanstack_db', context: { tanStackDbOperators: tsdb } });
 * const results = useLiveQuery(q => q.from({ todo: todosCollection }).where(where));
 *
 * @group Export
 */
export const defaultRuleGroupProcessorTanStackDB: RuleGroupProcessor<TanStackDbWhereCallback> =
  (ruleGroup, options) => refs => {
    const {
      fields,
      getParseNumberBoolean,
      placeholderFieldName,
      placeholderOperatorName,
      placeholderValueName,
      validateRule,
      validationMap,
      context = {},
      ruleProcessor,
    } = options;

    const ops = context.tanStackDbOperators as TsDbOperators;

    if (!ops) return undefined;

    const { and, eq, not, or } = ops;

    const fallback = eq(1, 1);

    // Grab ref keys for field resolution (first key is primary)
    const refKeys = Object.keys(refs);

    /* v8 ignore next -- @preserve */
    if (refKeys.length === 0) return fallback;

    const query = convertFromIC(ruleGroup);

    const processRuleGroup = (rg: RuleGroupType): TsDbExpression | undefined => {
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

      const processedRules: TsDbExpression[] = rg.rules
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
          const fieldData = getOption(fields, rule.field);
          return ruleProcessor(rule, {
            ...options,
            parseNumbers: getParseNumberBoolean(fieldData?.inputType),
            fieldData,
            context: {
              ...context,
              _tanstackDbRefs: refs,
              _tanstackDbPrimaryRef: refKeys[0],
            },
          });
        })
        .filter(Boolean);

      if (processedRules.length === 0) {
        // A fallback for an emptied group would widen the query, so omit it instead
        if (!isEmptyGroup(rg) && rg !== query) return undefined;
        return rg.not && isEmptyGroup(rg) ? not(fallback) : fallback;
      }

      // Single expression: no wrapper needed
      const ruleGroupExpr =
        processedRules.length === 1
          ? processedRules[0]
          : lc(rg.combinator) === 'or'
            ? or(...(processedRules as Parameters<typeof or>))
            : and(...(processedRules as Parameters<typeof and>));

      return rg.not ? not(ruleGroupExpr) : ruleGroupExpr;
    };

    return processRuleGroup(query) ?? fallback;
  };
