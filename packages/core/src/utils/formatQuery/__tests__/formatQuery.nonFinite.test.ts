import { isDeepStrictEqual } from 'node:util';
import jsonata from 'jsonata';
import { SpelExpressionEvaluator } from 'spel2js';
import type { ExportFormat, FormatQueryOptions, RuleGroupType, RuleType } from '../../../types';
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
  // Integer division by zero throws in Java
  for (const operand of ['(1/0)', '(-1/0)', '(0/0)', '(1L/0)']) {
    expect(parseSpEL(`f == ${operand}`).rules).toEqual([]);
  }
  for (const operand of ['(1/0.0)', '(1.0/0)', '(1e0/0)', '(1/0d)']) {
    expect(parseSpEL(`f == ${operand}`).rules).toMatchObject([{ value: Infinity }]);
  }
  expect(parseJSONata('f = (2/0)').rules).toEqual([]);
  for (const operand of ['(1/0)[false]', '((1/0)[false])', '(1[false]/0)', '(1/0[false])']) {
    expect(parseJSONata(`f < ${operand}`).rules).toEqual([]);
  }
  expect(parseJSONata('f in [(1/0)[false]]').rules).toEqual([]);
});

it.each([
  ['cel', '(f >= -1 && f <= 5)', '(f >= double("-Infinity") && f <= 5)'],
  ['spel', '(f >= -1 and f <= 5)', '(f >= (-1.0/0.0) and f <= 5)'],
] as const)('%s parses signed bounds containing whitespace', (format, finite, nonFinite) => {
  expect(fq(format, 'between', ['- 1', 5], { parseNumbers: true })).toBe(finite);
  expect(fq(format, 'between', ['- 1e999', 5], { parseNumbers: true })).toBe(nonFinite);
});

describe('SPARQL prefixes', () => {
  it('distinguishes IRI refs from operators', () => {
    expect(parseSPARQL('?f = <https://example.org/ex:item>').rules).toMatchObject([
      { operator: '=', value: '<https://example.org/ex:item>' },
    ]);
    expect(parseSPARQL('?f <"1"^^xsd:double && ?g > 2').rules).toHaveLength(2);
    expect(parseSPARQL('?f <= "1"^^xsd:double && ?g = <urn:a:b>').rules).toHaveLength(2);
  });
});

describe('SPARQL datatypes', () => {
  const xsd = 'http://www.w3.org/2001/XMLSchema#';
  const parseFilter = (prologue: string, literal: string) =>
    parseSPARQL(`${prologue} SELECT * WHERE { FILTER(?f = ${literal}) }`).rules;

  it('resolves the namespace of non-finite literals', () => {
    for (const [prologue, literal] of [
      [`PREFIX xsd: <${xsd}>`, '"INF"^^xsd:double'],
      [`PREFIX xs: <${xsd}>`, '"INF"^^xs:float'],
      [`PREFIX : <${xsd}>`, '"INF"^^:double'],
      ['', `"INF"^^<${xsd}double>`],
      ['', '"INF"^^xsd:double'],
    ]) {
      expect(parseFilter(prologue, literal)).toMatchObject([{ value: Infinity }]);
    }
  });

  it('leaves custom datatypes alone', () => {
    const prologue = 'PREFIX xsd: <https://example.org/types/>';
    expect(parseFilter(prologue, '"INF"^^xsd:double')).toMatchObject([{ value: 'INF' }]);
    expect(parseFilter(prologue, '"NaN"^^xsd:double')).toMatchObject([{ value: 'NaN' }]);
    expect(parseFilter('', '"INF"^^<https://example.org/types#double>')).toMatchObject([
      { value: 'INF' },
    ]);
    expect(parseFilter('', '"INF"^^ex:double')).toMatchObject([{ value: 'INF' }]);
  });
});

describe('cel large integers', () => {
  it.each([
    [BigInt('9223372036854775807'), '9223372036854775807'],
    [BigInt('-9223372036854775808'), '-9223372036854775808'],
    [BigInt('9223372036854775808'), '9223372036854775808u'],
    [BigInt('18446744073709551615'), '18446744073709551615u'],
    [BigInt('18446744073709551616'), '18446744073709551616.0'],
    [BigInt('-9223372036854775809'), '-9223372036854775809.0'],
    [2 ** 63, '9223372036854776000.0'],
    [1e21, '1e+21'],
    [1.5, '1.5'],
  ])('renders %s', (value, expected) => {
    expect(fq('cel', '>', value)).toBe(`f > ${expected}`);
    expect(fq('cel', 'in', [value])).toBe(`f in [${expected}]`);
    expect(fq('cel', 'between', [value, value])).toBe(`(f >= ${expected} && f <= ${expected})`);
    expect(parseCEL(`f > ${expected}`).rules).toMatchObject([{ value: Number(value) }]);
  });

  it('suffixes parsed strings', () => {
    const opts = { parseNumbers: true };
    expect(fq('cel', '>', ' 9223372036854775808 ', opts)).toBe('f > 9223372036854775808u');
  });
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

  it('imports `BigInteger`', () => {
    const big = BigInt('9223372036854775808');
    const roundTrip = (operator: string, value: unknown) =>
      parseSpEL(fq('spel', operator, value) as string).rules;
    expect(roundTrip('=', big)).toEqual([{ field: 'f', operator: '=', value: big }]);
    expect(roundTrip('=', -big)).toEqual([{ field: 'f', operator: '=', value: -big }]);
    expect(roundTrip('in', [1, big])).toMatchObject([
      { operator: '=', value: 1 },
      { operator: '=', value: big },
    ]);
    expect(roundTrip('between', [big, 1])).toMatchObject([
      { operator: '>=', value: 1 },
      { operator: '<=', value: big },
    ]);
  });

  it.each([
    "new java.math.BigDecimal('1')",
    "new BigInteger('1')",
    'new java.math.BigInteger(1)',
    'new java.math.BigInteger()',
    "new java.math.BigInteger('1', 10)",
    "new java.math.BigInteger('abc')",
  ])('ignores %s', operand => {
    expect(parseSpEL(`f == ${operand}`).rules).toEqual([]);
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

  it('skips numeric strings that overflow in vector formats', () => {
    const opts = { parseNumbers: true };
    for (const format of ['pinecone', 'chroma', 'qdrant', 'weaviate', 'milvus'] as const) {
      const empty = format === 'milvus' ? '' : {};
      for (const operator of ['=', '!=', '<']) {
        expect(fq(format, operator, '1e999', opts)).toEqual(empty);
      }
      expect(fq(format, 'in', ['1', '-1e999'], opts)).toEqual(empty);
      expect(fq(format, 'notIn', ['a', '1e999'], opts)).toEqual(empty);
      expect(fq(format, 'between', ['1', '1e999'], opts)).toEqual(empty);
      // Overflows only when parsed in full (`parseFloat` stops at `_`)
      for (const operator of ['=', '<']) {
        expect(fq(format, operator, '1e9_99', opts)).toEqual(empty);
      }
      expect(fq(format, 'in', ['1', '1e9_99'], opts)).toEqual(empty);
      expect(fq(format, 'between', ['1', '1e9_99'], opts)).toEqual(empty);
      expect(fq(format, '<', '1_000', opts)).toEqual(fq(format, '<', 1000));
      // Text is unaffected
      expect(fq(format, '=', 'abc', opts)).not.toEqual(empty);
      expect(fq(format, '=', '1e999')).not.toEqual(empty);
    }
  });

  it('orders non-finite SQL bounds', () => {
    const opts = { parseNumbers: true };
    expect(fq('sql', 'between', [Number.POSITIVE_INFINITY, 5], opts)).toBe(
      "(f between '5' and 'Infinity')"
    );
    expect(fq('sql', 'between', [5, Number.NEGATIVE_INFINITY], opts)).toBe(
      "(f between '-Infinity' and '5')"
    );
    expect(
      fq('sql', 'between', [Number.POSITIVE_INFINITY, 5], { ...opts, preserveValueOrder: true })
    ).toBe("(f between 'Infinity' and '5')");
  });

  it('keeps SQL `between` rules with `NaN` bounds', () => {
    for (const opts of [{}, { parseNumbers: true }]) {
      expect(fq('sql', 'between', [Number.NaN, 5], opts)).toBe("(f between 'NaN' and '5')");
      expect(fq('sql', 'notBetween', [5, Number.NaN], opts)).toBe("(f not between '5' and 'NaN')");
      expect(fq('sql', 'between', [Number.NaN, ''], opts)).toBe('(1 = 1)');
    }
    expect(fq('parameterized', 'between', [Number.NaN, 5])).toEqual({
      sql: '(f between ? and ?)',
      params: [Number.NaN, 5],
    });
  });

  it('quotes numeric strings that overflow in SQL', () => {
    const opts = { parseNumbers: true };
    expect(fq('sql', '=', '1e999', opts)).toBe("(f = 'Infinity')");
    expect(fq('sql', '<', '-1e999', opts)).toBe("(f < '-Infinity')");
    expect(fq('sql', 'in', ['1', '1e999'], opts)).toBe("(f in (1, 'Infinity'))");
    expect(fq('sql', 'between', ['1e999', '1'], opts)).toBe("(f between '1' and 'Infinity')");
    expect(fq('sql', '=', '1e999')).toBe("(f = '1e999')");
  });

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

  it('warns about overflowing range operands that the target format always parses', () => {
    for (const format of ['pinecone', 'chroma', 'qdrant', 'weaviate', 'milvus'] as const) {
      const opts = { diagnosticsTargetFormat: format };
      const empty = format === 'milvus' ? '' : {};
      for (const operator of ['<', '<=', '>', '>=']) {
        expect(fq(format, operator, '1e999')).toEqual(empty);
        expect(codes(operator, '1e999', opts)).toEqual(['NON_FINITE_VALUE']);
      }
      for (const operator of ['between', 'notBetween']) {
        expect(fq(format, operator, '1,1e999')).toEqual(empty);
        expect(codes(operator, '1,1e999', opts)).toEqual(['NON_FINITE_VALUE']);
      }
      // Kept as text
      expect(fq(format, '=', '1e999')).not.toEqual(empty);
      expect(codes('=', '1e999', opts)).toEqual([]);
      expect(codes('<', '1', opts)).toEqual([]);
    }
    expect(codes('<', '1e999')).toEqual([]);
  });

  it('warns about overflowing operands of numeric fields for Weaviate', () => {
    for (const inputType of ['number', 'range', 'bigint', 'text']) {
      const opts = { fields: [{ name: 'f', label: 'F', inputType }], parseNumbers: false };
      const isText = inputType === 'text';
      for (const operator of ['=', '!=', 'in', 'notIn']) {
        const result = fq('weaviate', operator, '1e999', opts);
        expect(Object.keys(result as object).length > 0).toBe(isText);
        expect(codes(operator, '1e999', { ...opts, diagnosticsTargetFormat: 'weaviate' })).toEqual(
          isText ? [] : ['NON_FINITE_VALUE']
        );
        // Other formats keep the value as text
        expect(codes(operator, '1e999', { ...opts, diagnosticsTargetFormat: 'qdrant' })).toEqual(
          []
        );
      }
    }
  });

  it('ignores string-match operands that the target format never parses', () => {
    const fields = [{ name: 'f', label: 'F', inputType: 'number' }];
    const prefixOps = ['contains', 'doesNotContain', 'beginsWith', 'doesNotBeginWith', 'matches'];
    for (const [format, operators] of [
      ['weaviate', [...prefixOps, 'endsWith', 'doesNotEndWith']],
      ['milvus', [...prefixOps, 'endsWith', 'doesNotEndWith']],
      ['qdrant', prefixOps],
    ] as const) {
      const opts = { fields, parseNumbers: true, diagnosticsTargetFormat: format };
      for (const operator of operators) {
        expect(JSON.stringify(fq(format, operator, '1e999', opts))).toContain('1e999');
        expect(codes(operator, '1e999', opts)).toEqual([]);
        expect(codes(operator, Number.NaN, opts)).toContain('NON_FINITE_VALUE');
      }
    }
    expect(codes('contains', '1e999', { parseNumbers: true })).toEqual(['NON_FINITE_VALUE']);
  });

  it('matches "elasticsearch" and "mongodb" number parsing', () => {
    const isSkipped = {
      elasticsearch: (r: unknown) => Object.keys(r as object).length === 0,
      mongodb: (r: unknown) => r === '{"$and":[{"$expr":true}]}',
    };
    const operators = ['=', '!=', '<', '>=', 'in', 'notIn', 'between', 'notBetween'];
    const textOperators = ['contains', 'doesNotBeginWith', 'endsWith', 'matches', 'doesNotMatch'];
    for (const format of ['elasticsearch', 'mongodb'] as const) {
      for (const parseNumbers of [undefined, false, true, 'strict-limited'] as const) {
        for (const inputType of ['number', 'text']) {
          const opts = { parseNumbers, fields: [{ name: 'f', label: 'F', inputType }] };
          const check = (operator: string, value: unknown) => {
            const skipped = isSkipped[format](fq(format, operator, value, opts));
            const reported = codes(operator, value, { ...opts, diagnosticsTargetFormat: format });
            expect([operator, value, reported.includes('NON_FINITE_VALUE')]).toEqual([
              operator,
              value,
              skipped,
            ]);
          };
          for (const operator of operators) {
            for (const value of ['1,1e999', [1, '1e999'], ['a', '1e999'], [1, 2], [1, Infinity]]) {
              if (Array.isArray(value) && !/in|between/i.test(operator)) continue;
              check(operator, value);
            }
            if (!/between/i.test(operator)) check(operator, '1e999');
          }
          for (const operator of textOperators) check(operator, '1e999');
        }
      }
    }

    const between = (diagnosticsTargetFormat: ExportFormat, parseNumbers?: boolean) =>
      codes('between', [1, '1e999'], { diagnosticsTargetFormat, parseNumbers });
    expect(between('elasticsearch')).toEqual(['NON_FINITE_VALUE']);
    expect(between('elasticsearch', false)).toEqual([]);
    expect(between('mongodb')).toEqual(['NON_FINITE_VALUE']);
    expect(between('mongodb', false)).toEqual(['NON_FINITE_VALUE']);
    // Passes the value through
    expect(between('mongodb_query')).toEqual([]);
  });

  it('matches exporter handling of overflowing `bigint` and object operands', () => {
    const big = BigInt(10) ** BigInt(400);
    const operators = ['=', '!=', '<', '>=', 'in', 'notIn', 'between', 'notBetween'];
    for (const [format, skipsBigInt, skipsObjects] of [
      ['pinecone', true, false],
      ['chroma', true, false],
      ['qdrant', true, false],
      ['weaviate', true, false],
      ['milvus', false, false],
      ['mongodb', true, true],
      ['elasticsearch', false, true],
    ] as const) {
      const empty =
        format === 'mongodb' ? '{"$and":[{"$expr":true}]}' : format === 'milvus' ? '' : {};
      const opts = { diagnosticsTargetFormat: format };
      for (const operator of operators) {
        const wrap = (v: unknown) => (/in|between/i.test(operator) ? [1, v] : v);
        for (const value of [big, -big]) {
          const result = fq(format, operator, wrap(value));
          expect(isDeepStrictEqual(result, empty)).toBe(skipsBigInt);
          expect(codes(operator, wrap(value), opts)).toEqual(
            skipsBigInt ? ['NON_FINITE_VALUE'] : []
          );
        }
        expect(codes(operator, wrap(BigInt(5)), opts)).toEqual([]);
        // Vector formats skip all objects, finite or not
        const nested = wrap({ a: [{ b: Number.NaN }] });
        expect(fq(format, operator, nested)).toEqual(empty);
        expect(codes(operator, nested, opts)).toEqual(skipsObjects ? ['NON_FINITE_VALUE'] : []);
        expect(codes(operator, wrap({ a: 1 }), opts)).toEqual([]);
      }
      expect(codes('contains', big, opts)).not.toContain('NON_FINITE_VALUE');
      expect(codes('contains', { a: Number.NaN }, opts)).not.toContain('NON_FINITE_VALUE');
    }
    // Exact in other formats
    expect(codes('=', big)).toEqual([]);
    expect(codes('=', big, { diagnosticsTargetFormat: 'sql' })).toEqual([]);

    // Match mode subqueries
    const subquery = (value: unknown): RuleGroupType => ({
      combinator: 'and',
      rules: [{ field: 'items', operator: '=', match: { mode: 'some' }, value: query('=', value) }],
    });
    for (const [format, value] of [
      ['qdrant', big],
      ['mongodb', big],
      ['mongodb', { a: Number.NaN }],
      ['elasticsearch', { a: Number.NaN }],
    ] as const) {
      expect(
        formatQuery(subquery(value), { format: 'diagnostics', diagnosticsTargetFormat: format })
          .diagnostics
      ).toMatchObject([{ code: 'NON_FINITE_VALUE', path: [0, 0] }]);
      expect(formatQuery(subquery(value), { format } as FormatQueryOptions)).toEqual(
        format === 'mongodb' ? '{"$and":[{"$expr":true}]}' : {}
      );
    }
  });

  it('reports objects that cannot be converted to strings', () => {
    const nullProto = Object.assign(Object.create(null), { a: Number.NaN });
    for (const diagnosticsTargetFormat of ['mongodb', 'elasticsearch'] as const) {
      for (const value of [{ toString: Number.NaN }, nullProto]) {
        expect(codes('=', value, { diagnosticsTargetFormat })).toEqual(['NON_FINITE_VALUE']);
        expect(codes('in', [1, value], { diagnosticsTargetFormat })).toEqual(['NON_FINITE_VALUE']);
      }
    }
  });

  it('ignores values that the operator does not use', () => {
    expect(codes('null', Number.NaN)).toEqual([]);
    expect(codes('notNull', Number.NaN)).toEqual([]);
    expect(codes('between', [1, 2, Number.NaN])).toEqual([]);
    expect(codes('in', [1, 2, Number.NaN])).toEqual(['NON_FINITE_VALUE']);
  });

  it('matches nested field lookup of the target format', () => {
    const field = (name: string, inputType: string) => ({ name, label: name, inputType });
    const items = { name: 'items', label: 'Items' };
    const overflow = { field: 'score', operator: '=', value: '1e999' };
    const some = { mode: 'some' as const };
    const atLeast = { mode: 'atLeast' as const, threshold: 2 };
    const nest = (name: string, match: object, ...rules: unknown[]) =>
      ({ field: name, operator: '=', match, value: { combinator: 'and', rules } }) as RuleType;
    const isReported = (
      rule: RuleType,
      format: ExportFormat,
      fields: FormatQueryOptions['fields']
    ) => {
      const q = { combinator: 'and', rules: [rule] };
      const opts = { fields, parseNumbers: 'strict-limited' } as const;
      const reported = formatQuery(q, {
        ...opts,
        format: 'diagnostics',
        diagnosticsTargetFormat: format,
      }).diagnostics.some(d => d.code === 'NON_FINITE_VALUE');
      const exported = formatQuery(q, { ...opts, format } as FormatQueryOptions) as unknown;
      // The exporter skips the rule if and only if it's reported
      const empty = format === 'mongodb' ? '{"$and":[{"$expr":true}]}' : {};
      expect(reported ? exported : JSON.stringify(exported).includes('1e999')).toEqual(
        reported ? empty : true
      );
      return reported;
    };

    const bareNumeric = [items, field('score', 'number')];
    const fullNumeric = [items, field('items.score', 'number'), field('score', 'text')];
    const fullText = [items, field('items.score', 'text'), field('score', 'number')];
    const subNumeric = [
      { ...items, subproperties: [field('score', 'number')] },
      field('items.score', 'text'),
    ];
    const rule = nest('items', some, overflow);
    const grouped = nest('items', some, { combinator: 'or', rules: [overflow] });
    const deep = nest('items', some, nest('subs', some, overflow));
    const deepFields = [items, field('items.subs.score', 'number')];
    for (const format of ['qdrant', 'elasticsearch', 'mongodb'] as const) {
      for (const r of [rule, grouped]) {
        expect(isReported(r, format, bareNumeric)).toBe(true);
        expect(isReported(r, format, fullNumeric)).toBe(true);
        expect(isReported(r, format, subNumeric)).toBe(true);
        expect(isReported(r, format, fullText)).toBe(false);
      }

      // Multiple levels
      expect(isReported(deep, format, bareNumeric)).toBe(true);
      expect(isReported(deep, format, deepFields)).toBe(true);
      expect(isReported(deep, format, fullText)).toBe(true);
      expect(isReported(deep, format, [items])).toBe(false);
    }

    // Primitive array elements
    const element = nest('scores', some, { ...overflow, field: '' });
    expect(isReported(element, 'elasticsearch', [field('scores', 'number')])).toBe(true);
    expect(isReported(element, 'mongodb', [field('scores', 'number')])).toBe(true);

    // Threshold modes
    expect(isReported(nest('items', atLeast, overflow), 'mongodb', fullNumeric)).toBe(true);
    const deepAtLeast = nest('items', some, nest('subs', atLeast, overflow));
    expect(isReported(deepAtLeast, 'mongodb', deepFields)).toBe(true);
    const deeper = nest('items', atLeast, nest('subs', atLeast, overflow));
    expect(isReported(deeper, 'mongodb', deepFields)).toBe(true);
  });

  it('checks match mode subqueries', () => {
    const some = (field: string, rules: RuleGroupType['rules'], extra = {}) => ({
      field,
      operator: '=',
      match: { mode: 'some' as const },
      value: { combinator: 'and', rules, ...extra },
    });
    const nan = { field: 'score', operator: '=', value: Number.NaN };
    const check = (rule: RuleGroupType['rules'][number], opts?: FormatQueryOptions) => {
      const result = formatQuery(
        { combinator: 'and', rules: [rule] },
        { ...opts, format: 'diagnostics' }
      );
      expect(result.query.valid).toBe(!(rule as RuleGroupType).muted);
      expect(result.stats.totalRules).toBe(1);
      return result.diagnostics.filter(d => d.code === 'NON_FINITE_VALUE').map(d => d.path);
    };

    expect(check(some('items', [{ ...nan, value: 1 }, nan]))).toEqual([[0, 1]]);
    expect(check(some('items', [{ combinator: 'or', rules: [nan] }]))).toEqual([[0, 0, 0]]);
    expect(check(some('items', [some('subs', [nan])]))).toEqual([[0, 0, 0]]);
    expect(check(some('items', [{ ...nan, field: '' }]))).toEqual([[0, 0]]);

    expect(check(some('items', [{ ...nan, muted: true }]))).toEqual([]);
    expect(check(some('items', [nan], { muted: true }))).toEqual([]);
    expect(check({ ...some('items', [nan]), muted: true })).toEqual([]);
    expect(check(some('items', [{ ...nan, valueSource: 'field' }]))).toEqual([]);

    // Independent combinators
    const ic = { rules: [{ ...nan, value: 1 }, 'and', { ...nan, id: 'nan' }] };
    expect(check({ ...some('items', []), value: ic })).toEqual([[0, 2]]);

    // Field-specific `parseNumbers`
    const overflow = some('items', [{ ...nan, value: '1e999' }]);
    const score = { name: 'score', label: 'Score', inputType: 'number' };
    const items = { name: 'items', label: 'Items' };
    const parseNumbers = 'strict-limited';
    expect(check(overflow, { parseNumbers })).toEqual([]);
    for (const fields of [
      [{ ...items, subproperties: [score] }],
      [items, { ...score, name: 'items.score' }],
      [items, score],
    ]) {
      expect(check(overflow, { parseNumbers, fields })).toEqual([[0, 0]]);
    }

    // `subproperties` at multiple levels
    const deep = some('items', [some('subs', [{ ...nan, value: '1e999' }])]);
    const subs = { name: 'subs', label: 'Subs', subproperties: [score] };
    for (const fields of [
      [{ ...items, subproperties: [subs] }],
      [items, { ...subs, name: 'items.subs' }],
    ]) {
      expect(check(deep, { parseNumbers, fields })).toEqual([[0, 0, 0]]);
    }

    // Primitive array elements use the array field's `inputType`
    const element = { field: '', operator: '=', value: '1e999' };
    const scores = { name: 'scores', label: 'Scores', inputType: 'number' };
    expect(check(some('scores', [element]), { parseNumbers, fields: [scores] })).toEqual([[0, 0]]);
    const elementGroup = { combinator: 'or', rules: [element] };
    for (const fields of [
      [{ ...items, subproperties: [scores] }],
      [items, { ...scores, name: 'items.scores' }],
    ]) {
      const opts = { parseNumbers, fields } as const;
      expect(check(some('items', [some('scores', [element])]), opts)).toEqual([[0, 0, 0]]);
      expect(check(some('items', [some('scores', [elementGroup])]), opts)).toEqual([[0, 0, 0, 0]]);
    }

    // Range operands always parsed by the target format
    const range = some('items', [{ ...nan, operator: '<', value: '1e999' }]);
    expect(check(range, { diagnosticsTargetFormat: 'qdrant' })).toEqual([[0, 0]]);
  });
});

describe('objects w/ `toJSON`', () => {
  class Node {
    self: Node = this;
    constructor(private json: unknown) {}
    toJSON() {
      return this.json;
    }
  }
  const cycle: Record<string, unknown> = {};
  cycle.self = cycle;

  it.each<ExportFormat>(['elasticsearch', 'diagnostics'])('%s handles cycles', format => {
    for (const value of [new Node('a'), cycle]) {
      expect(() =>
        fq(format, '=', value, { diagnosticsTargetFormat: 'elasticsearch' })
      ).not.toThrow();
    }
  });

  it('keeps values that serialize as finite', () => {
    const value = new Node('a');
    expect(fq('elasticsearch', '=', value)).toStrictEqual({
      bool: { must: [{ term: { f: value } }] },
    });
    expect(fq('elasticsearch', '=', cycle)).toStrictEqual({
      bool: { must: [{ term: { f: cycle } }] },
    });
  });

  it('omits values that serialize as non-finite', () => {
    expect(fq('elasticsearch', '=', { toJSON: () => Number.NaN })).toStrictEqual({});
  });
});
