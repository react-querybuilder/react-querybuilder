/* @vitest-environment node */

import { getOperators } from 'drizzle-orm';
import { PgDialect, pgTable, text } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import type { FormatQueryOptions, RuleGroupType, RuleGroupTypeAny, RuleType } from '../../../types';
import { convertToIC } from '../../convertQuery';
import { formatQuery } from '../formatQuery';

const or0 = Symbol('or');
const and0 = Symbol('and');
const not0 = Symbol('not');
const eq0 = Symbol('eq');
const context = { sequelizeOperators: { or: or0, and: and0, not: not0, eq: eq0 } };
const tanStackDbOperators = {
  eq: (...args: unknown[]) => ['eq', ...args],
  and: (...args: unknown[]) => ['and', ...args],
  or: (...args: unknown[]) => ['or', ...args],
  not: (...args: unknown[]) => ['not', ...args],
};
const condition = (v: unknown) => ({ v, eq: (x: unknown) => condition(['eq', v, x]) });
type Condition = ReturnType<typeof condition>;
const fns = {
  and: (...args: Condition[]) => condition(['and', ...args.map(c => c.v)]),
  or: (...args: Condition[]) => condition(['or', ...args.map(c => c.v)]),
};
const columns = pgTable('t', { a: text('a') });

const format = (
  query: RuleGroupTypeAny,
  fmt: string,
  options: FormatQueryOptions = {}
): unknown => {
  if (fmt === 'drizzle') {
    const where = formatQuery(query, { ...options, format: 'drizzle' })(columns, getOperators());
    return where && new PgDialect().sqlToQuery(where).sql;
  }
  if (fmt === 'tanstack_db') {
    const where = formatQuery(query, {
      ...options,
      format: 'tanstack_db',
      context: { tanStackDbOperators },
    }) as unknown as (refs: unknown) => unknown;
    return where({ t: { a: 't.a' } });
  }
  if (fmt === 'prisma_orm') {
    const where = formatQuery(query, { ...options, format: 'prisma_orm' });
    return where({ a: condition('a') }, { fns }).v;
  }
  return formatQuery(query, { ...options, format: fmt, context } as FormatQueryOptions);
};

const a: RuleType = { field: 'a', operator: '=', value: 'b' };
const empty: RuleGroupType = { combinator: 'and', rules: [] };
const notEmpty: RuleGroupType = { ...empty, not: true };
const or = (...rules: RuleGroupType['rules']): RuleGroupType => ({ combinator: 'or', rules });
const and = (...rules: RuleGroupType['rules']): RuleGroupType => ({ combinator: 'and', rules });

const mongoFalse = { $nor: [{ $and: [{ $expr: true }] }] };
const esA = { term: { a: 'b' } };
const jlA = { '==': [{ var: 'a' }, 'b'] };

// [format, negated empty root, `a OR NOT ()`, `a AND NOT ()`]
const negatedEmpty: [string, unknown, unknown, unknown][] = [
  ['sql', 'NOT (1 = 1)', "(a = 'b' or NOT (1 = 1))", "(a = 'b' and NOT (1 = 1))"],
  [
    'parameterized',
    { sql: 'NOT (1 = 1)', params: [] },
    { sql: '(a = ? or NOT (1 = 1))', params: ['b'] },
    { sql: '(a = ? and NOT (1 = 1))', params: ['b'] },
  ],
  [
    'parameterized_named',
    { sql: 'NOT (1 = 1)', params: {} },
    { sql: '(a = :a_1 or NOT (1 = 1))', params: { a_1: 'b' } },
    { sql: '(a = :a_1 and NOT (1 = 1))', params: { a_1: 'b' } },
  ],
  ['cel', '!(1 == 1)', 'a == "b" || !(1 == 1)', 'a == "b" && !(1 == 1)'],
  ['spel', '!(1 == 1)', "a == 'b' or !(1 == 1)", "a == 'b' and !(1 == 1)"],
  ['jsonata', '$not(1 = 1)', 'a = "b" or $not(1 = 1)', 'a = "b" and $not(1 = 1)'],
  ['sparql', '!(1 = 1)', '?a = "b" || !(1 = 1)', '?a = "b" && !(1 = 1)'],
  ['cypher', 'NOT (1 = 1)', "a = 'b' OR NOT (1 = 1)", "a = 'b' AND NOT (1 = 1)"],
  ['gql', 'NOT (1 = 1)', "a = 'b' OR NOT (1 = 1)", "a = 'b' AND NOT (1 = 1)"],
  [
    'natural_language',
    '(1 is 1) is not true',
    "a is 'b', or (1 is 1) is not true",
    "a is 'b', and (1 is 1) is not true",
  ],
  [
    'gremlin',
    '.not(__.identity())',
    ".or(__.has('a', 'b'), __.not(__.identity()))",
    ".has('a', 'b').not(__.identity())",
  ],
  ['ldap', '(!(objectClass=*))', '(|(a=b)(!(objectClass=*)))', '(&(a=b)(!(objectClass=*)))'],
  ['jsonlogic', false, { or: [jlA, false] }, { and: [jlA, false] }],
  [
    'elasticsearch',
    { match_none: {} },
    { bool: { should: [esA, { match_none: {} }] } },
    { bool: { must: [esA, { match_none: {} }] } },
  ],
  [
    'mongodb_query',
    mongoFalse,
    { $or: [{ a: 'b' }, mongoFalse] },
    { $and: [{ a: 'b' }, mongoFalse] },
  ],
  [
    'mongodb',
    JSON.stringify(mongoFalse),
    JSON.stringify({ $or: [{ a: 'b' }, mongoFalse] }),
    JSON.stringify({ $and: [{ a: 'b' }, mongoFalse] }),
  ],
  // Prisma ignores an empty `OR` unless it's at the root
  ['prisma', { OR: [] }, { OR: [{ a: 'b' }] }, { OR: [] }],
  ['prisma_orm', ['or'], ['or', ['eq', 'a', 'b'], ['or']], ['and', ['eq', 'a', 'b'], ['or']]],
  ['drizzle', '1 = 0', '("t"."a" = $1 or 1 = 0)', '("t"."a" = $1 and 1 = 0)'],
  [
    'sequelize',
    { [or0]: [] },
    { [or0]: [{ a: { [eq0]: 'b' } }, { [or0]: [] }] },
    { [and0]: [{ a: { [eq0]: 'b' } }, { [or0]: [] }] },
  ],
  [
    'tanstack_db',
    ['not', ['eq', 1, 1]],
    ['or', ['eq', 't.a', 'b'], ['not', ['eq', 1, 1]]],
    ['and', ['eq', 't.a', 'b'], ['not', ['eq', 1, 1]]],
  ],
];

const nothingLeft: RuleType[] = [
  { ...a, muted: true },
  { ...a, field: '~' },
  { ...a, operator: '~' },
  { ...a, operator: 'between', value: ['x'] },
  { ...a, id: 'invalid' },
];
const validator = () => ({ invalid: false });

describe.each(negatedEmpty)('%s', (fmt, root, inOr, inAnd) => {
  it('exports negated empty groups as false', () => {
    expect(format(notEmpty, fmt)).toEqual(root);
    expect(format(or(a, notEmpty), fmt)).toEqual(inOr);
    expect(format(and(a, notEmpty), fmt)).toEqual(inAnd);
  });

  it('exports negated empty groups as false w/ independent combinators', () => {
    expect(format(convertToIC(notEmpty), fmt)).toEqual(root);
    expect(format(convertToIC(or(a, notEmpty)), fmt)).toEqual(inOr);
  });

  it.each(['', 'FALLBACK'])('ignores fallbackExpression for negated empty groups (%o)', fb => {
    expect(format(notEmpty, fmt, { fallbackExpression: fb })).toEqual(root);
    expect(format(or(a, notEmpty), fmt, { fallbackExpression: fb })).toEqual(inOr);
  });

  it('omits emptied groups', () => {
    for (const rule of nothingLeft) {
      for (const nested of [and(rule), { ...and(rule), not: true }, and(and(rule))]) {
        for (const outer of [or, and]) {
          const expected = format(outer(a), fmt);
          expect(format(outer(a, nested), fmt, { validator })).toEqual(expected);
          expect(format(convertToIC(outer(nested, a, a)), fmt, { validator })).toEqual(
            format(convertToIC(outer(a, a)), fmt)
          );
        }
      }
    }
  });

  it('uses the fallback for an emptied root', () => {
    const fallback = format(empty, fmt);
    for (const rule of nothingLeft) {
      for (const query of [and(rule), { ...and(rule), not: true }, and(and(rule))]) {
        expect(format(query, fmt, { validator })).toEqual(fallback);
      }
    }
  });
});

describe('natural_language', () => {
  it('exports negated empty XOR groups like other groups', () => {
    expect(formatQuery({ combinator: 'xor', not: true, rules: [] }, 'natural_language')).toBe(
      '(1 is 1) is not true'
    );
  });
});

describe('independent combinators', () => {
  const c: RuleType = { field: 'c', operator: '=', value: 'd' };
  const x = and({ ...a, muted: true });
  // Others convert to standard groups first
  const formats = [
    'sql',
    'parameterized',
    'parameterized_named',
    'cel',
    'spel',
    'jsonata',
    'sparql',
    'cypher',
    'gql',
    'natural_language',
    'gremlin',
  ];

  it.each(formats)('keep the loosest combinator around omitted rules and groups (%s)', fmt => {
    for (const omit of [x, x.rules[0] as RuleType]) {
      for (const [rules, kept] of [
        [[a, 'or', omit, 'and', c], 'or'],
        [[a, 'and', omit, 'or', c], 'or'],
        [[a, 'OR', omit, 'and', omit, 'and', c], 'OR'],
        [[a, 'and', omit, 'and', c], 'and'],
        [[omit, 'or', a, 'and', c], 'and'],
        [[a, 'and', c, 'or', omit], 'and'],
      ] as const) {
        const actual = format({ rules } as unknown as RuleGroupTypeAny, fmt);
        const expected = { rules: [a, kept, c] } as unknown as RuleGroupTypeAny;
        expect(actual).toEqual(format(expected, fmt));
      }
    }
  });

  it('keep "xor" over "and"', () => {
    const rules = [a, 'xor', x, 'and', c];
    expect(formatQuery({ rules } as unknown as RuleGroupTypeAny, 'sql')).toBe(
      "(a = 'b' xor c = 'd')"
    );
  });
});

describe('prisma', () => {
  it('resolves empty groups at any depth', () => {
    expect(formatQuery(or(a, empty), 'prisma')).toEqual({});
    expect(formatQuery(and(a, empty), 'prisma')).toEqual({ AND: [{ a: 'b' }, {}] });
    expect(formatQuery({ ...and(empty), not: true }, 'prisma')).toEqual({ OR: [] });
    expect(formatQuery(or(a, { ...and(a, notEmpty), not: true }), 'prisma')).toEqual({});
    expect(formatQuery({ ...or(a, { ...and(notEmpty), not: true }), not: true }, 'prisma')).toEqual(
      { OR: [] }
    );
  });

  it('resolves negated empty groups at any depth', () => {
    const none = { OR: [] };
    expect(formatQuery(or(notEmpty, notEmpty), 'prisma')).toEqual(none);
    expect(formatQuery(and(a, and(a, notEmpty)), 'prisma')).toEqual(none);
    expect(formatQuery(or(a, and(a, notEmpty)), 'prisma')).toEqual({ OR: [{ a: 'b' }] });
    expect(formatQuery({ ...and(a, notEmpty), not: true }, 'prisma')).toEqual({});
    expect(formatQuery({ ...or(a, notEmpty), not: true }, 'prisma')).toEqual({
      NOT: { OR: [{ a: 'b' }] },
    });
  });

  it('keeps `not` on nested groups', () => {
    const c: RuleType = { field: 'c', operator: '=', value: 'd' };
    const not = (rg: RuleGroupType): RuleGroupType => ({ ...rg, not: true });
    expect(formatQuery(and(a, not(and(c))), 'prisma')).toEqual({
      AND: [{ a: 'b' }, { NOT: { c: 'd' } }],
    });
    expect(formatQuery(and(a, not(or(a, c))), 'prisma')).toEqual({
      AND: [{ a: 'b' }, { NOT: { OR: [{ a: 'b' }, { c: 'd' }] } }],
    });
    expect(formatQuery(not(and(not(and(c)))), 'prisma')).toEqual({
      NOT: { AND: [{ NOT: { c: 'd' } }] },
    });
    expect(formatQuery(convertToIC(and(a, not(and(c)))), 'prisma')).toEqual({
      AND: [{ a: 'b' }, { NOT: { c: 'd' } }],
    });
  });
});

describe('subqueries', () => {
  const match = (value: RuleGroupType): RuleGroupType =>
    and({ field: 'f', operator: '=', match: { mode: 'some' }, value });

  it.each([
    ['cel', 'f.exists(elem_alias, !(1 == 1))'],
    ['cypher', 'any(elem_alias IN f WHERE NOT (1 = 1))'],
    ['jsonlogic', { and: [{ some: [{ var: 'f' }, false] }] }],
    ['elasticsearch', { bool: { must: [{ nested: { path: 'f', query: { match_none: {} } } }] } }],
  ])('keep negated empty groups (%s)', (fmt, expected) => {
    expect(format(match(notEmpty), fmt)).toEqual(expected);
  });
});
