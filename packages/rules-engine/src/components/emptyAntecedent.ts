import type { RuleGroupTypeAny } from '@react-querybuilder/core';

/**
 * Default consequents have no antecedent, so an empty group is used to resolve their types.
 * Shared so that creation and rendering resolve the same list.
 */
export const emptyAntecedent: RuleGroupTypeAny = { combinator: 'and', rules: [] };
