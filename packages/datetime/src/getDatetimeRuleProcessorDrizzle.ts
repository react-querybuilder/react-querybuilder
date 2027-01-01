import type { RuleProcessor } from '@react-querybuilder/core';
import { defaultRuleProcessorDrizzle, trimIfString } from '@react-querybuilder/core';
import type { RQBDateTimeLibraryAPI } from './types';
import {
  getCalendarDate,
  isDateOnlyDatatype,
  isNonDateValueSource,
  materializeForExport,
  processIsDateField,
  splitDateList,
  toCalendarDate,
} from './utils';

// Time or offset after the date
const hasTime = /-\d{1,2}(?:t|\s*z|\s+\d|\+)/i;

/**
 * Generates a rule processor with date/time features for use by
 * {@link @react-querybuilder/core!formatQuery formatQuery} with the "drizzle" format.
 * Relative values are materialized and all date/time values are converted to `Date`
 * objects (Drizzle column operators compare against native `Date` values), except for string-mode
 * columns and in subqueries, where they are strings: date-only strings as is (local midnight in UTC
 * for timestamp/datetime columns), date/times as ISO 8601 in UTC. MySQL and SingleStore
 * datetime/timestamp columns get `YYYY-MM-DD HH:mm:ss.SSS` in UTC, like their date-mode columns.
 */
export const getDatetimeRuleProcessorDrizzle =
  (apiFns: RQBDateTimeLibraryAPI): RuleProcessor =>
  (rule, options) => {
    const opts = options ?? /* v8 ignore start -- @preserve */ {}; /* v8 ignore stop -- @preserve */
    const { context = {} } = opts;

    if (
      isNonDateValueSource(rule.valueSource) ||
      !processIsDateField(context.isDateField, rule, opts)
    ) {
      return defaultRuleProcessorDrizzle(rule, opts);
    }

    const column = (
      context.columns as Record<string, { dataType?: string; columnType?: string }> | undefined
    )?.[rule.field];
    // "string" (drizzle-orm <1), "string date", "string timestamp", etc.
    const dataType = column?.dataType;

    if (context.useRawFields || /^string\b/.test(`${dataType}`)) {
      // String-mode columns don't encode `Date`s. Neither do values compared w/ raw SQL (e.g. array
      // elements), and some drivers reject them.
      const { operator, value } = materializeForExport(apiFns, splitDateList(rule, opts), {
        ...opts,
        preserveValueOrder: true,
      });
      // Date-only strings would be midnight in the database's time zone, not local
      const isTimestamp =
        !context.useRawFields &&
        /timestamp|datetime/i.test(`${column?.columnType} ${column?.dataType}`);
      const dateOnly = !isTimestamp && isDateOnlyDatatype(opts.fieldData?.datatype);
      const toDriverValue = (v: unknown) => {
        // Some date libraries reject padded strings
        const t: unknown = trimIfString(v);
        if (dateOnly) return toCalendarDate(apiFns, t);
        const date = isTimestamp && !/contain|with/i.test(operator) && getCalendarDate(t);
        if (date) return apiFns.toISOString(apiFns.toDate(date));
        return t instanceof Date || (typeof t === 'string' && hasTime.test(t) && apiFns.isValid(t))
          ? apiFns.toISOString(t)
          : v;
      };
      const driverValue = Array.isArray(value) ? value.map(toDriverValue) : toDriverValue(value);
      // Order bounds as the database compares them (date-only = midnight UTC, not local)
      if (!opts.preserveValueOrder && /^(?:not)?between$/i.test(operator)) {
        const [first, second] = Array.isArray(driverValue) ? driverValue : [];
        if (
          apiFns.isValid(first) &&
          apiFns.isValid(second) &&
          Date.parse(second) < Date.parse(first)
        ) {
          (driverValue as unknown[]).splice(0, 2, second, first);
        }
      }
      // MySQL doesn't accept `Z`
      const isMySQL = /^(?:mysql|singlestore)(?:datetime|timestamp)/i.test(`${column?.columnType}`);
      const format = (v: unknown) =>
        isMySQL && typeof v === 'string'
          ? v.replace(/^(\d{4}-\d\d-\d\d)T(\d\d:\d\d:\d\d\.\d{3})Z$/, '$1 $2')
          : v;
      return defaultRuleProcessorDrizzle(
        {
          ...rule,
          operator,
          value: Array.isArray(driverValue) ? driverValue.map(format) : format(driverValue),
        },
        opts
      );
    }

    const { operator, value } = materializeForExport(apiFns, splitDateList(rule, opts), opts, true);
    return defaultRuleProcessorDrizzle({ ...rule, operator, value }, opts);
  };
