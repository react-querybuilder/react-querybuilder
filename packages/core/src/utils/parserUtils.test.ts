import { canonicalNumber } from './parserUtils';

describe('canonicalNumber', () => {
  it('keeps significant digits and the exponent', () => {
    expect(canonicalNumber('1.50')).toBe('15e-1');
    expect(canonicalNumber('100')).toBe('1e2');
    expect(canonicalNumber('0.0')).toBe('0');
    expect(canonicalNumber('-0012.3400e2')).toBe('-1234e0');
    expect(canonicalNumber('0x10')).toBe('16e0');
  });

  it('handles a long run of zeros before a nonzero digit', () => {
    const n = 100_000;
    const z = `1${'0'.repeat(n)}1`;
    const start = performance.now();
    expect(canonicalNumber(z)).toBe(`${z}e0`);
    expect(canonicalNumber(`1${'0'.repeat(n)}`)).toBe(`1e${n}`);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
