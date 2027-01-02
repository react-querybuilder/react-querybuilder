import {
  normalizeDigits,
  numericRegexWithTrailingInvalid,
  superSubDigitsRegex,
  superSubDigitToAsciiMap,
  vulgarFractionsRegex,
  vulgarFractionToAsciiMap,
} from 'numeric-quantity';

type SuperSubDigit = keyof typeof superSubDigitToAsciiMap;
type VulgarFraction = keyof typeof vulgarFractionToAsciiMap;

// Same normalization as `numericQuantity`
const normalize = (s: string) =>
  normalizeDigits(
    s
      .replaceAll(vulgarFractionsRegex, vf => ` ${vulgarFractionToAsciiMap[vf as VulgarFraction]}`)
      .replaceAll(/(\p{Nd})([⁰¹²³⁴⁵⁶⁷⁸⁹]+\s*[/⁄])/gu, '$1 $2')
      .replaceAll(superSubDigitsRegex, d => superSubDigitToAsciiMap[d as SuperSubDigit])
      .replace('⁄', '/')
      .trim()
  );

/** Loop instead of `/0+$/`, which is quadratic for long runs of zeros */
export const trimTrailingZeros = (digits: string): string => {
  let { length } = digits;
  while (digits[length - 1] === '0') length--;
  return digits.slice(0, length);
};

/**
 * Whether a numeric string represents a non-integer (`1.5`, `15e-1`, `3/2`, but not `1.0` or
 * `4/2`). Checks the text since large non-integers round to integers as `number`s. Ignores the
 * same trailing characters as `numericQuantity`.
 *
 * @internal
 */
export const isFractional = (s: string): boolean => {
  const match = numericRegexWithTrailingInvalid.exec(normalize(s));
  if (!match) return false;
  // Separators are only removed from the part that gets parsed
  const [int, tail] = [match[2], match[3] ?? ''].map(p => p.replaceAll(/[,_]/g, ''));
  if (tail.includes('/')) {
    const [numerator, denominator] = tail.split('/').map(p => p.trim());
    const d = BigInt(denominator);
    // The whole part of a mixed number doesn't matter
    return !!d && !!(BigInt(numerator || int) % d);
  }
  const [decimals, exponent = '0'] = tail.replace('.', '').split(/e/i);
  const digits = int + decimals;
  const significantLength = trimTrailingZeros(digits).length;
  return (
    significantLength > 0 && decimals.length - Number(exponent) > digits.length - significantLength
  );
};
