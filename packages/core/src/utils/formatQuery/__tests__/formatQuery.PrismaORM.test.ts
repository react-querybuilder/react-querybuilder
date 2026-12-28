/* @vitest-environment node */

// Tests the calls made to Prisma's API. For "correctness" tests, see `dbquery.prisma_orm.*`.

import type { FormatQueryOptions, RuleGroupTypeAny, RuleType } from '../../../types';
import { QueryManager } from '../../QueryManager';
import { prismaORMFallback } from '../defaultRuleGroupProcessorPrismaORM';
import { defaultRuleProcessorPrismaORM } from '../defaultRuleProcessorPrismaORM';
import { formatQuery } from '../formatQuery';
import {
  getValidationTestData,
  queryAllOperators,
  queryAllOperatorsRandomCase,
} from '../formatQueryTestUtils';

// Conditions and fields render as strings, but like Prisma's they have comparison methods
const expr = (sql: string): Record<string, unknown> => {
  const arg = (v: unknown): string =>
    Array.isArray(v)
      ? `[${v.map(x => arg(x)).join(', ')}]`
      : v && typeof v === 'object'
        ? `${v as unknown as string}`
        : typeof v === 'bigint'
          ? `${v}n`
          : JSON.stringify(v);
  return new Proxy(
    {},
    {
      get: (_t, method) =>
        method === 'toString' || method === Symbol.toPrimitive
          ? () => sql
          : (...args: unknown[]) =>
              expr(`${sql}.${String(method)}(${args.map(a => arg(a)).join(', ')})`),
    }
  );
};
const model = new Proxy({}, { get: (_t, field) => expr(String(field)) });
const fns = {
  and: (...x: unknown[]) => expr(`and(${x.join(', ')})`),
  or: (...x: unknown[]) => expr(`or(${x.join(', ')})`),
};

const run = (query: RuleGroupTypeAny, options: FormatQueryOptions = {}) =>
  `${formatQuery(query, { ...options, format: 'prisma_orm' })(model, { fns })}`;

const runRule = (rule: Partial<RuleType>, options: FormatQueryOptions = {}) =>
  run({ combinator: 'and', rules: [{ field: 'f', operator: '=', value: 'v', ...rule }] }, options);

it('handles all operators', () => {
  const expected = `and(${[
    'f.neq("v")',
    'f.lt(123)',
    'f.lte(123)',
    'f.eq("v")',
    'f.gt(123)',
    'f.gte(123)',
    'f.like("v%")',
    'and(f.gte(123), f.lte(456))',
    'f.like("%v%")',
    'f.like("v%").eq(false)',
    'f.like("%v%").eq(false)',
    'f.like("%v").eq(false)',
    'f.like("%v")',
    'f.in(["v", "x"])',
    'or(f.lt(123), f.gt(456))',
    'f.notIn(["v", "x"])',
    'f.isNotNull()',
    'f.isNull()',
  ].join(', ')})`;
  expect(run(queryAllOperators)).toBe(expected);
  expect(run(queryAllOperatorsRandomCase)).toBe(expected);
});

it('handles groups', () => {
  const a = { field: 'a', operator: '=', value: 1 };
  const b = { field: 'b', operator: '=', value: 2 };
  expect(
    run({
      not: true,
      combinator: 'or',
      rules: [a, { not: true, combinator: 'and', rules: [a, b] }, { combinator: 'or', rules: [] }],
    })
  ).toBe('or(a.eq(1), and(a.eq(1), b.eq(2)).eq(false)).eq(false)');
  expect(run({ rules: [a, 'or', b, 'and', a] })).toBe('or(a.eq(1), and(b.eq(2), a.eq(1)))');
});

it('ignores combinator case', () => {
  const a = { field: 'a', operator: '=', value: 1 };
  const b = { field: 'b', operator: '=', value: 2 };
  for (const or of ['OR', 'Or']) {
    expect(run({ combinator: or, rules: [a, b] })).toBe('or(a.eq(1), b.eq(2))');
    expect(run({ rules: [a, or, b] } as RuleGroupTypeAny)).toBe('or(a.eq(1), b.eq(2))');
  }
  expect(run({ combinator: 'AND', rules: [a, b] })).toBe('and(a.eq(1), b.eq(2))');
});

it('handles `valueSource: "field"`', () => {
  const f2f = (operator: string, value: unknown) =>
    runRule({ operator, value, valueSource: 'field' }, { parseNumbers: true });
  expect(f2f('=', 'g')).toBe('and(f.eq(g))');
  expect(f2f('in', 'g,h')).toBe('and(f.in([g, h]))');
  expect(f2f('between', 'h,g')).toBe('and(and(f.gte(h), f.lte(g)))');
  for (const op of ['contains', 'beginsWith', 'endsWith']) {
    expect(f2f(op, 'g')).toBe('and()');
    expect(f2f(`doesNot${op[0].toUpperCase()}${op.slice(1).replace('sW', 'W')}`, 'g')).toBe(
      'and()'
    );
  }
});

it('parses numbers', () => {
  expect(runRule({ value: '12' })).toBe('and(f.eq("12"))');
  expect(runRule({ value: '12' }, { parseNumbers: true })).toBe('and(f.eq(12))');
  expect(runRule({ value: 12n }, { parseNumbers: true })).toBe('and(f.eq(12n))');
  expect(runRule({ operator: 'in', value: '1,x' }, { parseNumbers: true })).toBe(
    'and(f.in([1, "x"]))'
  );
  const between = { operator: 'between', value: '34,22' };
  expect(runRule(between)).toBe('and(and(f.gte(22), f.lte(34)))');
  expect(runRule(between, { preserveValueOrder: true })).toBe('and(and(f.gte(34), f.lte(22)))');
  expect(runRule(between, { parseNumbers: false })).toBe('and(and(f.gte("34"), f.lte("22")))');
  expect(runRule({ operator: 'between', value: 'b,a' })).toBe('and(and(f.gte("b"), f.lte("a")))');
});

it('escapes `like` wildcards', () => {
  const rule = { operator: 'contains', value: String.raw`5%_\ ` };
  expect(runRule(rule)).toBe(`and(f.like(${JSON.stringify(String.raw`%5%_\ %`)}))`);
  expect(runRule(rule, { escapeLikeWildcards: true })).toBe(
    `and(f.like(${JSON.stringify(String.raw`%5\%\_\\ %`)}))`
  );
});

it('omits unsupported rules', () => {
  expect(runRule({ operator: 'invalid' })).toBe('and()');
  expect(runRule({ operator: 'between', value: '1' })).toBe('and()');
  expect(runRule({ operator: 'between', value: ['', '1'] })).toBe('and()');
  expect(runRule({ value: { combinator: 'and', rules: [] }, match: { mode: 'all' } })).toBe(
    'and()'
  );
  expect(runRule({ value: 'not a group', match: { mode: 'all' } })).toBe('and()');
});

it('omits rules when context is missing', () => {
  const rule = { field: 'f', operator: '=', value: 'v' };
  expect(defaultRuleProcessorPrismaORM(rule, {})).toBeUndefined();
  expect(defaultRuleProcessorPrismaORM(rule, { context: { prismaModel: model } })).toBeUndefined();
});

it('works with QueryManager', () => {
  const qm = new QueryManager({
    combinator: 'and',
    rules: [{ field: 'f', operator: '=', value: 'v' }],
  });
  expect(`${qm.format('prisma_orm')(model, { fns })}`).toBe('and(f.eq("v"))');
});

describe('validation', () => {
  // Omitted titles have no valid rules
  const validationResults: Record<string, string> = {
    'should invalidate prisma_orm rule by validator function': 'and(field2.eq(""))',
    'should invalidate prisma_orm rule specified by validationMap': 'and(field2.eq(""))',
    'should convert prisma_orm inner group with no rules to fallbackExpression':
      'and(field.eq(""))',
    'should omit invalid prisma_orm inner group among valid siblings':
      'and(field.eq(""), field3.eq(""))',
    'should invalidate prisma_orm following combinator of first rule':
      'or(and(field2.eq("")), field3.eq(""))',
    'should invalidate prisma_orm preceding combinator of non-first rule':
      'or(and(field.eq("")), field3.eq(""))',
  };
  for (const vtd of getValidationTestData('prisma_orm')) {
    it(vtd.title, () => {
      const result = run(vtd.query, vtd.options);
      expect(result).toBe(validationResults[vtd.title] ?? 'and()');
    });
  }

  it('uses the fallback when the validator returns false', () => {
    expect(
      formatQuery(
        { combinator: 'and', rules: [] },
        { format: 'prisma_orm', validator: () => false }
      )
    ).toBe(prismaORMFallback);
  });
});
