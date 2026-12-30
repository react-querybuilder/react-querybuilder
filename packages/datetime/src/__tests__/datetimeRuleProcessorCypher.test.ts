import type { RuleGroupType } from '@react-querybuilder/core';
import { formatQuery } from '@react-querybuilder/core';
import { dateLibraryFunctions, fields } from '../dbqueryTestUtils';
import { getDatetimeRuleProcessorCypher } from '../getDatetimeRuleProcessorCypher';
import type { IsDateField } from '../types';

const now = new Date().toISOString();

const testCases: Record<string, [RuleGroupType, string]> = {
  valid: [
    {
      combinator: 'and',
      rules: [
        { field: 'birthdate', operator: '>', value: '1957-01-01' },
        { field: 'birthdate', operator: 'between', value: ['1957-01-01', '1969-01-01'] },
        { field: 'birthdate', operator: 'notBetween', value: ['1969-01-01', '1957-01-01'] },
        { field: 'birthdate', operator: 'in', value: ['1954-10-03', '1960-06-06'] },
        { field: 'birthdate', operator: 'notIn', value: ['1957-01-01'] },
        { field: 'created_at', operator: '<', value: now },
      ],
    },
    `birthdate > date('1957-01-01') AND date('1957-01-01') <= birthdate AND birthdate <= date('1969-01-01') AND NOT (date('1957-01-01') <= birthdate AND birthdate <= date('1969-01-01')) AND birthdate IN [date('1954-10-03'), date('1960-06-06')] AND NOT birthdate IN [date('1957-01-01')] AND created_at < datetime('${now}')`,
  ],
  duration: [
    {
      combinator: 'and',
      rules: [
        { field: 'created_at', operator: 'olderThanDuration', value: 'P30D' },
        { field: 'created_at', operator: 'withinDuration', value: 'P7D' },
      ],
    },
    `datetime() - created_at > duration('P30D') AND datetime() - created_at <= duration('P7D')`,
  ],
  fallback: [
    {
      combinator: 'and',
      rules: [
        { field: 'firstName', operator: '!=', value: 'lastName', valueSource: 'field' },
        { field: 'firstName', operator: 'beginsWith', value: 'Stev' },
        { field: 'birthdate', operator: 'custom_op', value: null },
      ],
    },
    `firstName <> lastName AND firstName STARTS WITH 'Stev'`,
  ],
  invalid: [
    {
      combinator: 'and',
      rules: [
        { field: 'birthdate', operator: 'between', value: '1957-01-01' },
        { field: 'birthdate', operator: 'in', value: 'Stev' },
      ],
    },
    `(1 = 1)`,
  ],
};

for (const [libName, apiFns] of dateLibraryFunctions) {
  describe(libName, () => {
    for (const [testCase, [query, expectation]] of Object.entries(testCases)) {
      test(`case: ${testCase}`, () => {
        expect(
          formatQuery(query, {
            format: 'cypher',
            fields,
            ruleProcessor: getDatetimeRuleProcessorCypher(apiFns),
          })
        ).toBe(expectation);
      });
    }
  });
}

describe('isDateField', () => {
  const query: RuleGroupType = {
    combinator: 'and',
    rules: [{ field: 'firstName', operator: '=', value: '1954-10-03' }],
  };
  const isDateFieldOptions: [string, IsDateField][] = [
    ['function', (rule, _opts) => /^\d\d\d\d-\d\d-\d\d$/.test(rule.value)],
    ['boolean', true],
    ['object', { name: 'firstName', label: 'First Name' }],
    ['array', [{ name: 'firstName' }, { name: 'invalidField' }]],
  ];

  const apiFns = dateLibraryFunctions.find(([name]) => name === 'date-fns')![1];

  for (const [idfName, isDateField] of isDateFieldOptions) {
    test(`as ${idfName}`, () => {
      expect(
        formatQuery(query, {
          format: 'cypher',
          fields,
          ruleProcessor: getDatetimeRuleProcessorCypher(apiFns),
          context: { isDateField },
        })
      ).toBe(`firstName = date('1954-10-03')`);
    });
  }
});

describe('parameter value source', () => {
  const query: RuleGroupType = {
    combinator: 'and',
    rules: [{ field: 'birthdate', operator: '=', value: 'startParam', valueSource: 'parameter' }],
  };
  const apiFns = dateLibraryFunctions.find(([name]) => name === 'date-fns')![1];

  test('delegates parameter-source rules to the default processor', () => {
    expect(
      formatQuery(query, {
        format: 'cypher',
        fields,
        ruleProcessor: getDatetimeRuleProcessorCypher(apiFns),
      })
    ).toEqual(formatQuery(query, { format: 'cypher', fields }));
  });
});

describe('field name quoting', () => {
  const apiFns = dateLibraryFunctions.find(([name]) => name === 'date-fns')![1];

  test('backtick-quotes non-identifier segments', () => {
    expect(
      formatQuery(
        {
          combinator: 'and',
          rules: [
            { field: 'n.birth date', operator: '>', value: '1957-01-01' },
            { field: 'n.birth date', operator: 'olderThanDuration', value: 'P30D' },
          ],
        },
        {
          format: 'cypher',
          ruleProcessor: getDatetimeRuleProcessorCypher(apiFns),
          context: { isDateField: true },
        }
      )
    ).toBe(
      "n.`birth date` > date('1957-01-01') AND datetime() - n.`birth date` > duration('P30D')"
    );
  });
});

test('escapes durations', () => {
  const apiFns = dateLibraryFunctions.find(([name]) => name === 'date-fns')![1];
  const fq = (operator: string) =>
    formatQuery(
      { combinator: 'and', rules: [{ field: 'birthdate', operator, value: "P1D')\\" }] },
      { format: 'cypher', fields, ruleProcessor: getDatetimeRuleProcessorCypher(apiFns) }
    );
  expect(fq('olderThanDuration')).toBe(String.raw`datetime() - birthdate > duration('P1D\')\\')`);
  expect(fq('withinDuration')).toBe(String.raw`datetime() - birthdate <= duration('P1D\')\\')`);
});

it('applies date processing to list elements for match modes on date fields', () => {
  const [, apiFns] = dateLibraryFunctions[0];
  for (const operator of ['=', 'olderThanDuration']) {
    const query: RuleGroupType = {
      combinator: 'and',
      rules: [
        {
          field: 'dates',
          operator,
          match: { mode: 'some' },
          value: { combinator: 'and', rules: [{ field: '', operator: '=', value: '2020-01-01' }] },
        },
      ],
    };
    const options = {
      fields: [{ name: 'dates', label: 'Dates', datatype: 'date' }],
      ruleProcessor: getDatetimeRuleProcessorCypher(apiFns),
    };
    expect(formatQuery(query, { ...options, format: 'cypher' })).toBe(
      "any(elem_alias IN dates WHERE elem_alias = date('2020-01-01'))"
    );
    expect(formatQuery(query, { ...options, format: 'gql' })).toBe('(1 = 1)');
  }
});

it('applies date processing to date properties of list elements', () => {
  const [, apiFns] = dateLibraryFunctions[0];
  const query: RuleGroupType = {
    combinator: 'and',
    rules: [
      {
        field: 'events',
        operator: '=',
        match: { mode: 'all' },
        value: {
          combinator: 'and',
          rules: [
            { field: 'at', operator: '>', value: '2020-01-01' },
            { field: 'at', operator: 'withinDuration', value: 'P1D' },
            { field: 'code', operator: '=', value: '2020-01-01' },
          ],
        },
      },
    ],
  };
  const subproperties = [
    { name: 'at', label: 'At', datatype: 'date' },
    { name: 'code', label: 'Code' },
  ];
  for (const context of [{}, { isDateField: { name: 'at' } }]) {
    expect(
      formatQuery(query, {
        format: 'cypher',
        fields: [{ name: 'events', label: 'Events', subproperties }],
        ruleProcessor: getDatetimeRuleProcessorCypher(apiFns),
        context,
      })
    ).toBe(
      "all(elem_alias IN events WHERE elem_alias.at > date('2020-01-01') AND datetime() - elem_alias.at <= duration('P1D') AND elem_alias.code = '2020-01-01')"
    );
  }
});
