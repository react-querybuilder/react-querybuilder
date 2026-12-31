import { defaultPlaceholderFieldName, defaultPlaceholderOperatorName } from '../../defaults';
import type {
  FormatQueryFinalOptions,
  FormatQueryValidateRule,
  FullField,
  FullOptionList,
  RuleGroupType,
  RuleGroupTypeAny,
  RuleProcessor,
  RuleType,
  ValueProcessorOptions,
} from '../../types';
import { lc } from '../misc';
import { getOption, toFlatOptionArray, toFullOptionList } from '../optGroupUtils';
import { parseNumber } from '../parseNumber';
import { transformQuery } from '../transformQuery';
import { getLikeWildcards, isRegexRuleInvalid, shouldRenderAsNumber } from './utils';

// Internal helpers (not re-exported).

/**
 * Lowercases default combinators for case-sensitive formats. Custom combinators are unchanged.
 *
 * @internal
 */
export const normalizeCombinator = (combinator: string): string =>
  /^(?:and|or)$/i.test(combinator) ? lc(combinator) : combinator;

/**
 * Tracks match mode rules omitted by the rule processor (unsupported or invalid) and groups with
 * nothing else in them. A fallback expression for such a group would match everything, e.g.
 * `a OR (1 = 1)`, so it should be omitted too. Originally empty groups keep the fallback.
 *
 * @internal
 */
export const trackOmissions = (root: RuleGroupTypeAny, subqueryDepth?: number) => {
  const omitted = new Set<unknown>();
  return {
    /** Records a rule processor's result */
    rule: (rule: RuleType, result: unknown): void => {
      if (!result && rule.match?.mode) omitted.add(rule);
    },
    /**
     * Whether a group w/o processed rules should be omitted. The outermost group isn't, unless it's
     * a subquery.
     */
    group: (rg: RuleGroupTypeAny, rules: readonly unknown[] = rg.rules): boolean => {
      if ((rg === root && !subqueryDepth) || !rules.some(r => omitted.has(r))) return false;
      omitted.add(rg);
      return true;
    },
  };
};

/**
 * Returns a function that finds the configuration of a field within a subquery: the parent field's
 * `subproperties`, then the full name (`parent.child`), then the bare name. Rules w/ an empty field
 * (primitive array elements) use the parent field's configuration.
 *
 * @internal
 */
export const createSubfieldGetter = (
  parentFieldData: FullField | undefined,
  fields: FullOptionList<FullField>
): SubfieldGetter => {
  const subfields = new Map<string, FullField>();
  const subproperties = toFullOptionList<FullField>(parentFieldData?.subproperties ?? []);
  for (const f of toFlatOptionArray(subproperties)) {
    for (const id of [f.value, f.name]) {
      if (!subfields.has(id)) subfields.set(id, f);
    }
  }
  return (name, fullName) =>
    subfields.get(name) ??
    (name ? (getOption(fields, fullName) ?? getOption(fields, name)) : parentFieldData);
};

/** @internal */
export type SubfieldGetter = (name: string, fullName: string) => FullField | undefined;

interface SubqueryRuleInfo {
  /** Rule w/ its original field name */
  unscoped: RuleType;
  /** Original field name prefixed w/ those of the outer match mode rules */
  fullName: string;
  fieldData?: FullField;
  /** Top-level `fields` */
  fields: FullOptionList<FullField>;
}

// Keyed by both the scoped and unscoped rules
const subqueryRules = new WeakMap<RuleType, SubqueryRuleInfo>();

// Rule processor option w/ details about the rule, since custom processors might copy the rule
const subqueryRuleInfo = Symbol('subqueryRuleInfo');
type ScopedOptions = ValueProcessorOptions & { [subqueryRuleInfo]?: SubqueryRuleInfo };

/** Returns details about a rule prepared by {@link scopeSubquery}, else `undefined`. */
export const getSubqueryRuleInfo = (rule: RuleType): SubqueryRuleInfo | undefined =>
  subqueryRules.get(rule);

/**
 * Finds the configuration of a rule's field, including rules in subqueries.
 *
 * @internal
 */
export const getFieldData = (
  rule: RuleType,
  fields: FullOptionList<FullField>
): FullField | undefined => {
  const info = subqueryRules.get(rule);
  return info ? info.fieldData : getOption(fields, rule.field);
};

/**
 * Prepares the subquery of a match mode rule. Returns arguments for a rule group processor.
 *
 * `scopeRule` points a rule's field at the current array element, e.g. `x` to `elem_alias.x`.
 * Placeholder rules aren't scoped since they must remain recognizable, and validation applies to
 * the unscoped rule. `defaults` fill in options missing from direct calls (`formatQuery` supplies
 * all of them).
 *
 * @internal
 */
export const scopeSubquery = (
  rule: RuleType,
  opts: ValueProcessorOptions,
  defaults: Partial<FormatQueryFinalOptions>,
  scopeRule: (r: RuleType) => RuleType = r => r
): [RuleGroupType, FormatQueryFinalOptions] => {
  const allDefaults = {
    fallbackExpression: '(1 = 1)',
    fields: [],
    getParseNumberBoolean: () => opts.parseNumbers,
    placeholderFieldName: defaultPlaceholderFieldName,
    placeholderOperatorName: defaultPlaceholderOperatorName,
    validationMap: {},
    validateRule: r => [
      isRegexRuleInvalid(r) ? false : options.validationMap[`${r.id}`],
      getFieldData(r, options.fields)?.validator,
    ],
    ...defaults,
  } as Partial<FormatQueryFinalOptions>;
  const options = {
    ...allDefaults,
    ...(opts as Partial<FormatQueryFinalOptions>),
    subqueryDepth: (opts.subqueryDepth ?? 0) + 1,
  } as FormatQueryFinalOptions;
  // Explicitly `undefined` options don't override defaults
  for (const [k, v] of Object.entries(allDefaults)) {
    (options as unknown as Record<string, unknown>)[k] ??= v;
  }
  const { placeholderFieldName, placeholderOperatorName, placeholderValueName } = options;

  const parent = (opts as ScopedOptions)[subqueryRuleInfo] ?? subqueryRules.get(rule);
  const parentName = parent?.fullName ?? rule.field;
  const fields = parent?.fields ?? options.fields;
  // The parent field's validator doesn't apply to its elements
  const parentFieldData = opts.fieldData && { ...opts.fieldData, validator: undefined };
  const getSubfieldData = createSubfieldGetter(parentFieldData, fields);

  const isPlaceholder = (r: RuleType) =>
    r.field === placeholderFieldName ||
    r.operator === placeholderOperatorName ||
    (placeholderValueName !== undefined && r.value === placeholderValueName);

  const query = transformQuery(rule.value as RuleGroupType, {
    omitPath: true,
    ruleProcessor: r => {
      const scoped = isPlaceholder(r) ? r : scopeRule(r);
      const fullName = r.field ? `${parentName}.${r.field}` : parentName;
      const fieldData = getSubfieldData(r.field, fullName);
      const info: SubqueryRuleInfo = { unscoped: r, fullName, fieldData, fields };
      subqueryRules.set(r, info);
      subqueryRules.set(scoped, info);
      return scoped;
    },
  });

  const validateRule: FormatQueryValidateRule = r => {
    const unscoped = subqueryRules.get(r)?.unscoped ?? r;
    const [result, validator] = options.validateRule(unscoped);
    return [result, validator && (() => validator(unscoped))];
  };

  const ruleProcessor: RuleProcessor = (r, o, meta) =>
    options.ruleProcessor(
      r,
      {
        ...o,
        ruleProcessor: options.ruleProcessor,
        [subqueryRuleInfo]: subqueryRules.get(r),
      } as ScopedOptions,
      meta
    );

  return [query, { ...options, fields, ruleProcessor, validateRule }];
};

/**
 * Operand of a string operator like "contains" for targets that require a string. Arrays are
 * comma-joined, like in the SQL formats. `null`, `undefined`, and objects (e.g. Prisma field
 * references), incl. arrays containing them, are returned as is.
 *
 * @internal
 */
export const toStringOperand = (value: unknown): unknown =>
  (Array.isArray(value) ? value : [value]).every(v =>
    /^(?:string|number|boolean|bigint)$/.test(typeof v)
  )
    ? `${value}`
    : value;

// Integers, mixed numbers/fractions, and decimals w/ all-zero fractional digits (no separators)
const exactIntegerRegex = /^([+-]?)\s*(?:(\d+)\s+)?(\d+)(?:\.0+|\s*\/\s*(\d+))?$/;

/**
 * Parses a numeric value (see {@link shouldRenderAsNumber}), using `bigint` for integers (incl.
 * integer-valued fractions) that would lose precision. Overflowing strings are `±Infinity`.
 * Non-integers and E notation are always a `number`.
 *
 * @internal
 */
export const parseExactNumber = (v: unknown): number | bigint => {
  const n: number | bigint = parseNumber(v, { parseNumbers: 'strict' });
  if (typeof v !== 'string' || !Number.isFinite(n)) return n;
  const match = exactIntegerRegex.exec(v.trim().replaceAll(/[,_]/g, ''));
  if (!match) return n;
  const [, sign, whole = '0', numerator, denominator = '1'] = match;
  const d = BigInt(denominator);
  const total = BigInt(whole) * d + BigInt(numerator);
  if (total % d) return n;
  const int = sign === '-' ? -total / d : total / d;
  return Number.isSafeInteger(Number(int)) ? Number(int) : int;
};

// Valid number literal in every format
const plainNumberRegex = /^(-?)(0|[1-9]\d*)(?:\.(\d+))?(?:e([+-]?\d+))?$/i;

/**
 * Renders a numeric value (see {@link shouldRenderAsNumber}) as a number literal. Strings are
 * normalized as text where possible to avoid losing precision. Others (fractions) are parsed
 * with {@link parseExactNumber}.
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
  return plainNumberRegex.test(s) ? s : `${parseExactNumber(v)}`;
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

// Splits a number literal into the parts of `sign * 0.digits * 10 ** magnitude`
const parseLiteral = (s: string) => {
  const match = plainNumberRegex.exec(s);
  if (!match) return null;
  const [, minus, int, frac = '', exp = '0'] = match;
  const allDigits = int + frac;
  const digits = allDigits.replace(/^0+/, '');
  return digits
    ? {
        sign: minus ? -1 : 1,
        digits,
        magnitude: BigInt(int.length - (allDigits.length - digits.length)) + BigInt(exp),
      }
    : { sign: 0, digits, magnitude: BigInt(0) };
};

/**
 * Whether `a` is less than `b` when both are rendered as number literals. Compares text since large
 * `number`s don't print their exact value (`2 ** 60` prints as `1152921504606847000`, not `...6976`).
 * E notation is compared exactly, without expanding it.
 *
 * @internal
 */
export const isRenderedLess = (a: unknown, b: unknown): boolean => {
  const [aText, bText] = [renderNumber(a), renderNumber(b)];
  const [aLit, bLit] = [parseLiteral(aText), parseLiteral(bText)];
  // `NaN`/`±Infinity`: any finite literal can be treated as 0
  if (!aLit || !bLit) return (aLit ? 0 : Number(aText)) < (bLit ? 0 : Number(bText));
  if (aLit.sign !== bLit.sign) return aLit.sign < bLit.sign;
  const [small, large] = aLit.sign < 0 ? [bLit, aLit] : [aLit, bLit];
  if (small.magnitude !== large.magnitude) return small.magnitude < large.magnitude;
  const length = Math.max(small.digits.length, large.digits.length);
  return small.digits.padEnd(length, '0') < large.digits.padEnd(length, '0');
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
  const isNum = (v: unknown) =>
    typeof v === 'number' || typeof v === 'bigint' || shouldRenderAsNumber(v, parseNumbers);
  return isNum(first) && isNum(second) && isRenderedLess(second, first)
    ? [second, first]
    : [first, second];
};

/** Escapes LF/CR as `\n`/`\r`, for languages that don't allow them in string literals. */
export const escapeNewlines = (s: string): string =>
  s.replaceAll('\n', String.raw`\n`).replaceAll('\r', String.raw`\r`);
