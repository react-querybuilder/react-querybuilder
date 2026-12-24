import jsonata from 'jsonata';
import { SpelExpressionEvaluator } from 'spel2js';
import type { ExportFormat, FormatQueryOptions, RuleGroupType } from '../../../types';
import { parseCEL } from '../../parseCEL';
import { parseJSONata } from '../../parseJSONata';
import { parseSPARQL } from '../../parseSPARQL';
import { parseSpEL } from '../../parseSpEL';
import { formatQuery } from '../formatQuery';

const query = (operator: string, value: unknown): RuleGroupType => ({
  combinator: 'and',
  rules: [{ field: 'f', operator, value }],
});
const fq = (
  format: ExportFormat,
  operator: string,
  value: unknown,
  opts?: FormatQueryOptions
): unknown => formatQuery(query(operator, value), { ...opts, format } as FormatQueryOptions);

const list = [1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];

describe.each([
  [
    'cel',
    ['double("NaN")', 'double("Infinity")', 'double("-Infinity")'],
    'f in [1, double("NaN"), double("Infinity"), double("-Infinity")]',
    '(f >= 1 && f <= double("Infinity"))',
    '(f < double("NaN") || f > 5)',
  ],
  [
    'spel',
    ['(0.0/0.0)', '(1.0/0.0)', '(-1.0/0.0)'],
    '(f == 1 or f == (0.0/0.0) or f == (1.0/0.0) or f == (-1.0/0.0))',
    '(f >= 1 and f <= (1.0/0.0))',
    '(f < (0.0/0.0) or f > 5)',
  ],
  [
    'jsonata',
    ['(0/0)', '(1/0)', '(-1/0)'],
    'f in [1, (0/0), (1/0), (-1/0)]',
    '(f >= 1 and f <= (1/0))',
    '$not(f >= (0/0) and f <= 5)',
  ],
  [
    'sparql',
    ['"NaN"^^xsd:double', '"INF"^^xsd:double', '"-INF"^^xsd:double'],
    '?f IN (1, "NaN"^^xsd:double, "INF"^^xsd:double, "-INF"^^xsd:double)',
    '?f >= 1 && ?f <= "INF"^^xsd:double',
    '(?f < "NaN"^^xsd:double || ?f > 5)',
  ],
] as const)('%s', (format, [nan, inf, negInf], inList, between, notBetween) => {
  const op = format === 'cel' || format === 'spel' ? '==' : '=';
  const f = format === 'sparql' ? '?f' : 'f';

  it('renders non-finite values', () => {
    expect(fq(format, '=', Number.NaN)).toBe(`${f} ${op} ${nan}`);
    expect(fq(format, '=', Number.POSITIVE_INFINITY)).toBe(`${f} ${op} ${inf}`);
    expect(fq(format, '<', Number.NEGATIVE_INFINITY)).toBe(`${f} < ${negInf}`);
    expect(fq(format, 'in', list)).toBe(inList);
    expect(fq(format, 'between', [Number.POSITIVE_INFINITY, 1])).toBe(between);
    expect(fq(format, 'notBetween', [Number.NaN, 5])).toBe(notBetween);
  });

  it('renders numeric strings that overflow', () => {
    expect(fq(format, '=', '1e999', { parseNumbers: true })).toBe(`${f} ${op} ${inf}`);
    expect(fq(format, '=', '-1e999', { parseNumbers: true })).toBe(`${f} ${op} ${negInf}`);
    expect(fq(format, '=', '1e999')).not.toContain(inf);
  });
});

it('emits expressions that evaluate', async () => {
  const spel = (operator: string, value: unknown) =>
    SpelExpressionEvaluator.eval(fq('spel', operator, value), { f: 5 });
  const js = (operator: string, value: unknown) =>
    jsonata(fq('jsonata', operator, value) as string).evaluate({ f: 5 });

  for (const evaluate of [spel, js]) {
    expect(await evaluate('<', Number.POSITIVE_INFINITY)).toBe(true);
    expect(await evaluate('>', Number.NEGATIVE_INFINITY)).toBe(true);
    expect(await evaluate('=', Number.NaN)).toBe(false);
    expect(await evaluate('between', [Number.NEGATIVE_INFINITY, 5])).toBe(true);
  }
});

describe.each([
  ['cel', parseCEL],
  ['spel', parseSpEL],
  ['jsonata', parseJSONata],
  ['sparql', parseSPARQL],
] as const)('%s import', (format, parse) => {
  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'round-trips %s',
    value => {
      const exported = fq(format, '=', value) as string;
      expect(parse(exported).rules).toMatchObject([{ operator: '=', value }]);
    }
  );
});

it('imports non-finite list items', () => {
  const value = [1, Number.NaN, Number.POSITIVE_INFINITY];
  expect(parseCEL(fq('cel', 'in', value) as string, { listsAsArrays: true }).rules).toMatchObject([
    { operator: 'in', value },
  ]);
  expect(parseJSONata(fq('jsonata', 'in', value) as string).rules).toMatchObject([
    { operator: 'in', value },
  ]);
});

it('imports non-finite SPARQL range bounds', () => {
  const exported = fq('sparql', 'between', [1, Number.POSITIVE_INFINITY]) as string;
  expect(parseSPARQL(exported).rules).toMatchObject([
    { operator: '>=', value: 1 },
    { operator: '<=', value: Number.POSITIVE_INFINITY },
  ]);
  expect(parseSPARQL('?f < "-INF"^^xsd:double').rules).toMatchObject([
    { operator: '<', value: Number.NEGATIVE_INFINITY },
  ]);
});

it('leaves similar expressions alone', () => {
  expect(parseCEL('f == double("1")').rules).toEqual([]);
  expect(parseCEL('f == double(g)').rules).toEqual([]);
  expect(parseSpEL('f == (2.0/0.0)').rules).toEqual([]);
  expect(parseJSONata('f = (2/0)').rules).toEqual([]);
});

describe('spel large integers', () => {
  it.each([
    [2_147_483_647, '2147483647'],
    [2_147_483_648, '2147483648L'],
    [-2_147_483_648, '-2147483648L'],
    [BigInt('9223372036854775807'), '9223372036854775807L'],
    [BigInt('9223372036854775808'), "new java.math.BigInteger('9223372036854775808')"],
    [1e20, '100000000000000000000.0'],
    [1.5, '1.5'],
  ])('renders %s', (value, expected) => {
    expect(fq('spel', '=', value)).toBe(`f == ${expected}`);
    expect(fq('spel', 'in', [value])).toBe(`(f == ${expected})`);
  });

  it('suffixes parsed strings and between bounds', () => {
    expect(fq('spel', '>', '3000000000', { parseNumbers: true })).toBe('f > 3000000000L');
    expect(fq('spel', 'between', '3000000000,1')).toBe('(f >= 1 and f <= 3000000000L)');
    expect(parseSpEL('f > 3000000000L').rules).toMatchObject([{ value: 3_000_000_000 }]);
  });
});

describe('formats without a non-finite representation', () => {
  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'skips rules with %s',
    value => {
      expect(fq('mongodb', '=', value)).toBe('{"$and":[{"$expr":true}]}');
      expect(fq('mongodb', 'in', [1, value])).toBe('{"$and":[{"$expr":true}]}');
      expect(fq('elasticsearch', '=', value)).toEqual({});
      expect(fq('elasticsearch', 'in', [1, value])).toEqual({});
      for (const format of ['pinecone', 'chroma', 'qdrant', 'weaviate'] as const) {
        expect(fq(format, '=', value)).toEqual({});
        expect(fq(format, 'in', [1, value])).toEqual({});
      }
      expect(fq('milvus', '=', value)).toBe('');
    }
  );

  it('quotes non-finite numbers in SQL', () => {
    const opts = { parseNumbers: true };
    expect(fq('sql', '=', Number.NaN, opts)).toBe("(f = 'NaN')");
    expect(fq('sql', 'in', [1, Number.POSITIVE_INFINITY], opts)).toBe("(f in (1, 'Infinity'))");
    expect(fq('sql', 'between', [1, Number.POSITIVE_INFINITY], opts)).toBe(
      "(f between '1' and 'Infinity')"
    );
  });
});

describe('diagnostics', () => {
  const codes = (operator: string, value: unknown, opts?: FormatQueryOptions) =>
    formatQuery(query(operator, value), { ...opts, format: 'diagnostics' }).diagnostics.map(
      d => d.code
    );

  it('warns about non-finite values without invalidating', () => {
    const result = formatQuery(query('in', [1, Number.NaN]), 'diagnostics');
    expect(result.diagnostics).toMatchObject([{ code: 'NON_FINITE_VALUE', severity: 'warning' }]);
    expect(result.query.valid).toBe(true);
    expect(codes('=', '1e999', { parseNumbers: true })).toEqual(['NON_FINITE_VALUE']);
    expect(codes('=', '1e999')).toEqual([]);
  });
});
