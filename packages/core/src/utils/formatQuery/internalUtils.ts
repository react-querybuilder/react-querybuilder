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
  const toNum = (v: unknown): number | bigint =>
    typeof v === 'bigint'
      ? v
      : typeof v === 'number' || shouldRenderAsNumber(v, parseNumbers)
        ? Number(trimIfString(v))
        : Number.NaN;
  return toNum(second) < toNum(first) ? [second, first] : [first, second];
};

/** Escapes LF/CR as `\n`/`\r`, for languages that don't allow them in string literals. */
export const escapeNewlines = (s: string): string =>
  s.replaceAll('\n', String.raw`\n`).replaceAll('\r', String.raw`\r`);
