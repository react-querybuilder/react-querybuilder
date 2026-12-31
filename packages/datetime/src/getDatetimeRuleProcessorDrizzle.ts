import type { RuleProcessor } from '@react-querybuilder/core';
import { defaultRuleProcessorDrizzle } from '@react-querybuilder/core';
import type { RQBDateTimeLibraryAPI } from './types';
import {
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
 * objects (Drizzle column operators compare against native `Date` values), except in subqueries,
 * where they are strings: date-only strings as is, date/times as
 * ISO 8601 in UTC.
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

    if (context.useRawFields) {
      // Values compared w/ raw SQL (e.g. array elements) aren't encoded per the column type, and
      // some drivers reject `Date`s
      const { operator, value } = materializeForExport(apiFns, splitDateList(rule, opts), opts);
      const dateOnly = isDateOnlyDatatype(opts.fieldData?.datatype);
      const toDriverValue = (v: unknown) =>
        dateOnly
          ? toCalendarDate(apiFns, v)
          : v instanceof Date || (typeof v === 'string' && hasTime.test(v) && apiFns.isValid(v))
            ? apiFns.toISOString(v)
            : v;
      return defaultRuleProcessorDrizzle(
        {
          ...rule,
          operator,
          value: Array.isArray(value) ? value.map(toDriverValue) : toDriverValue(value),
        },
        opts
      );
    }

    const { operator, value } = materializeForExport(apiFns, rule, opts, true);
    return defaultRuleProcessorDrizzle({ ...rule, operator, value }, opts);
  };
