import type {
  DefaultOperatorName,
  DefaultRuleGroupType,
  DefaultRuleGroupTypeAny,
  DefaultRuleType,
  FullField,
  ValueSource,
  ValueSourceFlexibleOptions,
  ValueSources,
} from '../types';
import type { ParserCommonOptions } from '../types/import';
import { filterFieldsByComparator } from './filterFieldsByComparator';
import { getValueSourcesUtil } from './getValueSourcesUtil';
import { trimTrailingZeros } from './isFractional';
import { isRuleGroup } from './isRuleGroup';
import {
  isFlexibleOptionArray,
  toFlatOptionArray,
  toFullOption,
  toFullOptionList,
} from './optGroupUtils';
import { parseNumber } from './parseNumber';

/** Flattens/normalizes parser `fields` (array, option groups, or map) to `FullField`s. */
export const getFieldsArray = (fields?: ParserCommonOptions['fields']): FullField[] => {
  const fieldsArray: unknown[] = fields
    ? Array.isArray(fields)
      ? fields
      : Object.entries(fields)
          .map(([name, fld]) => Object.assign({}, fld, { name, value: name }))
          // oxlint-disable-next-line no-array-sort
          .sort((a, b) => a.label.localeCompare(b.label))
    : [];
  // Fill in `name`/`value` when only one is present
  return toFlatOptionArray(toFullOptionList<FullField>(fieldsArray));
};

export function fieldIsValidUtil(params: {
  fieldsFlat: FullField[];
  getValueSources?: (field: string, operator: string) => ValueSources | ValueSourceFlexibleOptions;
  fieldName: string;
  operator: DefaultOperatorName;
  subordinateFieldName?: string;
}): boolean {
  const { fieldsFlat, fieldName, operator, subordinateFieldName, getValueSources } = params;

  const vsIncludes = (vs: ValueSource) => {
    const vss = getValueSourcesUtil(primaryField, operator, getValueSources);
    return isFlexibleOptionArray(vss) && vss.some(vso => vso.value === vs || vso.name === vs);
  };

  // If fields option was an empty array or undefined, then all identifiers
  // are considered valid.
  if (fieldsFlat.length === 0) return true;

  let valid = false;

  const primaryField = toFullOption(fieldsFlat.find(ff => ff.name === fieldName)!);
  if (primaryField) {
    valid = !(
      !subordinateFieldName &&
      operator !== 'notNull' &&
      operator !== 'null' &&
      !vsIncludes('value')
    );

    if (valid && !!subordinateFieldName) {
      if (vsIncludes('field') && fieldName !== subordinateFieldName) {
        const validSubordinateFields = filterFieldsByComparator(
          primaryField,
          fieldsFlat,
          operator
        ) as FullField[];
        if (!validSubordinateFields.some(vsf => vsf.name === subordinateFieldName)) {
          valid = false;
        }
      } else {
        valid = false;
      }
    }
  }

  return valid;
}

const stringEscapes = new Map(
  Object.entries({ b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', "'": "'", '"': '"', '\\': '\\' })
);

/**
 * Decodes the body of a string literal (`\n`, `\'`, `\uXXXX`, etc.) in a single pass. Unknown
 * escapes are passed to `onUnknown`, which keeps them as is by default.
 */
export const decodeStringEscapes = (
  s: string,
  onUnknown: (escape: string, ch: string) => string = escape => escape
): string =>
  s.replaceAll(/\\(?:u([\dA-Fa-f]{4})|(\r\n|[\S\s]))/g, (m, hex: string | undefined, ch: string) =>
    hex
      ? String.fromCodePoint(Number.parseInt(hex, 16))
      : (stringEscapes.get(ch) ?? onUnknown(m, ch))
  );

/**
 * Returns `source` (the text of the literal `num` was parsed from) as a `bigint` if it's an integer
 * outside the safe range and `bigIntOnOverflow` is set, else `num`.
 */
export const applyBigIntOnOverflow = (
  num: number,
  source: string,
  bigIntOnOverflow?: boolean
): number | bigint =>
  bigIntOnOverflow &&
  !Number.isSafeInteger(num) &&
  /^(?:[+-]?\d+|0x[\da-f]+|0o[0-7]+|0b[01]+)$/i.test(source)
    ? BigInt(source)
    : num;

/**
 * Canonical form of a numeric literal (significant digits and exponent, e.g. "15e-1" for "1.50"),
 * for comparison w/o lossy `Number` rounding. Unrecognized text is returned as is.
 */
export const canonicalNumber = (text: string): string => {
  const decimal = /^0x[\da-f]+$/i.test(text) ? `${BigInt(text)}` : text;
  const match = /^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(decimal);
  if (!match) return text;
  const [, sign, int, frac = '', exp = 0] = match;
  const digits = `${int}${frac}`.replace(/^0+/, '');
  const significant = trimTrailingZeros(digits);
  if (!significant) return '0';
  const exponent = Number(exp) - frac.length + digits.length - significant.length;
  return `${sign.replace('+', '')}${significant}e${exponent}`;
};

/** Numeric literal text of exactly one, w/o lossy `Number` rounding */
export const isOneLiteral = (text: string): boolean =>
  !/^0x/i.test(text) && canonicalNumber(text) === '1e0';

/** Import of a match-all condition, e.g. `1 = 1` (`formatQuery`'s output for empty groups) */
export function emptyGroup(independentCombinators?: false): DefaultRuleGroupType;
export function emptyGroup(independentCombinators: boolean): DefaultRuleGroupTypeAny;
export function emptyGroup(independentCombinators?: boolean): DefaultRuleGroupTypeAny {
  return independentCombinators ? { rules: [] } : { combinator: 'and', rules: [] };
}

export const isEmptyGroup = (
  rg: DefaultRuleType | DefaultRuleGroupTypeAny
): rg is DefaultRuleGroupTypeAny => isRuleGroup(rg) && rg.rules.length === 0;

/**
 * Negates a group. Already-negated groups are wrapped so neither negation is lost, as are empty
 * groups, so the match-all condition they were imported from is kept.
 */
export const negateGroup = <RG extends DefaultRuleGroupTypeAny>(group: RG): RG =>
  (group.not || group.rules.length === 0
    ? { ...('combinator' in group && { combinator: 'and' }), not: true, rules: [group] }
    : { ...group, not: true }) as RG;

const boundType = (v: unknown) => (typeof v === 'bigint' ? 'number' : typeof v);

/**
 * Whether bounds can be merged into "between"/"notBetween" w/o changing meaning: `formatQuery`
 * ignores empty bounds, trims comma-separated ones, and may swap numeric ones. Strings must be
 * non-blank and in order before and after trimming, and numeric ones also as numbers.
 */
export const isMergeableRange = (lower: unknown, upper: unknown): boolean => {
  if ([lower, upper].some(v => v === null || v === undefined || v === '')) return false;
  if (boundType(lower) !== boundType(upper) || !((lower as string) <= (upper as string)))
    return false;
  if (typeof lower !== 'string') return true;
  const [a, b] = [lower, upper as string].map(s => s.trim());
  if (!a || !b || a > b) return false;
  const [from, to] = [a, b].map(s =>
    parseNumber(s, { parseNumbers: 'strict', bigIntOnOverflow: true })
  );
  return typeof from === 'string' || typeof to === 'string' || from <= to;
};

/**
 * Imports a native range that fails {@link isMergeableRange} as two comparisons. Returns `null` if
 * either is invalid, since keeping half of a range could change the query's meaning. Pass "<" as
 * `betweenUpperOp` if the native "between" excludes its upper bound.
 */
export const splitRange = (
  operator: 'between' | 'notBetween',
  field: string,
  [lower, upper]: readonly unknown[],
  isValid: (operator: DefaultOperatorName) => boolean,
  betweenUpperOp: '<=' | '<' = '<='
): DefaultRuleGroupType | null => {
  const between = operator === 'between';
  const [lowerOp, upperOp] = between ? (['>=', betweenUpperOp] as const) : (['<', '>'] as const);
  if (!isValid(lowerOp) || !isValid(upperOp)) return null;
  return {
    combinator: between ? 'and' : 'or',
    rules: [
      { field, operator: lowerOp, value: lower },
      { field, operator: upperOp, value: upper },
    ],
  };
};

type RuleOrGroupNoIC = DefaultRuleType | DefaultRuleGroupType;

/**
 * Tracks conditions omitted during import (unsupported, or rejected per `fields`). Omitting part of
 * an "and" group only broadens the query, but omitting part of any other group, or of anything
 * that's negated, changes its meaning.
 */
export const createOmissionTracker = () => {
  let omissions = 0;

  return {
    /**
     * Parses the members of a group. Falsy results are omitted. If anything was omitted at any depth
     * and `combinator` isn't "and", returns an empty array, i.e. the group must be omitted.
     *
     * Constants (per `getConstant`) that don't affect the group, i.e. `true` within "and" and `false`
     * within other groups, are skipped without counting as omissions.
     */
    members: <T, R>(
      combinator: string,
      items: readonly T[],
      parse: (item: T) => R | null | false,
      getConstant?: (item: T) => boolean | undefined
    ): R[] => {
      const previous = omissions;
      const kept: R[] = [];
      for (const item of items) {
        if (getConstant?.(item) === (combinator === 'and')) continue;
        const result = parse(item);
        if (result) kept.push(result);
        else omissions++;
      }
      return combinator === 'and' || omissions === previous ? kept : [];
    },
    /**
     * Returns the result of `parse`, or `null` if anything was omitted at any depth. Use for negated
     * conditions. Only the `null` itself counts as an omission (once it reaches `members`).
     */
    whole: <R>(parse: () => R): R | null => {
      const previous = omissions;
      const result = parse();
      const isWhole = omissions === previous;
      omissions = previous;
      return isWhole ? result : null;
    },
  };
};

/**
 * Evaluates a comparison of two number literals, given as values or {@link canonicalNumber} output.
 * Returns `undefined` for `1 = 1`, which is imported as an empty group, and for operators other than
 * (in)equality.
 */
export const evalNumberComparison = (
  operator: string,
  left: number | bigint | string,
  right: number | bigint | string
): boolean | undefined => {
  if (operator !== '=' && operator !== '!=') return undefined;
  // Loose equality compares `bigint` w/ `number` exactly
  const equal = left == right;
  if (equal && operator === '=' && (left === 1 || left === '1e0')) return undefined;
  return operator === '=' ? equal : !equal;
};

/** Evaluates a group, if all of its members are constants */
export const combineConstants = (
  combinator: string,
  constants: (boolean | undefined)[]
): boolean | undefined =>
  constants.length === 0 || constants.includes(undefined)
    ? undefined
    : combinator === 'and'
      ? constants.every(Boolean)
      : combinator === 'or'
        ? constants.includes(true)
        : constants.filter(Boolean).length % 2 === 1;

/** Negates a constant, if it is one */
export const negateConstant = (constant: boolean | undefined): boolean | undefined =>
  constant === undefined ? undefined : !constant;

/**
 * Omits rules that fail `isSupported`, "or"/negated groups containing them, and groups left empty
 * (groups that were already empty are kept). Non-IC groups only.
 */
export const omitRules = (
  rules: RuleOrGroupNoIC[],
  isSupported: (rule: DefaultRuleType) => boolean
): RuleOrGroupNoIC[] => {
  const { members, whole } = createOmissionTracker();
  const hasRule = (rs: RuleOrGroupNoIC[]): boolean =>
    rs.some(r => !isRuleGroup(r) || hasRule(r.rules));
  const visit = (r: RuleOrGroupNoIC): RuleOrGroupNoIC | null => {
    if (!isRuleGroup(r)) return isSupported(r) ? r : null;
    const visitGroup = () => {
      const kept = members(r.combinator, r.rules, visit);
      return hasRule(kept) || !hasRule(r.rules) ? { ...r, rules: kept } : null;
    };
    return r.not ? whole(visitGroup) : visitGroup();
  };
  return members('and', rules, visit);
};

/**
 * Omits rules whose field/operator combo is invalid per `fields`/`getValueSources` (see
 * {@link omitRules}). No-op when `fields` is empty/undefined. Non-IC groups only.
 */
export const filterRulesByFields = (
  rules: RuleOrGroupNoIC[],
  options: Pick<ParserCommonOptions, 'fields' | 'getValueSources'>
): RuleOrGroupNoIC[] => {
  const fieldsFlat = getFieldsArray(options.fields);
  if (fieldsFlat.length === 0) return rules;
  const { getValueSources } = options;
  return omitRules(rules, r => {
    // With `valueSource: 'field'`, every field in `value` must be valid
    const subordinateFieldNames: (string | undefined)[] =
      r.valueSource !== 'field' ? [undefined] : Array.isArray(r.value) ? r.value : [r.value];
    return subordinateFieldNames.every(subordinateFieldName =>
      fieldIsValidUtil({
        fieldName: r.field,
        fieldsFlat,
        operator: r.operator,
        subordinateFieldName,
        getValueSources,
      })
    );
  });
};

const regexOperatorNames = new Set(['matches', 'doesNotMatch']);

/**
 * Whether a regex for `fieldName` should be imported as `matches`/`doesNotMatch`. Explicit
 * `parseRegex` wins; otherwise `true` iff the field's `operators` include a regex operator.
 */
export const shouldParseRegex = (
  options: Pick<ParserCommonOptions, 'fields' | 'parseRegex'>,
  fieldName: string
): boolean => {
  if (typeof options.parseRegex === 'boolean') return options.parseRegex;
  const field = getFieldsArray(options.fields).find(f => f.name === fieldName);
  return field?.operators
    ? toFlatOptionArray(toFullOptionList(field.operators as unknown[])).some(o =>
        regexOperatorNames.has(`${(o as { name: string }).name}`)
      )
    : false;
};
