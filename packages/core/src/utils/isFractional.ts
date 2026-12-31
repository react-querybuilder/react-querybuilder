/**
 * Whether a numeric string represents a non-integer (`1.5`, `15e-1`, `3/2`, but not `1.0` or
 * `4/2`). Checks the text since large non-integers round to integers as `number`s.
 *
 * @internal
 */
export const isFractional = (s: string): boolean => {
  const str = s.trim().replaceAll(/[,_]/g, '');
  if (/^[+-]?\s*(?:\d+\s*)?[¼-¾⅐-⅞]/.test(str)) return true;
  const fraction = /^[+-]?\s*(?:\d+\s+)?(\d+)\s*[/⁄]\s*(0*[1-9]\d*)/.exec(str);
  if (fraction) return !!(BigInt(fraction[1]) % BigInt(fraction[2]));
  // Always matches (every part is optional)
  const [, int, decimals = '', exponent = '0'] = /^[+-]?\s*(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?/i.exec(
    str
  )!;
  const digits = int + decimals;
  // Loop instead of `/0+$/`, which is quadratic for long runs of zeros
  let significantLength = digits.length;
  while (digits[significantLength - 1] === '0') significantLength--;
  return (
    significantLength > 0 && decimals.length - Number(exponent) > digits.length - significantLength
  );
};
