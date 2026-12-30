import type { ExportFormat, ParseNumbersPropConfig } from '../../../types';
import { formatQuery } from '../formatQuery';
import { shouldRenderAsNumber } from '../utils';

const fq = (
  format: ExportFormat,
  operator: string,
  value: unknown,
  parseNumbers: ParseNumbersPropConfig = true,
  inputType = 'number'
) =>
  formatQuery({ combinator: 'and', rules: [{ field: 'f', operator, value }] }, {
    format,
    parseNumbers,
    fields: [{ name: 'f', label: 'f', inputType }],
  } as { format: 'sql' });

const formats: [ExportFormat, (n: string) => string, inList: string, between: string][] = [
  ['sql', n => `(f = ${n})`, '(f in (1234, 5))', '(f between 5 and 1234)'],
  ['cypher', n => `f = ${n}`, 'f IN [1234, 5]', '5 <= f AND f <= 1234'],
  ['gql', n => `f = ${n}`, 'f IN [1234, 5]', '5 <= f AND f <= 1234'],
  ['gremlin', n => `.has('f', ${n})`, ".has('f', within(1234, 5))", ".has('f', between(5, 1234))"],
  ['sparql', n => `?f = ${n}`, '?f IN (1234, 5)', '?f >= 5 && ?f <= 1234'],
  ['cel', n => `f == ${n}`, 'f in [1234, 5]', '(f >= 5 && f <= 1234)'],
  ['spel', n => `f == ${n}`, '(f == 1234 or f == 5)', '(f >= 5 and f <= 1234)'],
  ['jsonata', n => `f = ${n}`, 'f in [1234, 5]', '(f >= 5 and f <= 1234)'],
  ['ldap', n => `(f=${n})`, '(|(f=1234)(f=5))', '(&(f>=5)(f<=1234))'],
  [
    'natural_language',
    n => `f is ${n}`,
    'f is one of the values (1234 or 5)',
    'f is between 5 and 1234',
  ],
];

describe.each(formats)('numeric strings (%s)', (format, eq, inList, between) => {
  it.each([
    ['1,234', '1234'],
    ['1_234', '1234'],
    ['-1,234.5', '-1234.5'],
    [' 1 1/2 ', '1.5'],
    ['3/4', '0.75'],
    ['+5', '5'],
    ['010', '10'],
    ['.5', '0.5'],
    ['1,234e2', '1234e2'],
    ['- 5', '-5'],
    ['-.5', '-0.5'],
    ['00', '0'],
    ['00.5', '0.5'],
    ['1/3', '0.3333333333333333'],
    ['-1 1/2', '-1.5'],
    ['01/2', '0.5'],
    // Precision is kept
    ['.1234567890123456789', '0.1234567890123456789'],
    ['9,007,199,254,740,993.5', '9007199254740993.5'],
    // Already valid; not parsed
    [' 1.50\n', '1.50'],
    ['1e3', '1e3'],
    ['1.5E-7', '1.5E-7'],
    ['-0', '-0'],
  ])('%j', (value, expected) => {
    expect(fq(format, '=', value)).toBe(eq(expected));
    for (const parseNumbers of ['strict', 'enhanced', 'native', 'strict-limited'] as const) {
      expect(fq(format, '=', value, parseNumbers)).toBe(eq(expected));
    }
  });

  it('lists', () => {
    expect(fq(format, 'in', ['1,234', '5'])).toBe(inList);
    expect(fq(format, 'in', '1_234, 5')).toBe(inList);
    expect(fq(format, 'between', ['1,234', '5'])).toBe(between);
  });

  it('keeps precision of large integers', () => {
    const suffix = format === 'spel' ? 'L' : '';
    for (const value of ['9007199254740993', '9,007,199,254,740,993', 9007199254740993n]) {
      expect(fq(format, '=', value)).toBe(eq(`9007199254740993${suffix}`));
    }
    const result = fq(format, 'between', ['9,007,199,254,740,993', '9007199254740992']);
    expect(result).toMatch(/9007199254740992\D+9007199254740993/);
  });

  it('does not parse when parseNumbers does not apply', () => {
    for (const value of ['1,234', '010', '1 1/2']) {
      const unparsed = fq(format, '=', value, false);
      expect(unparsed).toContain(format === 'ldap' ? value.replace('/', '\\2f') : value);
      expect(fq(format, '=', value, 'strict-limited', 'text')).toBe(unparsed);
    }
  });

  it('renders "0/0" as a string', () => {
    expect(fq(format, '=', '0/0')).toBe(fq(format, '=', '0/0', false));
    expect(fq(format, 'in', ['0/0'])).toBe(fq(format, 'in', ['0/0'], false));
  });
});

it('shouldRenderAsNumber rejects unparseable strings', () => {
  expect(shouldRenderAsNumber('0/0', true)).toBe(false);
  expect(shouldRenderAsNumber('1/2', true)).toBe(true);
  expect(shouldRenderAsNumber('1e999', true)).toBe(true);
});

it('does not expand E notation', () => {
  expect(fq('sql', 'between', ['1', '1e300'])).toBe('(f between 1 and 1e+300)');
  expect(fq('cypher', '=', '+1e400')).toBe('f = 1e400');
});

it('orders large integers without losing precision', () => {
  expect(fq('cypher', 'between', ['9007199254740993', '9007199254740992'])).toBe(
    '9007199254740992 <= f AND f <= 9007199254740993'
  );
});
