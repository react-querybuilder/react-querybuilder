/* @vitest-environment node */

import { describe, expect, it } from 'vitest';
import type { FormatQueryOptions, RuleGroupType, RuleType } from '../../../types';
import { formatQuery } from '../formatQuery';

const s = '9007199254740993';
const n = 9007199254740993n;
const rounded = 9007199254740992;
const s2 = '9007199254740995';
const n2 = 9007199254740995n;

// Renders calls as strings, so `bigint`s are distinguishable from `number`s
const render = (v: unknown): string =>
  Array.isArray(v)
    ? `[${v.map(x => render(x)).join(',')}]`
    : typeof v === 'bigint'
      ? `${v}n`
      : typeof v === 'string'
        ? v
        : JSON.stringify(v);
const call =
  (name: string) =>
  (...args: unknown[]) =>
    `${name}(${args.map(a => render(a)).join(',')})`;
const ops = new Proxy({}, { get: (_t, k) => call(String(k)) });
const column = (name: string): unknown =>
  new Proxy(
    {},
    {
      get: (_t, k) =>
        k === Symbol.toPrimitive || k === 'toString'
          ? () => name
          : (...args: unknown[]) => call(`${name}.${String(k)}`)(...args),
    }
  );

const query = (operator: string, value: unknown): RuleGroupType => ({
  combinator: 'and',
  rules: [{ field: 'f', operator, value }],
});

const rules = [
  ['=', s],
  ['in', [s, '5']],
  ['between', [s2, s]],
] as const;

const run = (
  format: string,
  operator: string,
  value: unknown,
  options: FormatQueryOptions = {}
) => {
  const o = {
    format,
    parseNumbers: true,
    bigIntOnOverflow: true,
    ...options,
    context: {
      columns: { f: 'f' },
      drizzleOperators: ops,
      sequelizeOperators: new Proxy({}, { get: (_t, k) => k }),
      tanStackDbOperators: ops,
      _tanstackDbRefs: { t: { f: 'f' } },
      _tanstackDbPrimaryRef: 't',
    },
  } as FormatQueryOptions;
  const result = formatQuery(query(operator, value), o) as unknown;
  if (format === 'drizzle') {
    return (result as (...a: unknown[]) => unknown)({ f: 'f' }, ops);
  }
  if (format === 'tanstack_db') {
    return (result as (...a: unknown[]) => unknown)({ t: { f: 'f' } });
  }
  return format === 'prisma_orm'
    ? (result as (...a: unknown[]) => unknown)(
        new Proxy({}, { get: (_t, k) => column(String(k)) }),
        { fns: { and: call('and'), or: call('or') } }
      )
    : result;
};

const expected: [string, unknown, unknown, unknown][] = [
  [
    'parameterized',
    { sql: '(f = ?)', params: [n] },
    { sql: '(f in (?, ?))', params: [n, 5] },
    { sql: '(f between ? and ?)', params: [n, n2] },
  ],
  [
    'parameterized_named',
    { sql: '(f = :f_1)', params: { f_1: n } },
    { sql: '(f in (:f_1, :f_2))', params: { f_1: n, f_2: 5 } },
    { sql: '(f between :f_1 and :f_2)', params: { f_1: n, f_2: n2 } },
  ],
  ['mongodb', `{"f":${s}}`, `{"f":{"$in":[${s},5]}}`, `{"f":{"$gte":${s},"$lte":${s2}}}`],
  ['mongodb_query', { f: n }, { f: { $in: [n, 5] } }, { f: { $gte: n, $lte: n2 } }],
  ['prisma', { f: n }, { f: { in: [n, 5] } }, { f: { gte: n, lte: n2 } }],
  [
    'jsonlogic',
    { and: [{ '==': [{ var: 'f' }, n] }] },
    { and: [{ in: [{ var: 'f' }, [n, 5]] }] },
    { and: [{ '<=': [n, { var: 'f' }, n2] }] },
  ],
  [
    'elasticsearch',
    { bool: { must: [{ term: { f: n } }] } },
    { bool: { must: [{ bool: { should: [{ term: { f: n } }, { term: { f: 5 } }] } }] } },
    { bool: { must: [{ range: { f: { gte: n, lte: n2 } } }] } },
  ],
  ['sequelize', { f: { eq: n } }, { f: { in: [n, 5] } }, { f: { between: [n, n2] } }],
  ['drizzle', `and(eq(f,${n}n))`, `and(inArray(f,[${n}n,5]))`, `and(between(f,${n}n,${n2}n))`],
  ['tanstack_db', `eq(f,${n}n)`, `inArray(f,[${n}n,5])`, `and(gte(f,${n}n),lte(f,${n2}n))`],
  [
    'prisma_orm',
    `and(f.eq(${n}n))`,
    `and(f.in([${n}n,5]))`,
    `and(and(f.gte(${n}n),f.lte(${n2}n)))`,
  ],
];

describe.each(expected)('"%s" w/ `bigIntOnOverflow`', (format, ...results) => {
  it.each(rules.map((r, i) => [...r, results[i]]))('%s', (operator, value, result) => {
    expect(run(format, operator as string, value)).toStrictEqual(result);
  });
});

it('keeps the default output', () => {
  const options = { bigIntOnOverflow: false };
  expect(run('parameterized', '=', s, options)).toStrictEqual({
    sql: '(f = ?)',
    params: [rounded],
  });
  expect(run('mongodb_query', '=', s, options)).toStrictEqual({ f: rounded });
  expect(formatQuery(query('=', s), { format: 'prisma', parseNumbers: true })).toStrictEqual({
    f: rounded,
  });
});

it.each([
  ['5', 5],
  ['1.5', 1.5],
  ['9007199254740993.5', 9007199254740994],
  ['-9007199254740993', -n],
  ['9,007,199,254,740,993', n],
  ['abc', 'abc'],
])('parses %s', (value, result) => {
  expect(run('parameterized', '=', value)).toStrictEqual({ sql: '(f = ?)', params: [result] });
  expect(run('prisma', '=', value)).toStrictEqual({ f: result });
});

it('only parses what `parseNumbers` parses', () => {
  const options = { parseNumbers: false };
  expect(run('parameterized', '=', s, options)).toStrictEqual({ sql: '(f = ?)', params: [s] });
  expect(run('jsonlogic', '=', s, options)).toStrictEqual({ and: [{ '==': [{ var: 'f' }, s] }] });
  // "between" values are parsed unless `parseNumbers` is `false`
  expect(run('jsonlogic', 'between', [s, s2], { parseNumbers: undefined })).toStrictEqual({
    and: [{ '<=': [n, { var: 'f' }, n2] }],
  });
});

it('converts `mongodb_query` integers too large for 64 bits to `number`', () => {
  expect(run('mongodb_query', '=', '1180591620717411303424')).toStrictEqual({ f: 2 ** 70 });
});

it.each(['json', 'json_without_ids'])('applies to "%s"', format => {
  for (const [value, result] of [
    [s, `{"$bigint":"${s}"}`],
    [`${s},5`, `[{"$bigint":"${s}"},5]`],
    [[s], `[{"$bigint":"${s}"}]`],
  ] as const) {
    expect((run(format, 'in', value) as string).replaceAll(/\s/g, '')).toContain(
      `"value":${result}`
    );
  }
});

describe('subqueries', () => {
  const rule: RuleType = {
    field: 'f',
    operator: '=',
    value: { combinator: 'and', rules: [{ field: 'e', operator: '=', value: s }] },
    match: { mode: 'some' },
  };
  const sub = (format: 'parameterized' | 'mongodb_query' | 'jsonlogic' | 'elasticsearch') =>
    formatQuery(
      { combinator: 'and', rules: [rule] },
      { format, parseNumbers: true, bigIntOnOverflow: true, preset: 'postgresql' }
    );

  it('applies', () => {
    expect(sub('parameterized')).toHaveProperty('params', [n]);
    expect(sub('mongodb_query')).toStrictEqual({ 'f.e': n });
    expect(sub('jsonlogic')).toStrictEqual({
      and: [{ some: [{ var: 'f' }, { '==': [{ var: 'e' }, n] }] }],
    });
    expect(sub('elasticsearch')).toStrictEqual({
      bool: {
        must: [{ nested: { path: 'f', query: { bool: { must: [{ term: { 'f.e': n } }] } } } }],
      },
    });
  });
});

describe('E notation and overflow', () => {
  it.each([
    '1e20',
    '-1E20',
    '- 1e20',
    '+\n1e20',
    '1e²⁰',
    '¹e20',
    '1e400',
    '1e30000',
    '9007199254740993e0',
    '9'.repeat(400),
  ])('ignores the option for %s', value => {
    for (const format of [
      'parameterized',
      'mongodb_query',
      'prisma',
      'jsonlogic',
      'elasticsearch',
      'json',
      'diagnostics',
    ]) {
      for (const operator of ['=', 'between']) {
        const v = operator === '=' ? value : [value, value];
        expect(run(format, operator, v)).toStrictEqual(
          run(format, operator, v, { bigIntOnOverflow: false })
        );
      }
    }
  });
});

describe.each(['native', 'native-limited', 'enhanced', 'strict', 'strict-limited'] as const)(
  '`parseNumbers: "%s"`',
  parseNumbers => {
    const json = (value: string) =>
      JSON.parse(
        formatQuery(
          { combinator: 'and', rules: [{ field: 'f', operator: '=', value }] },
          {
            format: 'json_without_ids',
            fields: [{ name: 'f', label: 'f', inputType: 'number' }],
            parseNumbers,
            bigIntOnOverflow: true,
          }
        )
      ).rules[0].value;

    it('applies the option', () => {
      expect(json(s)).toStrictEqual({ $bigint: s });
      expect(json(`-${s}`)).toStrictEqual({ $bigint: `-${s}` });
      expect(json('5')).toBe(5);
      expect(json('1e20')).toBe(1e20);
      expect(json('abc')).toBe(parseNumbers.startsWith('native') ? null : 'abc');
    });
  }
);

it.each<[string, unknown]>([
  [`${s} eggs`, { $bigint: s }],
  [`${s}.0`, { $bigint: s }],
  [`${s}.5`, 9007199254740994],
  [`${s}.`, { $bigint: s }],
  [`${s}.e2`, 900719925474099300],
  [`${s}.0e2`, 900719925474099300],
  ['9_007_199_254_740_993', 9],
  ['.5e20', 5e19],
])('applies the option to the part "native" parses of %s', (value, expected1) => {
  const result = run('json_without_ids', '=', value, { parseNumbers: 'native' }) as string;
  expect(JSON.parse(result).rules[0].value).toStrictEqual(expected1);
});
