import type { RuleProcessor } from '@react-querybuilder/core';
import { defaultRuleProcessorPrismaORM } from '@react-querybuilder/core';
import type { RQBDateTimeLibraryAPI } from './types';
import {
  isDateOnlyDatatype,
  isNonDateValueSource,
  materializeForExport,
  processIsDateField,
  splitDateList,
  toCalendarDate,
} from './utils';

type PrismaModel = Record<string, { returnType?: { codecId?: string } } | undefined>;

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

    const { operator, value } = materializeForExport(
      apiFns,
      splitDateList(rule, opts),
      opts,
      !asString
    );

    const toISO = (v: unknown) =>
      dateOnly ? toCalendarDate(apiFns, v) : apiFns.toISOString(v as string | Date) || v;

    return defaultRuleProcessorPrismaORM(
      {
        ...rule,
        operator,
        value: asString ? (Array.isArray(value) ? value.map(toISO) : toISO(value)) : value,
      },
      opts
    );
  };
