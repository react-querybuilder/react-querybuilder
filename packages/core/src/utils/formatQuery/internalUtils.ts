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
 * Parses a numeric value (see {@link shouldRenderAsNumber}), using `bigint` for integers that would
 * lose precision. Overflowing strings are `±Infinity`, and E notation is always a `number`.
 *
 * @internal
 */
export const parseExactNumber = (v: unknown): number | bigint => {
  const n: number | bigint = parseNumber(v, { parseNumbers: 'strict' });
  return Number.isInteger(n) && !Number.isSafeInteger(n) && !/e/i.test(`${v}`)
    ? parseNumber(v, { parseNumbers: 'strict', bigIntOnOverflow: true })
    : n;
};

// Valid number literal in every format
const plainNumberRegex = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:e[+-]?\d+)?$/i;

/**
 * Renders a numeric value (see {@link shouldRenderAsNumber}) as a number literal. Strings are
 * normalized as text where possible to avoid losing precision. Others (fractions) are parsed.
 *
 * @internal
 */
export const renderNumber = (v: unknown): string => {
  if (typeof v !== 'string') return `${v}`;
  const s = v
    .trim()
    .replaceAll(/[,_]/g, '')
    // `+5`, `- 5`, `010` (octal in Groovy), and `.5` aren't valid in every format
    .replace(
      /^([+-]?)\s*(?:0+(?=\d))?(?=(\.?))/,
      (_, sign: string, dot: string) => `${sign === '-' ? '-' : ''}${dot ? '0' : ''}`
    );
  return plainNumberRegex.test(s) ? s : `${parseNumber(v, { parseNumbers: 'strict' })}`;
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
    typeof v === 'number' || typeof v === 'bigint' || shouldRenderAsNumber(v, parseNumbers)
      ? parseExactNumber(v)
      : Number.NaN;
  return toNum(second) < toNum(first) ? [second, first] : [first, second];
};

/** Escapes LF/CR as `\n`/`\r`, for languages that don't allow them in string literals. */
export const escapeNewlines = (s: string): string =>
  s.replaceAll('\n', String.raw`\n`).replaceAll('\r', String.raw`\r`);
