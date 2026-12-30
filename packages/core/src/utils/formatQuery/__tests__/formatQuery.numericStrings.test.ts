import type { ExportFormat, ParseNumbersPropConfig } from '../../../types';
import { formatQuery } from '../formatQuery';
import { parseExactNumber } from '../internalUtils';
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

const formats: [
  ExportFormat,
  (n: string) => string,
  inList: string,
  between: (a: string, b: string) => string,
][] = [
  ['sql', n => `(f = ${n})`, '(f in (1234, 5))', (a, b) => `(f between ${a} and ${b})`],
  ['cypher', n => `f = ${n}`, 'f IN [1234, 5]', (a, b) => `${a} <= f AND f <= ${b}`],
  ['gql', n => `f = ${n}`, 'f IN [1234, 5]', (a, b) => `${a} <= f AND f <= ${b}`],
  [
    'gremlin',
    n => `.has('f', ${n})`,
    ".has('f', within(1234, 5))",
    (a, b) => `.has('f', between(${a}, ${b}))`,
  ],
  ['sparql', n => `?f = ${n}`, '?f IN (1234, 5)', (a, b) => `?f >= ${a} && ?f <= ${b}`],
  ['cel', n => `f == ${n}`, 'f in [1234, 5]', (a, b) => `(f >= ${a} && f <= ${b})`],
  ['spel', n => `f == ${n}`, '(f == 1234 or f == 5)', (a, b) => `(f >= ${a} and f <= ${b})`],
  ['jsonata', n => `f = ${n}`, 'f in [1234, 5]', (a, b) => `(f >= ${a} and f <= ${b})`],
  ['ldap', n => `(f=${n})`, '(|(f=1234)(f=5))', (a, b) => `(&(f>=${a})(f<=${b}))`],
  [
    'natural_language',
    n => `f is ${n}`,
    'f is one of the values (1234 or 5)',
    (a, b) => `f is between ${a} and ${b}`,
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
    expect(fq(format, 'between', ['1,234', '5'])).toBe(between('5', '1234'));
  });

  it('keeps precision of large integers', () => {
    const suffix = format === 'spel' ? 'L' : '';
    for (const value of ['9007199254740993', '9,007,199,254,740,993', 9007199254740993n]) {
      expect(fq(format, '=', value)).toBe(eq(`9007199254740993${suffix}`));
    }
    const result = fq(format, 'between', ['9,007,199,254,740,993', '9007199254740992']);
    expect(result).toBe(between(`9007199254740992${suffix}`, `9007199254740993${suffix}`));
  });

  it('keeps precision of integer-valued fractions', () => {
    const suffix = format === 'spel' ? 'L' : '';
    for (const [value, expected] of [
      ['9007199254740993/1', '9007199254740993'],
      ['-9,007,199,254,740,993 / 1', '-9007199254740993'],
      ['18014398509481986/2', '9007199254740993'],
      ['9007199254740992 2/2', '9007199254740993'],
    ]) {
      expect(fq(format, '=', value)).toBe(eq(`${expected}${suffix}`));
    }
    expect(fq(format, '=', '4/2')).toBe(eq('2'));
  });

  it('orders "between" values as rendered', () => {
    const [int, printed] = ['1152921504606846979', '1152921504606847000'];
    const suffix = format === 'spel' ? 'L' : '';
    // `Number(printed)` is actually 1152921504606846976
    for (const value of [
      [int, Number(printed)],
      [Number(printed), int],
      [BigInt(int), Number(printed)],
      [Number(printed), BigInt(int)],
    ]) {
      expect(fq(format, 'between', value)).toBe(between(`${int}${suffix}`, `${printed}${suffix}`));
    }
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

it.each([
  [9007199254740993n, '9007199254740992.5'],
  ['9007199254740994', '9007199254740993.5'],
  ['9007199254740992.75', '9007199254740992.5'],
  ['-9007199254740992.5', -9007199254740993n],
])('orders large non-integers without losing precision (%s, %s)', (larger, smaller) => {
  for (const value of [
    [larger, smaller],
    [smaller, larger],
  ]) {
    expect(fq('sparql', 'between', value)).toBe(`?f >= ${smaller} && ?f <= ${larger}`);
  }
});

it('does not round large non-integers up to the next integer', () => {
  expect(parseExactNumber('9007199254740992.5')).toBe(9007199254740992);
  expect(parseExactNumber('18014398509481985/2')).toBe(9007199254740992);
  expect(parseExactNumber('9007199254740993.0')).toBe(9007199254740993n);
});

it('orders E notation and non-finite values as numbers', () => {
  expect(fq('cypher', 'between', ['1e3', '5'])).toBe('5 <= f AND f <= 1e3');
  expect(fq('sparql', 'between', [Infinity, '5'])).toBe('?f >= 5 && ?f <= "INF"^^xsd:double');
});

it('keeps whitespace-only values in "ldap"', () => {
  expect(fq('ldap', '=', ' ')).toBe('(f=)');
  expect(fq('ldap', '!=', ' ')).toBe('(!(f=))');
  expect(fq('ldap', 'beginsWith', ' ')).toBe('(f=*)');
  expect(fq('ldap', '=', '')).toBe(fq('ldap', '=', null));
});

it('orders text formats by the rendered value of large non-integers', () => {
  const [int, decimal] = ['1152921504606846977', '1152921504606846980.5'];
  for (const value of [
    [int, decimal],
    [decimal, int],
  ]) {
    expect(fq('sql', 'between', value)).toBe(`(f between ${int} and 1152921504606847000)`);
    expect(fq('cypher', 'between', value)).toBe(`${int} <= f AND f <= ${decimal}`);
  }
});

it('orders integers and E notation exactly', () => {
  expect(fq('sparql', 'between', [1000000000000000000004n, 1e21])).toBe(
    '?f >= 1e+21 && ?f <= 1000000000000000000004'
  );
});

it('orders params by value', () => {
  // `Number('1152921504606846980')` is 1152921504606846976
  const [num, big] = [Number('1152921504606846980'), 1152921504606846978n];
  for (const value of [
    [big, '1152921504606846980'],
    [num, big],
  ]) {
    const q = { combinator: 'and', rules: [{ field: 'f', operator: 'between', value }] };
    const options = { parseNumbers: true } as const;
    expect(formatQuery(q, { ...options, format: 'parameterized' }).params).toEqual([num, big]);
    expect(formatQuery(q, { ...options, format: 'parameterized_named' }).params).toEqual({
      f_1: num,
      f_2: big,
    });
  }
});
