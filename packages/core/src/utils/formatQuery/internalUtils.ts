import { trimIfString } from '../arrayUtils';
import { lc } from '../misc';
import { parseNumber } from '../parseNumber';
import { getLikeWildcards, shouldRenderAsNumber } from './utils';

// Internal helpers (not re-exported).

/**
 * Lowercases default combinators for case-sensitive formats. Custom combinators are unchanged.
 *
 * @internal
 */
export const normalizeCombinator = (combinator: string): string =>
  /^(?:and|or)$/i.test(combinator) ? lc(combinator) : combinator;

const plainNumberRegex = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

/**
 * Prepares a value that renders as a number (see {@link shouldRenderAsNumber}) for output as a
 * numeric literal. Separators are removed (e.g. `"1,234"` or `"1_234"`), then strings that still
 * aren't valid literals in most languages (e.g. `"1 1/2"`) are parsed. Others keep their precision
 * and notation.
 *
 * @internal
 */
export const toNumericLiteral = (v: unknown): unknown => {
  const trimmed = trimIfString(v);
  if (typeof trimmed !== 'string' || plainNumberRegex.test(trimmed)) return trimmed;
  // Leading zeros left behind by separators (e.g. "0_123") would mean octal in some languages
  const unseparated = trimmed.replaceAll(/[,_]/g, '').replace(/^([+-]?)0+(?=\d)/, '$1');
  return plainNumberRegex.test(unseparated)
    ? unseparated
    : parseNumber(trimmed, { parseNumbers: 'strict', bigIntOnOverflow: true });
};

/**
 * Returns `v` as a number if it's `NaN`/`±Infinity`, including numeric strings that overflow when
 * `parseNumbers` is set, else `undefined`.
 *
 * @internal
 */
export const toNonFinite = (v: unknown, parseNumbers?: boolean): number | undefined => {
  const n: unknown =
    typeof v === 'string' && shouldRenderAsNumber(v, parseNumbers)
      ? parseNumber(v, { parseNumbers: 'strict' })
      : v;
  return typeof n === 'number' && !Number.isFinite(n) ? n : undefined;
};

/**
 * Returns the format-specific expression (from `[NaN, Infinity, -Infinity]`) for a non-finite
 * value (see {@link toNonFinite}), else `undefined`.
 *
 * @internal
 */
export const getNonFiniteLiteral = (
  v: unknown,
  [nan, inf, negInf]: readonly [string, string, string],
  parseNumbers?: boolean
): string | undefined => {
  const n = toNonFinite(v, parseNumbers);
  return n === undefined ? undefined : Number.isNaN(n) ? nan : n > 0 ? inf : negInf;
};

/**
 * Whether a rule processor result contains a `NaN`/`±Infinity` number at any depth.
 *
 * @internal
 */
export const containsNonFinite = (v: unknown): boolean =>
  typeof v === 'number'
    ? !Number.isFinite(v)
    : !!v && typeof v === 'object' && Object.values(v).some(x => containsNonFinite(x));

/**
 * Returns the ` escape '\'` clause for `LIKE` expressions when `escapeLikeWildcards` is set and
 * the rule is a string-match operator w/ a literal value (`valueSource` "value"), else `''`.
 * MySQL string literals need the backslash doubled.
 *
 * @internal
 */
export const getLikeEscapeClause = (
  rule: { operator: string; valueSource?: string },
  { escapeLikeWildcards, preset }: { escapeLikeWildcards?: boolean; preset?: string } = {}
): string =>
  escapeLikeWildcards &&
  (rule.valueSource ?? 'value') === 'value' &&
  getLikeWildcards(lc(rule.operator)).some(Boolean)
    ? ` escape '${preset === 'mysql' ? '\\\\' : '\\'}'`
    : '';

/**
 * Whether numeric literal `a` is less than `b`. Digits are compared exactly, since converting to
 * `number` could round them. Literals with very different exponents are compared as numbers, to
 * avoid generating huge integers.
 *
 * @internal
 */
const isLiteralLess = (a: string, b: string): boolean => {
  const [x, y] = [a, b].map(literal => {
    const [mantissa, exponent = '0'] = literal.toLowerCase().split('e');
    const [int, fraction = ''] = mantissa.split('.');
    return { digits: int + fraction, exponent: Number(exponent) - fraction.length };
  });
  const shift = x.exponent - y.exponent;
  if (!plainNumberRegex.test(a) || !plainNumberRegex.test(b) || Math.abs(shift) > 1000) {
    return Number(a) < Number(b);
  }
  // Pad with zeros so both are integers at the same scale
  return (
    BigInt(x.digits + '0'.repeat(Math.max(shift, 0))) <
    BigInt(y.digits + '0'.repeat(Math.max(-shift, 0)))
  );
};

/**
 * Returns the first two values of a "between"/"notBetween" rule, swapped into ascending order
 * when both render as numbers and `preserveValueOrder` is falsy. Values are otherwise untouched.
 *
 * @internal
 */
export const orderBetweenValues = (
  values: unknown[],
  { parseNumbers, preserveValueOrder }: { parseNumbers?: boolean; preserveValueOrder?: boolean }
): [unknown, unknown] => {
  const [first, second] = values;
  if (preserveValueOrder) return [first, second];
  const toComparable = (v: unknown): unknown =>
    typeof v === 'number' || typeof v === 'bigint'
      ? v
      : shouldRenderAsNumber(v, parseNumbers)
        ? toNumericLiteral(v)
        : Number.NaN;
  const a = toComparable(first);
  const b = toComparable(second);
  const outOfOrder =
    typeof a === 'string' || typeof b === 'string'
      ? isLiteralLess(`${b}`, `${a}`)
      : (b as number | bigint) < (a as number | bigint);
  return outOfOrder ? [second, first] : [first, second];
};

/** Escapes LF/CR as `\n`/`\r`, for languages that don't allow them in string literals. */
export const escapeNewlines = (s: string): string =>
  s.replaceAll('\n', String.raw`\n`).replaceAll('\r', String.raw`\r`);
