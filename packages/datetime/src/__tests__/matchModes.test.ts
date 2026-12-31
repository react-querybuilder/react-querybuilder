/* @vitest-environment node */

import type {
  ExportFormat,
  FormatQueryOptions,
  RuleGroupType,
  RuleProcessor,
  RuleType,
} from '@react-querybuilder/core';
import {
  defaultRuleProcessorMongoDBQuery,
  defaultRuleProcessorSQL,
  formatQuery,
} from '@react-querybuilder/core';
import type { SQL } from 'drizzle-orm';
import { getOperators } from 'drizzle-orm';
import { date, PgDialect, pgTable } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import { datetimeRuleProcessorJsonLogic } from '../datetimeRuleProcessorJsonLogic';
import { getDatetimeRuleProcessorCEL } from '../getDatetimeRuleProcessorCEL';
import { getDatetimeRuleProcessorCypher } from '../getDatetimeRuleProcessorCypher';
import { getDatetimeRuleProcessorDrizzle } from '../getDatetimeRuleProcessorDrizzle';
import { getDatetimeRuleProcessorJSONata } from '../getDatetimeRuleProcessorJSONata';
import { getDatetimeRuleProcessorMongoDBQuery } from '../getDatetimeRuleProcessorMongoDBQuery';
import { getDatetimeRuleProcessorNL } from '../getDatetimeRuleProcessorNL';
import { getDatetimeRuleProcessorQdrant } from '../getDatetimeRuleProcessorQdrant';
import { getDatetimeRuleProcessorSQL } from '../getDatetimeRuleProcessorSQL';
import { rqbDateTimeLibraryAPI as dayjsApi } from '../rqbDateTimeLibraryAPI.dayjs';
import { rqbDateTimeLibraryAPI as apiFns } from '../rqbDateTimeLibraryAPI.jsdate';
import { processIsDateField } from '../utils';

const matchRule: RuleType = {
  field: 'f',
  operator: '=',
  match: { mode: 'all' },
  value: { combinator: 'and', rules: [{ field: '', operator: '>', value: '2020-01-01' }] },
};
const query: RuleGroupType = { combinator: 'and', rules: [matchRule] };

describe('processIsDateField', () => {
  it.each([true, () => true, {}, [{}], undefined])('is false for match rules (%o)', isDateField => {
    expect(
      processIsDateField(isDateField, matchRule, { fieldData: { datatype: 'date' } as never })
    ).toBe(false);
  });
});

describe('match modes on date fields', () => {
  const context = { isDateField: true };

  const iso = apiFns.toISOString('2020-01-01');

  it.each([
    ['cel', getDatetimeRuleProcessorCEL, `f.all(elem_alias, elem_alias > timestamp("${iso}"))`],
    [
      'jsonata',
      getDatetimeRuleProcessorJSONata,
      `$count($filter(f, function($v) {$toMillis($v) > $toMillis("${iso}")})) = $count(f)`,
    ],
  ] as const)('processes subquery rules as dates (%s)', (format, getRuleProcessor, expected) => {
    const ruleProcessor = getRuleProcessor(apiFns);
    expect(formatQuery(query, { format, ruleProcessor, context })).toBe(expected);
  });

  it('processes subquery rules as dates (sql)', () => {
    const options = { format: 'sql', preset: 'postgresql', context } as const;
    expect(
      formatQuery(query, { ...options, ruleProcessor: getDatetimeRuleProcessorSQL(apiFns) })
    ).toBe(
      `((select count(*) from unnest("f") as "elem_alias" where ("elem_alias" > date'2020-01-01')) = array_length("f", 1))`
    );
    expect(formatQuery(query, { ...options, ruleProcessor: defaultRuleProcessorSQL })).toBe(
      `((select count(*) from unnest("f") as "elem_alias" where ("elem_alias" > '2020-01-01')) = array_length("f", 1))`
    );
  });

  it('uses the default output for "natural_language"', () => {
    expect(
      formatQuery(query, {
        format: 'natural_language',
        ruleProcessor: getDatetimeRuleProcessorNL(apiFns),
        context: { ...context, locales: 'en-US' },
      })
    ).toBe('(every item in f is after Wednesday, January 1, 2020)');
  });

  it('uses the default processor for "mongodb_query"', () => {
    const format = 'mongodb_query';
    expect(
      formatQuery(query, {
        format,
        ruleProcessor: getDatetimeRuleProcessorMongoDBQuery(apiFns),
        context,
      })
    ).toEqual(formatQuery(query, { format, ruleProcessor: defaultRuleProcessorMongoDBQuery }));
  });

  const dateOn = { dateAfter: [{ var: '' }, '2020-01-01'] };

  it.each([
    ['all', { all: [{ var: 'f' }, dateOn] }],
    [
      'atLeast',
      {
        '>=': [
          { reduce: [{ filter: [{ var: 'f' }, dateOn] }, { '+': [1, { var: 'accumulator' }] }, 0] },
          2,
        ],
      },
    ],
  ] as const)('processes a lone subquery rule as a date (jsonlogic, %s)', (mode, expected) => {
    expect(
      formatQuery(
        { combinator: 'and', rules: [{ ...matchRule, match: { mode, threshold: 2 } }] },
        { format: 'jsonlogic', ruleProcessor: datetimeRuleProcessorJsonLogic, context }
      )
    ).toEqual({ and: [expected] });
  });

  it('passes subfield data to a lone subquery rule (jsonlogic)', () => {
    const seen: unknown[] = [];
    const ruleProcessor: RuleProcessor = (rule, opts) => {
      seen.push(opts?.fieldData?.name);
      return datetimeRuleProcessorJsonLogic(rule, opts);
    };
    formatQuery(query, {
      format: 'jsonlogic',
      ruleProcessor,
      fields: [{ name: 'f', label: 'F', datatype: 'date' }],
    });
    expect(seen).toEqual(['f', 'f']);
  });
});

describe('`isDateField` conditions in subqueries', () => {
  const x: RuleType = { field: 'x', operator: '>', value: '2020-01-01' };
  const some = (field: string, ...rules: RuleType[]): RuleType => ({
    field,
    operator: '=',
    match: { mode: 'some' },
    value: { combinator: 'and', rules },
  });
  const sub = { name: 'x', label: 'x', datatype: 'date' };
  const f = { name: 'f', label: 'f' };
  const g = { name: 'g', label: 'g' };

  const processors: [ExportFormat, RuleProcessor][] = [
    ['sql', getDatetimeRuleProcessorSQL(apiFns)],
    ['cel', getDatetimeRuleProcessorCEL(apiFns)],
    ['jsonata', getDatetimeRuleProcessorJSONata(apiFns)],
    ['jsonlogic', datetimeRuleProcessorJsonLogic],
    ['cypher', getDatetimeRuleProcessorCypher(apiFns)],
    ['natural_language', getDatetimeRuleProcessorNL(apiFns)],
    ['qdrant', getDatetimeRuleProcessorQdrant(apiFns)],
  ];
  const getRunner =
    (format: ExportFormat, ruleProcessor: RuleProcessor) =>
    (rule: RuleType, fields: FormatQueryOptions['fields'], isDateField?: unknown): unknown =>
      formatQuery({ combinator: 'and', rules: [rule] }, {
        format,
        preset: 'postgresql',
        ruleProcessor,
        fields,
        context: { isDateField },
      } as FormatQueryOptions);

  it.each(processors)('match the field data of subfields (%s)', (format, ruleProcessor) => {
    const run = getRunner(format, ruleProcessor);
    const nested = some('f', some('g', x));

    const cases = [
      [some('f', x), [{ ...f, subproperties: [sub] }]],
      [some('f', x), [f, { ...sub, name: 'f.x' }]],
      [nested, [{ ...f, subproperties: [{ ...g, subproperties: [sub] }] }]],
    ] as [RuleType, FormatQueryOptions['fields']][];
    for (const [rule, fields] of cases) {
      const expected = run(rule, fields, true);
      expect(run(rule, fields, false)).not.toEqual(expected);
      for (const isDateField of [
        undefined,
        { datatype: 'date' },
        { label: 'x' },
        [{ name: 'f.x' }, { name: 'x' }],
      ]) {
        expect(run(rule, fields, isDateField)).toEqual(expected);
      }
      expect(run(rule, fields, { name: 'f' })).toEqual(run(rule, fields, false));
    }
  });

  // "qdrant" doesn't support primitive array elements
  it.each(processors.filter(([format]) => format !== 'qdrant'))(
    'match the field data of the array for elements w/o properties (%s)',
    (format, ruleProcessor) => {
      const run = getRunner(format, ruleProcessor);
      const element = some('f', { ...x, field: '' });
      const fields = [{ ...f, label: 'Dates', datatype: 'date' }];
      expect(run(element, fields)).toEqual(run(element, fields, true));
      expect(run(element, fields, { label: 'Dates' })).toEqual(run(element, fields, true));
      expect(run(element, fields)).not.toEqual(run(element, fields, false));
    }
  );

  it.each<[string, string, unknown, unknown[]]>([
    ['date', '=', '2021-01-01', ['2021-01-01']],
    ['date', '=', new Date(2021, 0, 1), ['2021-01-01']],
    ['date', 'in', '2021-01-01, 2021-01-02', ['2021-01-01', '2021-01-02']],
    ['date', 'between', '2021-01-02,2021-01-01', ['2021-01-01', '2021-01-02']],
    ['date', '=', 'invalid', ['invalid']],
    ['timestamp', '=', '2021-01-01', ['2021-01-01']],
    ['timestamp', '>', '2021-01-01T12:00', [new Date(2021, 0, 1, 12).toISOString()]],
    ['timestamp', '=', '2021-01-01 12:00+09:00', ['2021-01-01T03:00:00.000Z']],
    ['timestamp', 'in', '2021-01-01T12:00Z,invalid', ['2021-01-01T12:00:00.000Z', 'invalid']],
    ['timestamp', '=', '2021-13-01T12:00', ['2021-13-01T12:00']],
    ['timestamp', '=', new Date(0), ['1970-01-01T00:00:00.000Z']],
    ['timestamp', 'in', [new Date(0), '2021-01-01'], ['1970-01-01T00:00:00.000Z', '2021-01-01']],
  ])('produce strings (drizzle, %s, %s, %o)', (datatype, operator, value, params) => {
    const table = pgTable('t', { f: date('f').array() });
    const where = formatQuery(
      { combinator: 'and', rules: [some('f', { field: '', operator, value })] },
      {
        format: 'drizzle',
        preset: 'postgresql',
        fields: [{ ...f, datatype }],
        ruleProcessor: getDatetimeRuleProcessorDrizzle(apiFns),
      }
    );
    const sql = where(table, getOperators()) as SQL;
    expect(new PgDialect().sqlToQuery(sql).params).toEqual(params);
  });

  it.each(['2021-01-01T9:30', '2021-01-01  10:00', '2021-01-01Z'])(
    'convert other date/time strings (drizzle, dayjs, %o)',
    value => {
      const table = pgTable('t', { f: date('f').array() });
      const where = formatQuery(
        { combinator: 'and', rules: [some('f', { field: '', operator: '=', value })] },
        {
          format: 'drizzle',
          preset: 'postgresql',
          fields: [{ ...f, datatype: 'timestamp' }],
          ruleProcessor: getDatetimeRuleProcessorDrizzle(dayjsApi),
        }
      );
      const sql = where(table, getOperators()) as SQL;
      expect(new PgDialect().sqlToQuery(sql).params).toEqual([dayjsApi.toISOString(value)]);
      expect(dayjsApi.toISOString(value)).not.toBe(value);
    }
  );

  it("don't repeat the label of the array (natural_language)", () => {
    expect(
      formatQuery(
        { combinator: 'and', rules: [some('f', { ...x, field: '' })] },
        {
          format: 'natural_language',
          ruleProcessor: getDatetimeRuleProcessorNL(apiFns),
          fields: [{ ...f, label: 'Dates', datatype: 'date' }],
          context: { locales: 'en-US' },
        }
      )
    ).toBe('(at least one item in Dates is after Wednesday, January 1, 2020)');
  });
});
