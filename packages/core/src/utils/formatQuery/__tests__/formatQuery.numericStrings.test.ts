import type { ExportFormat, FormatQueryOptions } from '../../../types';
import { formatQuery } from '../formatQuery';

const fq = (
  format: ExportFormat,
  operator: string,
  value: unknown,
  opts: FormatQueryOptions = { parseNumbers: true }
): unknown =>
  formatQuery({ combinator: 'and', rules: [{ field: 'f', operator, value }] }, {
    ...opts,
    format,
  } as FormatQueryOptions);

type Expected = (a: string, b: string) => string;

const formats: [ExportFormat, gt: (a: string) => string, inList: Expected, between: Expected][] = [
  [
    'sql',
    a => `(f > ${a})`,
    (a, b) => `(f in (${a}, ${b}))`,
    (a, b) => `(f between ${a} and ${b})`,
  ],
  [
    'gremlin',
    a => `.has('f', gt(${a}))`,
    (a, b) => `.has('f', within(${a}, ${b}))`,
    (a, b) => `.has('f', between(${a}, ${b}))`,
  ],
  ['cypher', a => `f > ${a}`, (a, b) => `f IN [${a}, ${b}]`, (a, b) => `${a} <= f AND f <= ${b}`],
  ['gql', a => `f > ${a}`, (a, b) => `f IN [${a}, ${b}]`, (a, b) => `${a} <= f AND f <= ${b}`],
  [
    'sparql',
    a => `?f > ${a}`,
    (a, b) => `?f IN (${a}, ${b})`,
    (a, b) => `?f >= ${a} && ?f <= ${b}`,
  ],
  ['cel', a => `f > ${a}`, (a, b) => `f in [${a}, ${b}]`, (a, b) => `(f >= ${a} && f <= ${b})`],
  [
    'spel',
    a => `f > ${a}`,
    (a, b) => `(f == ${a} or f == ${b})`,
    (a, b) => `(f >= ${a} and f <= ${b})`,
  ],
  [
    'jsonata',
    a => `f > ${a}`,
    (a, b) => `f in [${a}, ${b}]`,
    (a, b) => `(f >= ${a} and f <= ${b})`,
  ],
  [
    'ldap',
    a => `(&(f>=${a})(!(f=${a})))`,
    (a, b) => `(|(f=${a})(f=${b}))`,
    (a, b) => `(&(f>=${a})(f<=${b}))`,
  ],
];

describe.each(formats)('%s', (format, gt, inList, between) => {
  it.each([
    ['1,234', '1234'],
    ['1_234', '1234'],
    [' -1,234.5 ', '-1234.5'],
    ['1 1/2', '1.5'],
    ['1_0e3', '10e3'],
    ['2_000.0000000000001', '2000.0000000000001'],
    ['9_007_199_254_740_993.1', '9007199254740993.1'],
    ['0_123', '123'],
  ])('renders %j as a number', (value, expected) => {
    expect(fq(format, '>', value)).toBe(gt(expected));
    expect(fq(format, 'in', [value, '20,000'])).toBe(inList(expected, '20000'));
  });

  it.each(['1234', '007', '1.50', '1e3', '+5', '.5', '-0'])('keeps %j verbatim', value => {
    expect(fq(format, '>', ` ${value} `)).toBe(gt(value));
  });

  it('renders and orders "between" values as numbers', () => {
    expect(fq(format, 'between', ['1,234', '2_000'])).toBe(between('1234', '2000'));
    expect(fq(format, 'between', ['2_000', '1,234'])).toBe(between('1234', '2000'));
    expect(
      fq(format, 'between', ['2_000', '1,234'], { parseNumbers: true, preserveValueOrder: true })
    ).toBe(between('2000', '1234'));
  });

  it('does not parse numbers unless `parseNumbers` is set', () => {
    expect(fq(format, '>', '1,234', {})).toContain('1,234');
    expect(fq(format, 'in', ['1,234'], { parseNumbers: false })).toContain('1,234');
  });
});

it.each(formats.filter(([format]) => ['gremlin', 'cypher', 'gql', 'sparql'].includes(format)))(
  '%s orders "between" values that exceed the safe integer range',
  (format, _gt, _inList, between) => {
    const expected = between('9007199254740992', '9007199254740993');
    expect(fq(format, 'between', ['9,007,199,254,740,993', '9,007,199,254,740,992'])).toBe(
      expected
    );
    expect(fq(format, 'between', ['9007199254740993', '9007199254740992'])).toBe(expected);
    expect(fq(format, 'between', ['9,007,199,254,740,993.1', '9007199254740993'])).toBe(
      between('9007199254740993', '9007199254740993.1')
    );
    for (const [a, b] of [
      ['18014398509481985', '18014398509481985.1'],
      ['18014398509481985.1', '18014398509481985.2'],
      ['-18014398509481985.1', '-18014398509481985'],
      ['18014398509481985', '1.80143985094819851e16'],
      ['1e-400', '2e-400'],
      ['1e-5000', '1'],
    ]) {
      expect(fq(format, 'between', [a, b])).toBe(between(a, b));
      expect(fq(format, 'between', [b, a])).toBe(between(a, b));
    }
    expect(fq(format, 'between', ['18014398509481984.1', 18014398509481984])).toBe(
      between('18014398509481984', '18014398509481984.1')
    );
    for (const opts of [{}, { parseNumbers: true }]) {
      expect(fq(format, 'between', [9007199254740993n, 9007199254740992], opts)).toBe(expected);
    }
  }
);

it('retains the precision of large integers with separators', () => {
  const value = '12,345,678,901,234,567,890';
  expect(fq('sql', '>', value)).toBe('(f > 12345678901234567890)');
  expect(fq('cypher', '>', value)).toBe('f > 12345678901234567890');
  expect(fq('cel', '>', value)).toBe('f > 12345678901234567890u');
  expect(fq('spel', '>', value)).toBe("f > new java.math.BigInteger('12345678901234567890')");
});

it('does not change ldap string-match values', () => {
  expect(fq('ldap', 'contains', '1,234')).toBe('(f=*1,234*)');
});
