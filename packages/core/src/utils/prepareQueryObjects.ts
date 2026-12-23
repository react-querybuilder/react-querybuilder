import type {
  RuleGroupArray,
  RuleGroupICArray,
  RuleGroupType,
  RuleGroupTypeAny,
  RuleGroupTypeIC,
  RuleType,
} from '../types';
import { processMatchMode } from './formatQuery/utils';
import { generateID } from './generateID';
import { isRuleGroup } from './isRuleGroup';

/**
 * Options for {@link prepareRule}/{@link prepareRuleGroup}.
 */
export interface PreparerOptions {
  idGenerator?: () => string;
}

/**
 * Ensures that a rule is valid by adding an `id` property if it does not already exist.
 */
export const prepareRule = (
  rule: RuleType,
  { idGenerator = generateID }: PreparerOptions = {}
): RuleType => {
  const needsId = !rule.id;
  const value = processMatchMode(rule) ? prepareRuleGroup(rule.value, { idGenerator }) : rule.value;
  const valueChanged = !Object.is(value, rule.value);

  if (!needsId && !valueChanged) {
    return rule;
  }

  return {
    ...rule,
    ...(needsId && { id: idGenerator() }),
    ...(valueChanged && { value }),
  };
};

/**
 * Ensures that a rule group is valid by recursively adding an `id` property to the group itself
 * and all its rules and subgroups where one does not already exist.
 */
export const prepareRuleGroup = <RG extends RuleGroupTypeAny>(
  queryObject: RG,
  { idGenerator = generateID }: PreparerOptions = {}
): RG => {
  const needsId = !queryObject.id;
  let rulesChanged = false;
  const newRules: (RuleGroupTypeAny | RuleType | string)[] = [];

  for (let i = 0; i < queryObject.rules.length; i++) {
    const r = queryObject.rules[i];
    if (typeof r === 'string') {
      newRules.push(r);
    } else {
      const prepared = isRuleGroup(r)
        ? prepareRuleGroup(r, { idGenerator })
        : prepareRule(r, { idGenerator });
      newRules.push(prepared);
      if (prepared !== r) {
        rulesChanged = true;
      }
    }
  }

  if (!needsId && !rulesChanged) {
    return queryObject;
  }

  return {
    ...queryObject,
    ...(needsId && { id: idGenerator() }),
    rules: newRules as RuleGroupArray | RuleGroupICArray,
  };
};

/**
 * Ensures that a rule or group is valid. See {@link prepareRule} and {@link prepareRuleGroup}.
 */
export const prepareRuleOrGroup = (
  rg: RuleGroupTypeAny | RuleType,
  { idGenerator = generateID }: PreparerOptions = {}
): RuleGroupType | RuleGroupTypeIC | RuleType =>
  isRuleGroup(rg) ? prepareRuleGroup(rg, { idGenerator }) : prepareRule(rg, { idGenerator });

/**
 * Resolves the query a query builder should render from the available sources, in precedence
 * order: the controlled `query`, then whatever is already in the store, then the uncontrolled
 * `defaultQuery`, then a freshly created empty group.
 *
 * The result is prepared with {@link prepareRuleGroup} unless it already has an `id`, which is
 * taken to mean it has been prepared before—most often because the caller is passing back the
 * object it received from `onQueryChange`.
 *
 * @group Query Tools
 */
export const resolveCandidateQuery = <RG extends RuleGroupTypeAny>(
  sources: {
    query?: RG;
    storeQuery?: RG;
    defaultQuery?: RG;
    fallbackQuery: RG;
  },
  options?: { idGenerator?: () => string }
): RG => {
  const candidateQuery =
    sources.query ?? sources.storeQuery ?? sources.defaultQuery ?? sources.fallbackQuery;

  return candidateQuery.id ? candidateQuery : prepareRuleGroup(candidateQuery, options);
};
