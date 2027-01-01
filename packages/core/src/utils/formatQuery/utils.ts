import type {
  ConstituentWordOrder,
  DefaultCombinatorName,
  FormatQueryOptions,
  FullField,
  FullOptionList,
  GroupVariantCondition,
  MatchMode,
  NLTranslationKey,
  NLTranslations,
  OptionList,
  RuleGroupTypeAny,
  RuleType,
  ValueProcessorByRule,
  ValueProcessorLegacy,
  ValueProcessorOptions,
} from '../../types';
import type { SetRequired } from '../../types/typeUtils';
import { joinWith, splitBy, toArray } from '../arrayUtils';
import { getParseNumberMethod } from '../getParseNumberMethod';
import { isRuleGroup } from '../isRuleGroup';
import { isPojo, lc, numericRegex } from '../misc';
import { getOption } from '../optGroupUtils';
import type { ParseNumberOptions } from '../parseNumber';
import { parseNumber } from '../parseNumber';
import { createSubfieldGetter, type SubfieldGetter } from './internalUtils';

/**
 * Maps a {@link DefaultOperatorName} to a SQL operator.
 *
 * @group Export
 */
export const mapSQLOperator = (rqbOperator: string): string => {
  switch (lc(rqbOperator)) {
    case 'null':
      return 'is null';
    case 'notnull':
      return 'is not null';
    case 'notin':
      return 'not in';
    case 'notbetween':
      return 'not between';
    case 'contains':
    case 'beginswith':
    case 'endswith':
      return 'like';
    case 'doesnotcontain':
    case 'doesnotbeginwith':
    case 'doesnotendwith':
      return 'not like';
    default:
      return rqbOperator;
  }
};

/**
 * Returns a preset-aware SQL string-concatenation function. Emits `CONCAT(a, b, ...)` when
 * `concatOperator` is `"CONCAT"` (case-insensitive), otherwise joins with the infix operator
 * (e.g. `a || b`, `a + b`).
 *
 * @group Export
 */
export const getSQLConcat =
  (concatOperator = '||') =>
  (...values: string[]): string =>
    concatOperator.toUpperCase() === 'CONCAT'
      ? `CONCAT(${values.join(', ')})`
      : values.join(` ${concatOperator} `);

/**
 * Returns the `[prefix, suffix]` `LIKE` wildcards for a string-match operator (e.g. `contains`
 * → `['%', '%']`, `beginsWith` → `['', '%']`, `endsWith` → `['%', '']`). Unknown operators
 * yield `['', '']`.
 *
 * @group Export
 */
export const getLikeWildcards = (operatorLC: string): [string, string] => {
  switch (operatorLC) {
    case 'contains':
    case 'doesnotcontain':
      return ['%', '%'];
    case 'beginswith':
    case 'doesnotbeginwith':
      return ['', '%'];
    case 'endswith':
    case 'doesnotendwith':
      return ['%', ''];
    default:
      return ['', ''];
  }
};

/**
 * Wraps an already-serialized SQL fragment (a quoted field name or an expression) with the
 * `LIKE` wildcards for the given (lowercase) string-match operator, concatenating the literal
 * `%` markers via the preset-aware {@link getSQLConcat}. Returns the fragment untouched for
 * operators without wildcards.
 *
 * @group Export
 */
export const wrapLikeFragment = (
  fragment: string,
  operatorLC: string,
  {
    concatOperator = '||',
    quoteValuesWith,
    wrapValueWith = ['', ''],
  }: {
    concatOperator?: string;
    quoteValuesWith?: string;
    wrapValueWith?: [string, string];
  } = {}
): string => {
  const [pre, post] = getLikeWildcards(operatorLC);
  const quoteChar = quoteValuesWith || `'`;
  const quote = (p: string) => `${wrapValueWith[0]}${quoteChar}${p}${quoteChar}${wrapValueWith[1]}`;
  const parts = [pre && quote(pre), fragment, post && quote(post)].filter(Boolean);
  return parts.length > 1 ? getSQLConcat(concatOperator)(...parts) : fragment;
};

/**
 * Maps a (lowercase) {@link DefaultOperatorName} to a MongoDB operator.
 *
 * @group Export
 */
export const mongoOperators = {
  '=': '$eq',
  '!=': '$ne',
  '<': '$lt',
  '<=': '$lte',
  '>': '$gt',
  '>=': '$gte',
  in: '$in',
  notin: '$nin',
  notIn: '$nin', // only here for backwards compatibility
};

/**
 * Maps a (lowercase) {@link DefaultOperatorName} to a Prisma ORM operator.
 *
 * @group Export
 */
export const prismaOperators = {
  '=': 'equals',
  '!=': 'not',
  '<': 'lt',
  '<=': 'lte',
  '>': 'gt',
  '>=': 'gte',
  in: 'in',
  notin: 'notIn',
};

/**
 * Maps a {@link DefaultCombinatorName} to a CEL combinator.
 *
 * @group Export
 */
export const celCombinatorMap: {
  and: '&&';
  or: '||';
} = {
  and: '&&',
  or: '||',
} satisfies Record<DefaultCombinatorName, '&&' | '||'>;

/**
 * Register these operators with `jsonLogic` before applying the result
 * of `formatQuery(query, 'jsonlogic')`.
 *
 * @example
 * ```
 * for (const [op, func] of Object.entries(jsonLogicAdditionalOperators)) {
 *   jsonLogic.add_operation(op, func);
 * }
 * jsonLogic.apply({ "startsWith": [{ "var": "firstName" }, "Stev"] }, data);
 * ```
 *
 * @group Export
 */
export const jsonLogicAdditionalOperators: Record<
  'startsWith' | 'endsWith',
  (a: string, b: string) => boolean
> = {
  startsWith: (a: string, b: string) => typeof a === 'string' && a.startsWith(b),
  endsWith: (a: string, b: string) => typeof a === 'string' && a.endsWith(b),
};

/**
 * Returns a new query object with all `string`-type `value` properties converted
 * to `number` where appropriate.
 *
 * Used by {@link formatQuery} for the `json*` formats when `parseNumbers` is `true`.
 *
 * @group Export
 */
export const numerifyValues = (
  rg: RuleGroupTypeAny,
  options: SetRequired<FormatQueryOptions, 'fields'>
): RuleGroupTypeAny =>
  numerifyGroup(rg, options, name => getOption(options.fields as OptionList<FullField>, name));

const numerifyGroup = (
  rg: RuleGroupTypeAny,
  options: SetRequired<FormatQueryOptions, 'fields'>,
  getFieldData: SubfieldGetter,
  parentName?: string
): RuleGroupTypeAny => ({
  ...rg,
  // @ts-expect-error TS doesn't keep track of odd/even indexes here
  rules: rg.rules.map(r => {
    if (typeof r === 'string') {
      return r;
    }

    if (isRuleGroup(r)) {
      return numerifyGroup(r, options, getFieldData, parentName);
    }

    // Same field resolution as `scopeSubquery`
    const fullName =
      parentName === undefined ? r.field : r.field ? `${parentName}.${r.field}` : parentName;
    const fieldData = getFieldData(r.field, fullName);

    if (processMatchMode(r)) {
      const getSubfieldData = createSubfieldGetter(
        fieldData,
        options.fields as FullOptionList<FullField>
      );
      return { ...r, value: numerifyGroup(r.value, options, getSubfieldData, fullName) };
    }

    const parseNumbers = getParseNumberMethod({
      parseNumbers: options.parseNumbers,
      inputType: fieldData?.inputType,
    });

    if (Array.isArray(r.value)) {
      return {
        ...r,
        value: r.value.map(v =>
          parseNumberForFormat(v, { parseNumbers, bigIntOnOverflow: options.bigIntOnOverflow })
        ),
      };
    }

    const valAsArray = toArray(r.value, { retainEmptyStrings: true }).map(v =>
      parseNumberForFormat(v, { parseNumbers, bigIntOnOverflow: options.bigIntOnOverflow })
    );
    if (valAsArray.every(v => typeof v === 'number' || typeof v === 'bigint')) {
      // v8 ignore else
      if (valAsArray.length > 1) {
        return { ...r, value: valAsArray };
      } else if (valAsArray.length === 1) {
        return { ...r, value: valAsArray[0] };
      }
    }

    return r;
  }),
});

/**
 * Determines whether a value is _anything_ except an empty `string` or `NaN`.
 *
 * @group Export
 */
export const isValidValue = (value: unknown): boolean =>
  (typeof value === 'string' && value.length > 0) ||
  (typeof value === 'number' && !Number.isNaN(value)) ||
  (typeof value !== 'string' && typeof value !== 'number');

/**
 * Determines whether {@link formatQuery} should render the given value as a number.
 * As long as `parseNumbers` is `true`, `number` and `bigint` values will return `true` and
 * `string` values will return `true` if they test positive against {@link numericRegex} and
 * can be parsed (e.g. not `"0/0"`).
 *
 * @group Export
 */
export const shouldRenderAsNumber = (value: unknown, parseNumbers?: boolean): boolean =>
  !!parseNumbers &&
  (typeof value === 'number' ||
    typeof value === 'bigint' ||
    (typeof value === 'string' &&
      numericRegex.test(value) &&
      typeof parseNumber(value, { parseNumbers: 'strict' }) === 'number'));

// `parseFloat`'s grammar, minus `Infinity`
const nativeNumberRegex = /^\s*[+-]?\d+(?:\.\d*)?(?:e[+-]?\d+)?/i;
const eNotationRegex = /^\s*(?:[+-]\s*)?[\p{Nd},_.]+e[+-]?\p{Nd}/iu;

/**
 * {@link parseNumber} as {@link formatQuery} applies it: with `bigIntOnOverflow`, integers outside
 * the safe range of `number` become `bigint`s, for all `parseNumbers` methods. E notation and
 * strings that overflow to `±Infinity` are `number`s, as they are without the option.
 *
 * @group Export
 */
export const parseNumberForFormat = (
  val: unknown,
  { parseNumbers, bigIntOnOverflow }: ParseNumberOptions = {}
  // oxlint-disable-next-line typescript/no-explicit-any
): any => {
  const n = parseNumber(val, { parseNumbers });
  if (
    !bigIntOnOverflow ||
    typeof val !== 'string' ||
    !Number.isFinite(n) ||
    Number.isSafeInteger(n)
  ) {
    return n;
  }
  const native = parseNumbers === 'native';
  // Strict reparse rejects trailing `.`
  const source = native ? (nativeNumberRegex.exec(val)?.[0].replace(/\.$/, '') ?? '') : val;
  // NFKC: superscript/subscript digits
  if (eNotationRegex.test(source.normalize('NFKC'))) return n;
  const exact = parseNumber(source, {
    parseNumbers: native ? true : parseNumbers,
    bigIntOnOverflow,
  });
  return typeof exact === 'bigint' ? exact : n;
};

/**
 * Used by {@link formatQuery} to determine whether the given value processor is a
 * "legacy" value processor by counting the number of arguments. Legacy value
 * processors take 3 arguments (not counting any arguments with default values), while
 * rule-based value processors take no more than 2 arguments.
 *
 * @group Export
 */
export const isValueProcessorLegacy = (
  valueProcessor: ValueProcessorLegacy | ValueProcessorByRule
): valueProcessor is ValueProcessorLegacy => valueProcessor.length >= 3;

/**
 * Converts the `quoteFieldNamesWith` option into an array of two strings.
 * If the option is a string, the array elements are both that string.
 *
 * @default
 * ['', '']
 *
 * @group Export
 */
export const getQuoteFieldNamesWithArray = (
  // v8 ignore next
  quoteFieldNamesWith: null | string | [string, string] = ['', '']
): [string, string] =>
  Array.isArray(quoteFieldNamesWith)
    ? quoteFieldNamesWith
    : typeof quoteFieldNamesWith === 'string'
      ? [quoteFieldNamesWith, quoteFieldNamesWith]
      : (quoteFieldNamesWith ?? ['', '']);

/**
 * Given a field name and relevant {@link ValueProcessorOptions}, returns the field name
 * wrapped in the configured quote character(s).
 *
 * Unless `escape` is `false`, occurrences of the closing quote character within each
 * identifier part are doubled (standard SQL/MSSQL/MySQL identifier escaping, e.g.
 * `a"b` → `"a""b"`). Unquoted identifiers (no closing quote configured) can't be escaped
 * and are emitted verbatim.
 *
 * @group Export
 */
export const getQuotedFieldName = (
  fieldName: string,
  { quoteFieldNamesWith, fieldIdentifierSeparator }: ValueProcessorOptions,
  escape = true
): string => {
  const [qPre, qPost] = getQuoteFieldNamesWithArray(quoteFieldNamesWith);
  const quote = (part: string) =>
    `${qPre}${escape && qPost ? `${part}`.replaceAll(qPost, `${qPost}${qPost}`) : part}${qPost}`;
  return typeof fieldIdentifierSeparator === 'string' && fieldIdentifierSeparator.length > 0
    ? joinWith(splitBy(fieldName, fieldIdentifierSeparator).map(quote), fieldIdentifierSeparator)
    : quote(fieldName);
};

const defaultWordOrder = ['S', 'V', 'O'];

const plainIdentifierRegex = /^[A-Za-z_]\w*$/;

/**
 * Escapes backslashes and single quotes for embedding in a single-quoted string literal
 * (Gremlin/Groovy, Painless, JS). Used for field names (property keys, `doc['…']`).
 *
 * @group Export
 */
export const escapeSingleQuotedString = <S extends string | null | undefined>(s: S): S =>
  (typeof s === 'string' ? s.replaceAll(/(['\\])/g, '\\$1') : s) as S;

/**
 * Renders a (possibly `.`-delimited) field name as a Cypher/GQL property path. Segments that
 * aren't plain identifiers are backtick-quoted, with embedded backticks doubled
 * (e.g. `n.first name` → ``n.`first name` ``). Plain identifiers are emitted as-is.
 *
 * @group Export
 */
export const quoteCypherIdentifier = (fieldName: string): string =>
  `${fieldName}`
    .split('.')
    // Neo4j decodes `\u0060` as a backtick, so normalize before doubling
    .map(p =>
      plainIdentifierRegex.test(p)
        ? p
        : `\`${p.replaceAll(/\\u0060/gi, '`').replaceAll('`', '``')}\``
    )
    .join('.');

/**
 * Renders a (possibly `.`-delimited) field name as a JS property accessor on `obj` (default
 * `"this"`) for MongoDB `$where` expressions. Segments that aren't plain identifiers use
 * bracket notation with a JSON-escaped string (e.g. `a.b c` → `this.a["b c"]`).
 *
 * @group Export
 */
export const getJSPropertyAccessor = (fieldName: string, obj = 'this'): string =>
  `${obj}${`${fieldName}`
    .split('.')
    .map(p => (plainIdentifierRegex.test(p) ? `.${p}` : `[${JSON.stringify(p)}]`))
    .join('')}`;

/**
 * Given a [Constituent word order](https://en.wikipedia.org/wiki/Word_order#Constituent_word_orders)
 * like "svo" or "sov", returns a permutation of `["S", "V", "O"]` based on the first occurrence of
 * each letter in the input string (case insensitive). This widens the valid input from abbreviations
 * like "svo" to more expressive strings like "subject-verb-object" or "sub ver obj". Any missing
 * letters are appended in the default order "SVO" (e.g., "object" would yield `["O", "S", "V"]`).
 *
 * @group Export
 */
export const normalizeConstituentWordOrder = (input: string): ConstituentWordOrder => {
  const result: string[] = [];
  const letterSet = new Set(defaultWordOrder);

  for (const char of input.toUpperCase()) {
    if (letterSet.has(char)) {
      result.push(char);
      letterSet.delete(char);
      if (letterSet.size === 0) break;
    }
  }

  // Add any missing letters in default order
  for (const letter of defaultWordOrder) {
    if (letterSet.has(letter)) {
      result.push(letter);
    }
  }

  return result as ConstituentWordOrder;
};

/**
 * Prefixes a named-parameter value with the given `paramPrefix` unless the value already
 * begins with it. Used by {@link formatQuery} to render rules whose `valueSource` is
 * `"parameter"` (e.g. `"p1"` with prefix `":"` → `":p1"`; `":p1"` → `":p1"`).
 *
 * @group Export
 */
export const withParamPrefix = (value: unknown, paramPrefix = ':'): string => {
  const v = `${value ?? ''}`;
  return paramPrefix && v.startsWith(paramPrefix) ? v : `${paramPrefix}${v}`;
};

/**
 * Strips a leading `paramPrefix` from a named-parameter value if present. Inverse of
 * {@link withParamPrefix}; used to normalize parameter names for validation/lookup.
 *
 * @group Export
 */
export const stripParamPrefix = (value: unknown, paramPrefix = ':'): string => {
  const v = `${value ?? ''}`;
  return paramPrefix && v.startsWith(paramPrefix) ? v.slice(paramPrefix.length) : v;
};

/**
 * Default translations used by {@link formatQuery} for "natural_language" format.
 *
 * @group Export
 */
// The ones commented below are unnecessary for the default implementation,
// but they can be overridden for customized implementations.
export const defaultNLTranslations: NLTranslations = {
  // and: 'and',
  // or: 'or',
  // true: 'true',
  // false: 'false',
  groupPrefix: '',
  // groupPrefix_not: '',
  groupPrefix_not_xor: 'either zero or more than one of',
  groupPrefix_xor: 'exactly one of',
  groupSuffix: 'is true',
  groupSuffix_not: 'is not true',
  // groupSuffix_not_xor: 'is true',
  // groupSuffix_xor: 'is true',
};

/**
 * Note: This function assumes `conditions.length > 0`
 */
const translationMatchFilter = (
  key: NLTranslationKey,
  keyToTest: string,
  conditions: GroupVariantCondition[]
) =>
  // The translation matches the base key
  keyToTest.startsWith(key) &&
  // The translation specifies all conditions
  conditions.every(
    c =>
      // This translation specifies _this_ condition
      keyToTest.includes(`_${c}`) &&
      // This translation specifies the same _total number_ of conditions
      keyToTest.match(/_/g)?.length === conditions.length
  );

/**
 * Used by {@link formatQuery} to get a translation based on certain conditions
 * for the "natural_language" format.
 *
 * @group Export
 */
export const getNLTranslataion = (
  key: NLTranslationKey,
  translations: NLTranslations,
  conditions: GroupVariantCondition[] = []
): string =>
  conditions.length === 0
    ? (translations[key] ??
      defaultNLTranslations[key] ??
      /* v8 ignore start -- @preserve */ '') /* v8 ignore stop -- @preserve */
    : (Object.entries(translations).find(([keyToTest]) =>
        translationMatchFilter(key, keyToTest, conditions)
      )?.[1] ??
      Object.entries(defaultNLTranslations).find(([keyToTest]) =>
        translationMatchFilter(key, keyToTest, conditions)
      )?.[1] ??
      defaultNLTranslations[key] ??
      /* v8 ignore next -- @preserve */ '');

type ProcessedMatchMode =
  | { mode: 'all'; threshold?: number | null | undefined }
  | { mode: 'none'; threshold?: number | null | undefined }
  | { mode: 'some'; threshold?: number | null | undefined }
  | { mode: 'atleast'; threshold: number }
  | { mode: 'atmost'; threshold: number }
  | { mode: 'exactly'; threshold: number };

/**
 * Transforms
 * - `match: { mode: "atLeast", threshold: 1 }` to `match: { mode: "some" }`
 * - `match: { mode: "atMost", threshold: 0 }` to `match: { mode: "none" }`.
 *
 * Returns:
 * - Processed `{ mode, threshold }` object for valid subqueries
 * - `null` if match mode is not applicable for the rule
 * - `false` if match mode is valid, but either
 *   1. `threshold` is required and invalid, or
 *   2. `value` is not a valid rule group.
 */
export const processMatchMode = (rule: RuleType): null | false | ProcessedMatchMode => {
  const { mode, threshold } = rule.match ?? {};

  if (!mode) return null;

  if (!isRuleGroup(rule.value)) return false;

  const matchModeLC = lc(mode) as Lowercase<MatchMode>;

  const matchModeCoerced =
    matchModeLC === 'atleast' && threshold === 1
      ? 'some'
      : matchModeLC === 'atmost' && threshold === 0
        ? 'none'
        : matchModeLC;

  if (
    (matchModeCoerced === 'atleast' ||
      matchModeCoerced === 'atmost' ||
      matchModeCoerced === 'exactly') &&
    (typeof threshold !== 'number' || threshold < 0)
  ) {
    return false;
  }

  return { mode: matchModeCoerced, threshold: threshold! };
};

/**
 * Base alias assigned to the element binding of a subquery generated for a rule's
 * {@link MatchMode `match` mode} (e.g. `unnest(field) as elem_alias`).
 */
export const subqueryElementAliasBase = 'elem_alias';

/**
 * Returns the element alias for a subquery at the given nesting depth. Depth 0 (the common,
 * non-nested case) uses {@link subqueryElementAliasBase} unchanged; deeper levels are suffixed
 * with the depth, so a subquery nested within a subquery cannot shadow its parent's binding.
 *
 * Deterministic by depth rather than randomized, so output remains stable and snapshot-friendly.
 *
 * @group Export
 */
export const getSubqueryElementAlias = (subqueryDepth = 0): string =>
  subqueryDepth > 0 ? `${subqueryElementAliasBase}_${subqueryDepth}` : subqueryElementAliasBase;

const serializeWithBigInts = (value: unknown, visit?: (v: unknown) => void): string => {
  // Write bigints as "#123". Strings that already look like that get an extra "#". Single pass
  // since getters and `toJSON` can return something different each time.
  const json = JSON.stringify(value, (_key, v: unknown) => {
    visit?.(v);
    return typeof v === 'bigint' ||
      // Includes boxed strings
      (Object.prototype.toString.call(v) === '[object String]' && /^#+-?\d+$/.test(v as string))
      ? `#${v}`
      : v;
  });
  // Quotes within strings follow a backslash, and keys precede a colon, so neither match. `json`
  // can be `undefined` despite its type.
  return json?.replaceAll(
    /(^|[,:[])"#(#*-?\d+)"(?!:)/g,
    (_match, before: string, text: string) => before + (text.startsWith('#') ? `"${text}"` : text)
  );
};

/**
 * Equivalent to `JSON.stringify(value)`, except `bigint` values are written as JSON numbers with all
 * of their digits instead of throwing an error.
 *
 * @group Export
 */
export const stringifyWithBigInts = (value: unknown): string => serializeWithBigInts(value);

/**
 * {@link stringifyWithBigInts}, but returns `''` if the output would contain `NaN` or `±Infinity`,
 * which `JSON.stringify` writes as `null`. Checks values after `toJSON`.
 *
 * @group Export
 */
export const stringifyFinite = (value: unknown): string => {
  let finite = true;
  const json = serializeWithBigInts(value, v => {
    // Incl. boxed numbers
    if (Object.prototype.toString.call(v) === '[object Number]' && !Number.isFinite(Number(v))) {
      finite = false;
    }
  });
  return finite ? json : '';
};

/**
 * "Replacer" method for JSON.stringify's second argument. Converts `bigint` values to
 * objects with a `$bigint` property having a value of a string representation of
 * the actual `bigint`-type value.
 *
 * Inverse of {@link bigIntJsonParseReviver}.
 *
 * @see https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/BigInt#use_within_json
 */
export const bigIntJsonStringifyReplacer = (_key: string, value: unknown): unknown =>
  typeof value === 'bigint' ? { $bigint: value.toString() } : value;

/**
 * "Reviver" method for JSON.parse's second argument. Converts objects having a single
 * `$bigint: string` property to an actual `bigint` value.
 *
 * Inverse of {@link bigIntJsonStringifyReplacer}.
 *
 * @see https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/BigInt#use_within_json
 */
export const bigIntJsonParseReviver = (_key: string, value: unknown): unknown =>
  isPojo(value) && Object.keys(value).length === 1 && typeof value.$bigint === 'string'
    ? BigInt(value.$bigint)
    : value;

/**
 * Determines whether an operator is a regular expression operator (`matches`/`doesNotMatch`,
 * case-insensitive).
 *
 * @group Export
 */
export const isRegexOperator = (operator: string): boolean => {
  const op = lc(operator);
  return op === 'matches' || op === 'doesnotmatch';
};

/**
 * Filters regular expression flags to the given whitelist, removing duplicates. `g` and `y`
 * are never kept (stateful/irrelevant for match tests).
 *
 * @group Export
 */
export const sanitizeRegexFlags = (flags: unknown, whitelist = 'imsu'): string =>
  typeof flags === 'string'
    ? [...new Set(flags)].filter(f => f !== 'g' && f !== 'y' && whitelist.includes(f)).join('')
    : '';

/**
 * Returns the pattern string of a `RegExp` (its `source`) or the string itself.
 *
 * @group Export
 */
export const toRegExpSource = (pattern: RegExp | string): string =>
  typeof pattern === 'string' ? pattern : pattern.source;

/**
 * Determines whether `pattern` is a valid (JS) regular expression with the given flags.
 *
 * @group Export
 */
export const isValidRegex = (pattern: unknown, flags?: string): boolean => {
  if (typeof pattern !== 'string') return false;
  try {
    return RegExp(pattern, sanitizeRegexFlags(flags, 'dimsuv')) instanceof RegExp;
  } catch {
    return false;
  }
};

/**
 * Prefixes a pattern with inline flags (e.g. `(?i)`) for targets without a flags argument.
 * When `full` is `true` (target requires a full-string match), the pattern is wrapped in
 * `[\s\S]*(?:…)[\s\S]*` to preserve the unanchored "find" semantics of `matches` (spans
 * line terminators w/o altering the pattern's own `s` flag).
 *
 * @group Export
 */
export const toInlineFlagsRegex = (
  pattern: string,
  flags: unknown,
  { whitelist = 'ims', full = false }: { whitelist?: string; full?: boolean } = {}
): string => {
  const f = sanitizeRegexFlags(flags, whitelist);
  return `${f ? `(?${f})` : ''}${full ? `[\\s\\S]*(?:${pattern})[\\s\\S]*` : pattern}`;
};

/**
 * Converts a `matches`/`doesNotMatch` rule to `contains`/`doesNotContain` with the pattern
 * as a literal value. Used by formats with no regular expression support. Other rules are
 * returned as-is.
 *
 * @group Export
 */
export const regexFallbackRule = <R extends RuleType>(rule: R): R => {
  if (!isRegexOperator(rule.operator)) return rule;
  const { regexFlags: _rf, ...r } = rule;
  return {
    ...r,
    operator: lc(rule.operator) === 'matches' ? 'contains' : 'doesNotContain',
  } as R;
};

/**
 * Determines whether a rule is a `matches`/`doesNotMatch` rule with an invalid pattern.
 * Rules with a `valueSource` other than `"value"` or a `match` mode are never considered invalid.
 *
 * @group Export
 */
export const isRegexRuleInvalid = (rule: RuleType): boolean =>
  // `operator` is ignored w/ match modes
  processMatchMode(rule) === null &&
  isRegexOperator(rule.operator) &&
  (rule.valueSource ?? 'value') === 'value' &&
  !isValidRegex(rule.value, rule.regexFlags);
