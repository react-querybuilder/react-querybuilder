import type { RuleProcessor } from '@react-querybuilder/core';
import { defaultRuleProcessorPrismaORM, lc, toArray } from '@react-querybuilder/core';
import type { RQBDateTimeLibraryAPI } from './types';
import {
  isDateOnlyDatatype,
  isISOStringDateOnly,
  isNonDateValueSource,
  materializeForExport,
  processIsDateField,
  resolveDatetimeOperator,
} from './utils';

type PrismaModel = Record<string, { returnType?: { codecId?: string } } | undefined>;

const listOperators = new Set(['in', 'notin', 'between', 'notbetween']);

/** Trimmed date-only string if it's a real calendar date, else `null`. Independent of time zone. */
const getCalendarDate = (v: unknown): string | null => {
  if (!isISOStringDateOnly(v)) return null;
  const date = v.trim();
  const utc = new Date(date);
  return !Number.isNaN(utc.getTime()) && utc.toISOString().startsWith(date) ? date : null;
};

/**
 * Generates a rule processor with date/time features for use by
 * {@link @react-querybuilder/core!formatQuery formatQuery} with the "prisma_orm" format.
 * Relative values are materialized and all date/time values are converted to the type accepted by
 * the Prisma field: ISO 8601 strings for date-only fields (`Date`) and those declared with
 * `as: string`, and `Date` objects for all others. `Temporal`-based fields are not supported.
 */
export const getDatetimeRuleProcessorPrismaORM =
  (apiFns: RQBDateTimeLibraryAPI): RuleProcessor =>
  (rule, options) => {
    const opts = options ?? /* v8 ignore start -- @preserve */ {}; /* v8 ignore stop -- @preserve */
    const { context = {} } = opts;

    if (
      isNonDateValueSource(rule.valueSource) ||
      !processIsDateField(context.isDateField, rule, opts)
    ) {
      return defaultRuleProcessorPrismaORM(rule, opts);
    }

    // e.g. "pg/date-string@1", "pg/timestamptz-string@1", "pg/timestamptz-date@1"
    const codecId = (context.prismaModel as PrismaModel | undefined)?.[rule.field]?.returnType
      ?.codecId;
    const dateOnly = codecId
      ? codecId.includes('/date-string@')
      : isDateOnlyDatatype(opts.fieldData?.datatype);
    const asString = dateOnly || !!codecId?.includes('-string@');

    // Split comma-separated lists so each date is converted
    const splitRule =
      typeof rule.value === 'string' && listOperators.has(lc(resolveDatetimeOperator(rule, opts)))
        ? { ...rule, value: toArray(rule.value) }
        : rule;

    const { operator, value } = materializeForExport(apiFns, splitRule, opts, !asString);

    const toISO = (v: unknown) =>
      dateOnly
        ? (getCalendarDate(v) ?? (apiFns.toISOStringDateOnly(v as string | Date) || v))
        : apiFns.toISOString(v as string | Date) || v;

    return defaultRuleProcessorPrismaORM(
      {
        ...rule,
        operator,
        value: asString ? (Array.isArray(value) ? value.map(toISO) : toISO(value)) : value,
      },
      opts
    );
  };
