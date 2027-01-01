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
import { isRuleGroup } from './isRuleGroup';
import {
  isFlexibleOptionArray,
  toFlatOptionArray,
  toFullOption,
  toFullOptionList,
} from './optGroupUtils';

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

/** Numeric literal text of exactly one, w/o lossy `Number` rounding */
export const isOneLiteral = (text: string): boolean => {
  const [, int, frac = '', exp = 0] = /^\+?(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(text) ?? [];
  // Significant digits must be a lone "1", scaled to the ones place
  const zeros = /^0*1(0*)$/.exec(`${int}${frac}`)?.[1];
  return zeros !== undefined && zeros.length - frac.length + Number(exp) === 0;
};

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
 * groups since `formatQuery` ignores `not` on them.
 */
export const negateGroup = <RG extends DefaultRuleGroupTypeAny>(group: RG): RG =>
  (group.not || group.rules.length === 0
    ? { ...('combinator' in group && { combinator: 'and' }), not: true, rules: [group] }
    : { ...group, not: true }) as RG;

type RuleOrGroupNoIC = DefaultRuleType | DefaultRuleGroupType;

/**
 * Drops rules whose field/operator combo is invalid per `fields`/`getValueSources`, then prunes
 * groups left empty (groups that were already empty are kept). No-op when `fields` is empty/undefined. Non-IC groups only.
 */
export const filterRulesByFields = (
  rules: RuleOrGroupNoIC[],
  options: Pick<ParserCommonOptions, 'fields' | 'getValueSources'>
): RuleOrGroupNoIC[] => {
  const fieldsFlat = getFieldsArray(options.fields);
  if (fieldsFlat.length === 0) return rules;
  const { getValueSources } = options;
  const hasRule = (rs: RuleOrGroupNoIC[]): boolean =>
    rs.some(r => !isRuleGroup(r) || hasRule(r.rules));
  const walk = (rs: RuleOrGroupNoIC[]): RuleOrGroupNoIC[] =>
    rs.flatMap((r): RuleOrGroupNoIC[] => {
      if (isRuleGroup(r)) {
        const kept = walk(r.rules);
        return hasRule(kept) || !hasRule(r.rules) ? [{ ...r, rules: kept }] : [];
      }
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
      )
        ? [r]
        : [];
    });
  return walk(rules);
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
