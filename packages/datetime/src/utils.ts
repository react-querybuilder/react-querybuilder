import type { FullField, RuleProcessor, ValueSource } from '@react-querybuilder/core';
import { getDatatypeCategory, lc, toArray, trimIfString } from '@react-querybuilder/core';
import type {
  IsDateField,
  IsDateFieldFunction,
  RelativeDateTimeTruncationUnit,
  RelativeDateTimeValue,
  RQBDateTimeLibraryAPI,
} from './types';

/** `YYYY-MM-DD` or `±YYYYYY-MM-DD`, trailing whitespace allowed */
export const isISOStringDateOnly = (date: unknown): date is `${string}-${number}-${number}` =>
  typeof date === 'string' && /^(?:[+-]\d{6}|\d{4})-\d{2}-\d{2}\s*$/.test(date);

/** Trimmed date-only string if it's a real calendar date, else `null`. Independent of time zone. */
export const getCalendarDate = (v: unknown): string | null => {
  if (!isISOStringDateOnly(v)) return null;
  const date = v.trim();
  const utc = new Date(date);
  return !Number.isNaN(utc.getTime()) && utc.toISOString().startsWith(date) ? date : null;
};

/** Date-only ISO string for a date value. Values that can't be converted are returned as is. */
export const toCalendarDate = (apiFns: RQBDateTimeLibraryAPI, v: unknown): unknown =>
  getCalendarDate(v) ?? (apiFns.toISOStringDateOnly(v as string | Date) || v);

const listOperators = new Set(['in', 'notin', 'between', 'notbetween']);

/** Splits comma-separated lists so each date is converted. */
export const splitDateList = (
  ...[rule, opts]: Parameters<RuleProcessor>
): Parameters<RuleProcessor>[0] =>
  typeof rule.value === 'string' && listOperators.has(lc(resolveDatetimeOperator(rule, opts)))
    ? { ...rule, value: toArray(rule.value) }
    : rule;

/**
 * Whether a rule's value source is one that datetime processors must NOT materialize as a
 * date (`field` references another column; `parameter` is a named bind placeholder). Both
 * are delegated to the core default processor, which serializes them per format.
 */
export const isNonDateValueSource = (valueSource: ValueSource | undefined): boolean =>
  valueSource === 'field' || valueSource === 'parameter';

/**
 * Type guard for {@link RelativeDateTimeValue}. Relative values are stored as objects
 * (distinguishing them from the ISO 8601 strings used for absolute date/time values).
 */
export const isRelativeDateTimeValue = (value: unknown): value is RelativeDateTimeValue =>
  typeof value === 'object' &&
  value !== null &&
  (value as { mode?: unknown }).mode === 'relative' &&
  typeof (value as RelativeDateTimeValue).anchor === 'string';

const anchorRegExp = /^(start|end)Of(Day|Week|Month|Year)$/;

/**
 * Resolves a {@link RelativeDateTimeValue} into a concrete `Date` using the given
 * date library API. The anchor is applied relative to `base` (defaulting to now),
 * then the signed offset is added.
 */
export const resolveRelativeDateTime = (
  apiFns: RQBDateTimeLibraryAPI,
  value: RelativeDateTimeValue,
  base: Date = new Date()
): Date => {
  let result: Date = base;

  if (value.anchor !== 'now') {
    const match = anchorRegExp.exec(value.anchor);
    // v8 ignore next -- guarded by the RelativeDateTimeAnchor type
    if (match) {
      const unit = match[2].toLowerCase() as RelativeDateTimeTruncationUnit;
      result = match[1] === 'start' ? apiFns.startOf(result, unit) : apiFns.endOf(result, unit);
    }
  }

  if (value.offset) {
    result = apiFns.add(result, value.offset, value.unit);
  }

  return result;
};

/** Single `getDatatypeCategory` result for a raw `datatype` (no hints), else `null`. */
const getDatatypeCategoryOnly = (datatype: unknown): string | null => {
  const cat = getDatatypeCategory({ datatype } as FullField, { hints: false });
  return typeof cat === 'string' ? cat : null;
};

/**
 * Whether a `datatype` represents a date-only (no time component) type, e.g. `date`
 * but not `datetime`/`datetimeoffset`/`timestamp`. Used to choose the precision when
 * materializing a relative value to an ISO 8601 string.
 */
export const isDateOnlyDatatype = (datatype: unknown): boolean =>
  /^date\b/i.test(datatype as string) || getDatatypeCategoryOnly(datatype) === 'date';

/**
 * Whether a `datatype` is date-like: matches `pattern` (legacy check) or normalizes to the
 * `date`/`datetime` category (e.g. `datetime2`, `timestamptz`, `PgTimestamp`, `datetime2|date`).
 */
export const isDateLikeDatatype = (datatype: unknown, pattern: RegExp): boolean => {
  if (pattern.test(datatype as string)) return true;
  const cat = getDatatypeCategory({ datatype } as FullField, { hints: false });
  const cats = Array.isArray(cat) ? cat : [cat];
  return cats.length > 0 && cats.every(c => c === 'date' || c === 'datetime');
};

/**
 * Replaces any {@link RelativeDateTimeValue} in `value` (or in each element, if `value`
 * is an array) with a concrete ISO 8601 string, resolved via
 * {@link resolveRelativeDateTime}. The "now" reference can be pinned with
 * `opts.context.relativeDateTimeBase` for deterministic output; precision (date-only vs
 * full) follows the field's `datatype`. Non-relative values pass through unchanged, except
 * strings in arrays are trimmed (some date libraries reject or misread padded strings).
 */
export const materializeRelativeValues = (
  apiFns: RQBDateTimeLibraryAPI,
  value: unknown,
  opts: Parameters<RuleProcessor>[1]
): unknown => {
  const base = opts?.context?.relativeDateTimeBase as Date | undefined;
  const dateOnly = isDateOnlyDatatype(opts?.fieldData?.datatype);
  const conv = (v: unknown): unknown => {
    if (!isRelativeDateTimeValue(v)) return v;
    const resolved = resolveRelativeDateTime(apiFns, v, base);
    return dateOnly ? apiFns.toISOStringDateOnly(resolved) : apiFns.toISOString(resolved);
  };
  return Array.isArray(value) ? value.map(v => trimIfString(conv(v))) : conv(value);
};

/**
 * Resolves a rule's operator for export, applying any `context.relativeOperatorMap`
 * entry. Operator-driven mode controllers (see `createOperatorModeController`) use
 * dedicated operator names to signal relative mode; this maps those names to the real
 * comparison operator at format time. Operators absent from the map pass through unchanged.
 */
export const resolveDatetimeOperator = (...[rule, opts]: Parameters<RuleProcessor>): string =>
  (opts?.context?.relativeOperatorMap as Record<string, string> | undefined)?.[rule.operator] ??
  rule.operator;

/**
 * Prepares a date/time rule for delegation to a non-symbolic default rule processor
 * (e.g. "parameterized", "spel", "ldap", "gremlin", "prisma", "prisma_orm", "sequelize",
 * "drizzle", "tanstack_db"). Relative values are materialized to concrete dates (these formats have
 * no symbolic relative form), and `between`/`notBetween` operands are ordered
 * chronologically unless `preserveValueOrder` is set (defaults can't reorder non-numeric
 * date operands). When `asDate` is set, each valid value is converted to a `Date` (for
 * object-based formats); otherwise the materialized ISO 8601 strings are passed through. The
 * resolved `operator` (after any `relativeOperatorMap` mapping) is returned alongside the
 * prepared `value`.
 */
export const materializeForExport = (
  apiFns: RQBDateTimeLibraryAPI,
  rule: Parameters<RuleProcessor>[0],
  opts: Parameters<RuleProcessor>[1],
  asDate = false
): { operator: string; value: unknown } => {
  const operator = resolveDatetimeOperator(rule, opts);
  const materialized = materializeRelativeValues(apiFns, rule.value, opts);

  let prepared = materialized;
  if (!opts?.preserveValueOrder && Array.isArray(materialized) && materialized.length >= 2) {
    const opLC = operator.toLowerCase();
    if (opLC === 'between' || opLC === 'notbetween') {
      const calendarDates = materialized.slice(0, 2).map(getCalendarDate);
      // Compare date-only bounds in UTC; distinct dates can be the same local instant (skipped days)
      const [first, second] = calendarDates.every(d => d !== null)
        ? calendarDates.map(d => new Date(d))
        : materialized.slice(0, 2).map(v => apiFns.toDate(v as string | Date));
      if (apiFns.isValid(first) && apiFns.isValid(second) && apiFns.isBefore(second, first)) {
        prepared = [materialized[1], materialized[0], ...materialized.slice(2)];
      }
    }
  }

  if (!asDate) return { operator, value: prepared };

  const toDateVal = (v: unknown) => {
    const d = apiFns.toDate(trimIfString(v) as string | Date);
    return apiFns.isValid(d) ? d : v;
  };
  return {
    operator,
    value: Array.isArray(prepared) ? prepared.map(toDateVal) : toDateVal(prepared),
  };
};

export const defaultIsDateField: IsDateFieldFunction = (
  ...[rule, opts]: Parameters<RuleProcessor>
): boolean =>
  rule.operator !== 'contains' &&
  rule.operator !== 'beginsWith' &&
  rule.operator !== 'endsWith' &&
  rule.operator !== 'doesNotContain' &&
  rule.operator !== 'doesNotBeginWith' &&
  rule.operator !== 'doesNotEndWith' &&
  rule.operator !== 'null' &&
  rule.operator !== 'notNull' &&
  isDateLikeDatatype(opts?.fieldData?.datatype, /^(?:date|datetime|datetimeoffset|timestamp)\b/i);

export const processIsDateField = (
  isDateField: IsDateField,
  ...[rule, opts]: Parameters<RuleProcessor>
): boolean => {
  // Subqueries aren't dates; their rules are processed individually
  if (rule.match?.mode) return false;

  if (typeof isDateField === 'boolean') {
    return isDateField;
  }

  if (typeof isDateField === 'function') {
    return isDateField(rule, opts);
  }

  if (Array.isArray(isDateField)) {
    return isDateField.some(condition =>
      Object.entries(condition).every(([key, value]) => opts?.fieldData?.[key] === value)
    );
  }

  if (typeof isDateField === 'object') {
    return Object.entries(isDateField).every(([key, value]) => opts?.fieldData?.[key] === value);
  }

  return defaultIsDateField(rule, opts);
};
