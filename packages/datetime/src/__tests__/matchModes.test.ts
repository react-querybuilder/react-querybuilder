/* @vitest-environment node */

import type { RuleGroupType, RuleProcessor, RuleType } from '@react-querybuilder/core';
import {
  defaultRuleProcessorMongoDBQuery,
  defaultRuleProcessorSQL,
  formatQuery,
} from '@react-querybuilder/core';
import { describe, expect, it } from 'vitest';
import { datetimeRuleProcessorJsonLogic } from '../datetimeRuleProcessorJsonLogic';
import { getDatetimeRuleProcessorCEL } from '../getDatetimeRuleProcessorCEL';
import { getDatetimeRuleProcessorJSONata } from '../getDatetimeRuleProcessorJSONata';
import { getDatetimeRuleProcessorMongoDBQuery } from '../getDatetimeRuleProcessorMongoDBQuery';
import { getDatetimeRuleProcessorNL } from '../getDatetimeRuleProcessorNL';
import { getDatetimeRuleProcessorSQL } from '../getDatetimeRuleProcessorSQL';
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
    expect(seen).toEqual(['f', undefined]);
  });
});
