/* @vitest-environment node */

import { describe, expect, it } from 'vitest';
import type { MatchConfig, RuleType } from '../../../types';
import { defaultRuleProcessorLDAP } from '../defaultRuleProcessorLDAP';
import { defaultRuleProcessorPrisma } from '../defaultRuleProcessorPrisma';
import { defaultRuleProcessorSequelize } from '../defaultRuleProcessorSequelize';
import { defaultRuleProcessorTanStackDB } from '../defaultRuleProcessorTanStackDB';
import { formatQuery } from '../formatQuery';

const op = (...args: unknown[]) => args;
const tanStackDbContext = {
  tanStackDbOperators: { eq: op, and: op, or: op },
  _tanstackDbRefs: { t: { f: 't.f' } },
  _tanstackDbPrimaryRef: 't',
};
const sequelizeContext = { sequelizeOperators: { eq: Symbol.for('eq') } };

const matches: MatchConfig[] = [
  { mode: 'some' },
  { mode: 'all' },
  { mode: 'atLeast' },
  { mode: 'atMost', threshold: -1 },
  { mode: 'exactly', threshold: 'x' as unknown as number },
];

const matchRule = (match: MatchConfig): RuleType => ({
  field: 'f',
  operator: '=',
  match,
  value: { combinator: 'and', rules: [{ field: 'x', operator: '=', value: 'y' }] },
});

describe('formats without match mode support', () => {
  it.each([
    ...matches.map(matchRule),
    // Non-group `value`
    { field: 'a', operator: '=', value: 'b', match: { mode: 'all' } } satisfies RuleType,
  ])('omit %o', rule => {
    expect(defaultRuleProcessorLDAP(rule, {})).toBe('');
    expect(defaultRuleProcessorPrisma(rule, {})).toBeUndefined();
    expect(defaultRuleProcessorSequelize(rule, { context: sequelizeContext })).toBeUndefined();
    expect(defaultRuleProcessorTanStackDB(rule, { context: tanStackDbContext })).toBeUndefined();

    const query = { combinator: 'and', rules: [rule] };
    expect(formatQuery(query, 'ldap')).toBe('');
    expect(formatQuery(query, 'prisma')).toEqual({});
  });
});
