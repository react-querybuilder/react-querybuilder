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
    ['1_0e3', '10000'],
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
