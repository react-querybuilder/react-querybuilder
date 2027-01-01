import type { RuleGroupProcessor, RuleGroupType } from '../../types';
import { convertFromIC } from '../convertQuery';
import { isRuleGroup } from '../isRuleGroup';
import { isRuleOrGroupValid } from '../isRuleOrGroupValid';
import { lc } from '../misc';
import { getOption } from '../optGroupUtils';
import { isEmptyGroup } from './internalUtils';

/**
 * Minimal structural shape of the `fns` object that Prisma ORM 8+ passes to `where` callbacks.
 * Declared locally so the public type surface of this package never references `@prisma/*`.
 *
 * @group Export
 */
export interface PrismaORMFunctionsLike {
  // oxlint-disable-next-line typescript/no-explicit-any
  and: (...conditions: any[]) => any;
  // oxlint-disable-next-line typescript/no-explicit-any
  or: (...conditions: any[]) => any;
}

/**
 * Return type of {@link defaultRuleGroupProcessorPrismaORM}—the function assignable to the
 * `.where()` method of a Prisma ORM 8+ model. The condition type is inferred from the caller's own
 * `fns` object, so it stays exact without importing `@prisma/*` here.
 *
 * @group Export
 */
export type PrismaORMWhereCallback = <Fns extends PrismaORMFunctionsLike>(
  model: object,
  tools: { fns: Fns }
) => ReturnType<Fns['and']>;

/**
 * Default fallback callback used by {@link formatQuery} for the "prisma_orm" format. Matches all
 * rows, but Prisma doesn't consider it a filter so it can't be used for bulk updates/deletes.
 *
 * @group Export
 */
export const prismaORMFallback: PrismaORMWhereCallback = (_model, { fns }) => fns.and();

/** A Prisma condition is a boolean field, so it can be negated by comparing it to `false`. */
interface PrismaORMCondition {
  eq: (value: boolean) => PrismaORMCondition;
}

/**
 * Default rule group processor used by {@link formatQuery} for the "prisma_orm" format (Prisma ORM
 * 8+). The returned function can be passed to the `.where()` method of a model.
 *
 * @example
 * const where = formatQuery(query, 'prisma_orm');
 * const users = await db.orm.public.User.where(where).all();
 *
 * @returns Function that takes a Prisma model accessor and an object containing Prisma's `fns`.
 *
 * @group Export
 */
export const defaultRuleGroupProcessorPrismaORM: RuleGroupProcessor<PrismaORMWhereCallback> = (
  ruleGroup,
  options
) =>
  ((prismaModel: object, { fns: prismaFns }: { fns: PrismaORMFunctionsLike }) => {
    const {
      fields,
      getParseNumberBoolean,
      placeholderFieldName,
      placeholderOperatorName,
      placeholderValueName,
      validateRule,
      validationMap,
      ruleProcessor,
    } = options;

    const processRuleGroup = (rg: RuleGroupType): PrismaORMCondition | undefined => {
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

      const conditions: PrismaORMCondition[] = rg.rules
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
            context: { ...options.context, prismaModel, prismaFns },
          });
        })
        .filter(Boolean);

      if (conditions.length === 0) {
        return rg.not && isEmptyGroup(rg) ? prismaFns.or() : undefined;
      }

      const condition: PrismaORMCondition =
        lc(rg.combinator) === 'or' ? prismaFns.or(...conditions) : prismaFns.and(...conditions);

      // `fns` has no `not`
      return rg.not ? condition.eq(false) : condition;
    };

    return processRuleGroup(convertFromIC(ruleGroup)) ?? prismaFns.and();
  }) as PrismaORMWhereCallback;
