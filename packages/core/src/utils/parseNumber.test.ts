import { isFractional } from './isFractional';
import { parseNumber } from './parseNumber';

const emptyObject = {};
const emptyArray = [] as const;

describe('no-ops when parseNumbers is false', () => {
  it.each([[emptyObject], [emptyArray], [''], ['0'], ['1'], ['1abc'], [0]])('%p', v => {
    expect(parseNumber(v)).toBe(v);
    expect(parseNumber(v, { parseNumbers: false })).toBe(v);
  });
});

// Default/strict parser
for (const pn of [true, 'strict'] as const) {
  it(`parses numbers with ${pn === true ? 'default' : pn} parser`, () => {
    expect(parseNumber(emptyObject, { parseNumbers: pn })).toBe(emptyObject);
    expect(parseNumber(emptyArray, { parseNumbers: pn })).toBe(emptyArray);
    expect(parseNumber('', { parseNumbers: pn })).toBe('');
    expect(parseNumber('0', { parseNumbers: pn })).toBe(0);
    expect(parseNumber('1', { parseNumbers: pn })).toBe(1);
    expect(parseNumber('1abc', { parseNumbers: pn })).toBe('1abc');
  });
}

it('parses numbers with native parser', () => {
  expect(parseNumber(emptyObject, { parseNumbers: 'native' })).toBeNaN();
  expect(parseNumber(emptyArray, { parseNumbers: 'native' })).toBeNaN();
  expect(parseNumber('', { parseNumbers: 'native' })).toBeNaN();
  expect(parseNumber('0', { parseNumbers: 'native' })).toBe(0);
  expect(parseNumber('1', { parseNumbers: 'native' })).toBe(1);
  expect(parseNumber('1abc', { parseNumbers: 'native' })).toBe(1);
});

it('parses numbers with enhanced parser', () => {
  expect(parseNumber(emptyObject, { parseNumbers: 'enhanced' })).toBe(emptyObject);
  expect(parseNumber(emptyArray, { parseNumbers: 'enhanced' })).toBe(emptyArray);
  expect(parseNumber('', { parseNumbers: 'enhanced' })).toBe('');
  expect(parseNumber('0', { parseNumbers: 'enhanced' })).toBe(0);
  expect(parseNumber('1', { parseNumbers: 'enhanced' })).toBe(1);
  expect(parseNumber('1abc', { parseNumbers: 'enhanced' })).toBe(1);
});

it('parses numbers as bigints', () => {
  expect(parseNumber('9007199254740991', { parseNumbers: true, bigIntOnOverflow: true })).toBe(
    9_007_199_254_740_991
  );
  expect(parseNumber('9007199254740992', { parseNumbers: true, bigIntOnOverflow: true })).toBe(
    9_007_199_254_740_992n
  );
});

it('only generates bigints for integers', () => {
  const parse = (v: string, parseNumbers: 'strict' | 'enhanced' = 'strict') =>
    parseNumber(v, { parseNumbers, bigIntOnOverflow: true });
  for (const v of [
    '9007199254740992.5',
    '+9,007,199,254,740,992.50',
    '90071992547409925e-1',
    '900719925474099.25e1',
    '18014398509481985/2',
    '9007199254740992 1/2',
    '9007199254740992½',
  ]) {
    expect(parse(v)).toBe(9007199254740992);
  }
  expect(parse('-9007199254740992.5')).toBe(-9007199254740992);
  expect(parse('9007199254740992.5abc', 'enhanced')).toBe(9007199254740992);
  for (const v of [
    '9007199254740993',
    '9007199254740993.0',
    '900719925474099.3e1',
    '90071992547409930e-1',
    '18014398509481986/2',
    '9007199254740992 2/2',
  ]) {
    expect(parse(v)).toBe(9007199254740993n);
  }
  expect(parse('9007199254740993abc', 'enhanced')).toBe(9007199254740993n);
  expect(parse('1.5')).toBe(1.5);
  expect(parse('0.0')).toBe(0);
});

it('checks for non-integers the same way they are parsed', () => {
  const parse = (v: string, parseNumbers: 'strict' | 'enhanced' = 'strict') =>
    parseNumber(v, { parseNumbers, bigIntOnOverflow: true });
  // Ignored suffixes
  for (const v of ['_.5', ',.5', '__5', '_e-1', '_/2', ' .5', '.', '/', 'e', ' 1']) {
    expect(parse(`9007199254740993${v}`, 'enhanced')).toBe(9007199254740993n);
  }
  expect(parse('9007199254740992.5_.5', 'enhanced')).toBe(9007199254740992);
  // Non-ASCII digits and fractions
  for (const v of [
    '900719925474099.3e١',
    '٩٠٠٧١٩٩٢٥٤٧٤٠٩٩٣',
    '９００７１９９２５４７４０９９３.０',
    '¹⁸⁰¹⁴³⁹⁸⁵⁰⁹⁴⁸¹⁹⁸⁶⁄₂',
    '9007199254740992²⁄₂',
    '9,007,199,254,740,993.0_0',
    '900719925474099.3e0_1',
  ]) {
    expect(parse(v)).toBe(9007199254740993n);
  }
  for (const v of [
    '9007199254740992.٥',
    '90071992547409925e-١',
    '¹⁸⁰¹⁴³⁹⁸⁵⁰⁹⁴⁸¹⁹⁸⁵⁄₂',
    '9007199254740992¹⁄₂',
    '9007199254740992 ⅟2',
  ]) {
    expect(parse(v)).toBe(9007199254740992);
  }
  expect(parse('9007199254740993/0')).toBe(Infinity);
  expect(isFractional('abc')).toBe(false);
  expect(isFractional('.5')).toBe(true);
});

it('checks for non-integers in linear time', () => {
  const n = 200_000;
  const start = performance.now();
  expect(isFractional(`1${' '.repeat(n)}x`)).toBe(false);
  expect(isFractional(`-${' '.repeat(n)}x`)).toBe(false);
  expect(isFractional(`1${' '.repeat(n)}½`)).toBe(true);
  expect(isFractional(`${'0'.repeat(n)}1`)).toBe(false);
  expect(isFractional(`1.${'0'.repeat(n)}1`)).toBe(true);
  expect(isFractional(`1.${'0'.repeat(n)}`)).toBe(false);
  expect(performance.now() - start).toBeLessThan(1000);
});
