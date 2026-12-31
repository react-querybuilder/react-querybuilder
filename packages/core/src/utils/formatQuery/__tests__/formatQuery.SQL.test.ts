import {
  defaultPlaceholderFieldName as defaultFieldPlaceholder,
  defaultPlaceholderOperatorName as defaultOperatorPlaceholder,
  defaultPlaceholderValueName as defaultValuePlaceholder,
} from '../../../defaults';
import type {
  FormatQueryOptions,
  ParameterizedNamedSQL,
  ParameterizedSQL,
  RuleGroupType,
  RuleProcessor,
  SQLPreset,
  ValueProcessorByRule,
  ValueProcessorLegacy,
} from '../../../types';
import { convertToIC } from '../../convertQuery';
import { defaultRuleProcessorParameterized } from '../defaultRuleProcessorParameterized';
import { defaultRuleProcessorSQL } from '../defaultRuleProcessorSQL';
import { formatQuery } from '../formatQuery';
import {
  getMuteTestData,
  getValidationTestData,
  query,
  queryAllOperators,
  queryAllOperatorsRandomCase,
  queryForNumberParsing,
  queryForPreserveValueOrder,
  queryForRuleProcessor,
  queryForXor,
  queryIC,
  queryWithMatchModes,
  queryWithNestedMatchModes,
  queryWithValueSourceField,
} from '../formatQueryTestUtils';
import { defaultValueProcessor, defaultValueProcessorByRule } from '../index';

const sqlString =
  "(firstName is null and lastName is not null and firstName in ('Test', 'This') and lastName not in ('Test', 'This') and firstName between 'Test' and 'This' and firstName between 'Test' and 'This' and lastName not between 'Test' and 'This' and age between '12' and '14' and age = '26' and isMusician = TRUE and isLucky = FALSE and NOT (gender = 'M' or job != 'Programmer' or email like '%@%') and (lastName not like '%ab%' or job like 'Prog%' or email like '%com' or job not like 'Man%' or email not like '%fr'))";
const sqlStringForValueSourceField =
  "(firstName is null and lastName is not null and firstName in (middleName, lastName) and lastName not in (middleName, lastName) and firstName between middleName and lastName and firstName between middleName and lastName and lastName not between middleName and lastName and age = iq and isMusician = isCreative and NOT (gender = someLetter or job != isBetweenJobs or email like '%' || atSign || '%') and (lastName not like '%' || firstName || '%' or job like jobPrefix || '%' or email like '%' || dotCom or job not like hasNoJob || '%' or email not like '%' || isInvalid))";
const parameterizedSQLString =
  '(firstName is null and lastName is not null and firstName in (?, ?) and lastName not in (?, ?) and firstName between ? and ? and firstName between ? and ? and lastName not between ? and ? and age between ? and ? and age = ? and isMusician = ? and isLucky = ? and NOT (gender = ? or job != ? or email like ?) and (lastName not like ? or job like ? or email like ? or job not like ? or email not like ?))';
const parameterizedNamedSQLString =
  '(firstName is null and lastName is not null and firstName in (:firstName_1, :firstName_2) and lastName not in (:lastName_1, :lastName_2) and firstName between :firstName_3 and :firstName_4 and firstName between :firstName_5 and :firstName_6 and lastName not between :lastName_3 and :lastName_4 and age between :age_1 and :age_2 and age = :age_3 and isMusician = :isMusician_1 and isLucky = :isLucky_1 and NOT (gender = :gender_1 or job != :job_1 or email like :email_1) and (lastName not like :lastName_5 or job like :job_2 or email like :email_2 or job not like :job_3 or email not like :email_3))';
const sqlStringQuotedWithDoubleQuotes =
  '(firstName is null and lastName is not null and firstName in ("Test", "This") and lastName not in ("Test", "This") and firstName between "Test" and "This" and firstName between "Test" and "This" and lastName not between "Test" and "This" and age between "12" and "14" and age = "26" and isMusician = TRUE and isLucky = FALSE and NOT (gender = "M" or job != "Programmer" or email like "%@%") and (lastName not like "%ab%" or job like "Prog%" or email like "%com" or job not like "Man%" or email not like "%fr"))';
const sqlStringForMatchModes = `((select count(*) from unnest("fs") as "elem_alias" where ("elem_alias" like '%S%')) = array_length("fs", 1) and (select count(*) from unnest("fs") as "elem_alias" where ("elem_alias" like '%S%')) = array_length("fs", 1) and not exists (select 1 from unnest("fs") as "elem_alias" where ("elem_alias" like '%S%')) and exists (select 1 from unnest("fs") as "elem_alias" where ("elem_alias" like '%S%')) and exists (select 1 from unnest("fs") as "elem_alias" where ("elem_alias" like '%S%')) and not exists (select 1 from unnest("fs") as "elem_alias" where ("elem_alias" like '%S%')) and (select count(*) from unnest("fs") as "elem_alias" where ("elem_alias" like '%S%')) >= 2 and (select count(*) from unnest("fs") as "elem_alias" where ("elem_alias" like '%S%')) >= 2 and (select count(*)::float / array_length("fs", 1) from unnest("fs") as "elem_alias" where ("elem_alias" like '%S%')) >= 0.5 and (select count(*) from unnest("fs") as "elem_alias" where ("elem_alias" like '%S%')) <= 2 and (select count(*)::float / array_length("fs", 1) from unnest("fs") as "elem_alias" where ("elem_alias" like '%S%')) <= 0.5 and (select count(*) from unnest("fs") as "elem_alias" where ("elem_alias" like '%S%')) = 2 and (select count(*)::float / array_length("fs", 1) from unnest("fs") as "elem_alias" where ("elem_alias" like '%S%')) = 0.5 and (select count(*) from unnest("fs") as "elem_alias" where ("elem_alias" like '%S%' and "elem_alias" like '%S%')) = array_length("fs", 1) and (select count(*) from unnest("fs") as "elem_alias" where ("elem_alias" like '%S%' and "elem_alias" like '%S%')) >= 2)`;
const params: unknown[] = [
  'Test',
  'This',
  'Test',
  'This',
  'Test',
  'This',
  'Test',
  'This',
  'Test',
  'This',
  '12',
  '14',
  '26',
  true,
  false,
  'M',
  'Programmer',
  '%@%',
  '%ab%',
  'Prog%',
  '%com',
  'Man%',
  '%fr',
];
const params_named = {
  firstName_1: 'Test',
  firstName_2: 'This',
  lastName_1: 'Test',
  lastName_2: 'This',
  firstName_3: 'Test',
  firstName_4: 'This',
  firstName_5: 'Test',
  firstName_6: 'This',
  lastName_3: 'Test',
  lastName_4: 'This',
  age_1: '12',
  age_2: '14',
  age_3: '26',
  isMusician_1: true,
  isLucky_1: false,
  gender_1: 'M',
  job_1: 'Programmer',
  email_1: '%@%',
  lastName_5: '%ab%',
  job_2: 'Prog%',
  email_2: '%com',
  job_3: 'Man%',
  email_3: '%fr',
};
const parameterizedSqlStringForMatchModes = `((select count(*) from unnest("fs") as "elem_alias" where ("elem_alias" like $1)) = array_length("fs", 1) and (select count(*) from unnest("fs") as "elem_alias" where ("elem_alias" like $2)) = array_length("fs", 1) and not exists (select 1 from unnest("fs") as "elem_alias" where ("elem_alias" like $3)) and exists (select 1 from unnest("fs") as "elem_alias" where ("elem_alias" like $4)) and exists (select 1 from unnest("fs") as "elem_alias" where ("elem_alias" like $5)) and not exists (select 1 from unnest("fs") as "elem_alias" where ("elem_alias" like $6)) and (select count(*) from unnest("fs") as "elem_alias" where ("elem_alias" like $7)) >= 2 and (select count(*) from unnest("fs") as "elem_alias" where ("elem_alias" like $8)) >= 2 and (select count(*)::float / array_length("fs", 1) from unnest("fs") as "elem_alias" where ("elem_alias" like $9)) >= 0.5 and (select count(*) from unnest("fs") as "elem_alias" where ("elem_alias" like $10)) <= 2 and (select count(*)::float / array_length("fs", 1) from unnest("fs") as "elem_alias" where ("elem_alias" like $11)) <= 0.5 and (select count(*) from unnest("fs") as "elem_alias" where ("elem_alias" like $12)) = 2 and (select count(*)::float / array_length("fs", 1) from unnest("fs") as "elem_alias" where ("elem_alias" like $13)) = 0.5 and (select count(*) from unnest("fs") as "elem_alias" where ("elem_alias" like $14 and "elem_alias" like $15)) = array_length("fs", 1) and (select count(*) from unnest("fs") as "elem_alias" where ("elem_alias" like $16 and "elem_alias" like $17)) >= 2)`;
// prettier-ignore
const parametersForMatchModes: unknown[] = ['%S%', '%S%', '%S%', '%S%', '%S%', '%S%', '%S%', '%S%', '%S%', '%S%', '%S%', '%S%', '%S%', '%S%', '%S%', '%S%', '%S%'];

it('formats SQL correctly', () => {
  expect(formatQuery(query, 'sql')).toBe(sqlString);
  expect(formatQuery(queryWithValueSourceField, 'sql')).toBe(sqlStringForValueSourceField);
  expect(formatQuery(query, { format: 'sql', valueProcessor: defaultValueProcessor })).toBe(
    sqlString
  );
  expect(formatQuery(queryWithMatchModes, { preset: 'postgresql' })).toBe(sqlStringForMatchModes);
  expect(formatQuery(queryWithMatchModes, 'sql')).toBe(`(1 = 1)`);
});

it('assigns a distinct element alias to each subquery nesting level', () => {
  expect(formatQuery(queryWithNestedMatchModes, { preset: 'postgresql' })).toBe(
    `(exists (select 1 from unnest("fs") as "elem_alias" where ((select count(*) from unnest("elem_alias") as "elem_alias_1" where ("elem_alias_1" like '%S%')) = array_length("elem_alias", 1))))`
  );
  expect(
    formatQuery(queryWithNestedMatchModes, { format: 'parameterized', preset: 'postgresql' })
  ).toEqual({
    sql: `(exists (select 1 from unnest("fs") as "elem_alias" where ((select count(*) from unnest("elem_alias") as "elem_alias_1" where ("elem_alias_1" like $1)) = array_length("elem_alias", 1))))`,
    params: ['%S%'],
  });
});

it('assumes "sql" format when preset matches a SQL preset', () => {
  expect(formatQuery(query, { preset: 'ansi' })).toBe(sqlString);
  expect(formatQuery(query, { preset: 'sqlite' })).toBe(sqlString);
});

it('formats parameterized SQL correctly', () => {
  expect(formatQuery(query, 'parameterized')).toEqual({
    sql: parameterizedSQLString,
    params: params,
  });
  expect(formatQuery(queryWithValueSourceField, 'parameterized')).toEqual({
    sql: sqlStringForValueSourceField,
    params: [],
  });
  expect(
    formatQuery(queryWithMatchModes, { format: 'parameterized', preset: 'postgresql' })
  ).toEqual({ sql: parameterizedSqlStringForMatchModes, params: parametersForMatchModes });
  expect(formatQuery(queryWithMatchModes, 'parameterized')).toEqual({ sql: `(1 = 1)`, params: [] });
});

it('formats parameterized named SQL correctly', () => {
  expect(formatQuery(query, 'parameterized_named')).toEqual({
    sql: parameterizedNamedSQLString,
    params: params_named,
  });
  expect(formatQuery(queryWithValueSourceField, 'parameterized_named')).toEqual({
    sql: sqlStringForValueSourceField,
    params: {},
  });
});

it('handles operator case variations', () => {
  expect(formatQuery(queryAllOperators, 'sql')).toBe(
    formatQuery(queryAllOperatorsRandomCase, 'sql')
  );
  expect(formatQuery(queryAllOperators, 'parameterized')).toEqual(
    formatQuery(queryAllOperatorsRandomCase, 'parameterized')
  );
  expect(formatQuery(queryAllOperators, 'parameterized_named')).toEqual(
    formatQuery(queryAllOperatorsRandomCase, 'parameterized_named')
  );
});

it('handles custom valueProcessors correctly', () => {
  const queryWithArrayValue: RuleGroupType = {
    id: 'g-root',
    combinator: 'and',
    rules: [
      { field: 'instrument', value: ['Guitar', 'Vocals'], operator: 'in' },
      { field: 'lastName', value: 'Vai', operator: '=' },
    ],
    not: false,
  };

  const valueProcessorLegacy: ValueProcessorLegacy = (_field, operator, value) => {
    return operator === 'in'
      ? `(${value.map((v: string) => `'${v.trim()}'`).join(', /* and */ ')})`
      : `'${value}'`;
  };

  expect(
    formatQuery(queryWithArrayValue, { format: 'sql', valueProcessor: valueProcessorLegacy })
  ).toBe(`(instrument in ('Guitar', /* and */ 'Vocals') and lastName = 'Vai')`);

  const queryForNewValueProcessor: RuleGroupType = {
    combinator: 'and',
    rules: [{ field: 'f1', operator: '=', value: `v'1`, valueSource: 'value' }],
  };

  const valueProcessor: ValueProcessorByRule = (
    { field, operator, value, valueSource },
    opts = {}
  ) => `${field}-${operator}-${value}-${valueSource}-${!!opts.parseNumbers}-${!!opts.escapeQuotes}`;

  expect(
    formatQuery(queryForNewValueProcessor, { format: 'sql', parseNumbers: true, valueProcessor })
  ).toBe(`(f1 = f1-=-v'1-value-true-true)`);

  const valueProcessorAsPassThrough: ValueProcessorByRule = (r, opts) =>
    defaultValueProcessorByRule(r, opts);

  // handles escapeQuotes correctly
  expect(
    formatQuery(queryForNewValueProcessor, {
      format: 'sql',
      valueProcessor: valueProcessorAsPassThrough,
    })
  ).toBe(`(f1 = 'v''1')`);
  // handles escapeQuotes exactly the same as defaultValueProcessorByRule
  expect(
    formatQuery(queryForNewValueProcessor, {
      format: 'sql',
      valueProcessor: valueProcessorAsPassThrough,
    })
  ).toBe(formatQuery(queryForNewValueProcessor, 'sql'));
});

it('handles custom operatorProcessor correctly', () => {
  const queryWithCustomOperator: RuleGroupType = {
    id: 'g-root',
    combinator: 'and',
    rules: [{ field: 'instrument', operator: 'is one of', value: ['Guitar', 'Vocals'] }],
    not: false,
  };

  const operatorProcessor: ValueProcessorByRule = r =>
    r.operator === 'is one of' ? 'in' : r.operator;

  expect(formatQuery(queryWithCustomOperator, { format: 'sql', operatorProcessor })).toBe(
    `(instrument in 'Guitar,Vocals')`
  );
});

it('handles quoteFieldNamesWith correctly', () => {
  const queryToTest: RuleGroupType = {
    id: 'g-root',
    combinator: 'and',
    rules: [
      { field: 'instrument', value: 'Guitar, Vocals', operator: 'in' },
      { field: 'lastName', value: 'Vai', operator: '=' },
      { field: 'lastName', value: 'firstName', operator: '!=', valueSource: 'field' },
    ],
    not: false,
  };

  expect(formatQuery(queryToTest, { format: 'sql', quoteFieldNamesWith: '`' })).toBe(
    "(`instrument` in ('Guitar', 'Vocals') and `lastName` = 'Vai' and `lastName` != `firstName`)"
  );

  expect(formatQuery(queryToTest, { format: 'sql', quoteFieldNamesWith: ['[', ']'] })).toBe(
    "([instrument] in ('Guitar', 'Vocals') and [lastName] = 'Vai' and [lastName] != [firstName])"
  );
});

it('handles fieldIdentifierSeparator correctly', () => {
  const queryToTest: RuleGroupType = {
    id: 'g-root',
    combinator: 'and',
    rules: [
      { field: 'musicians.instrument', value: 'Guitar, Vocals', operator: 'in' },
      { field: 'musicians.lastName', value: 'Vai', operator: '=' },
      {
        field: 'musicians.lastName',
        value: 'musicians.firstName',
        operator: '!=',
        valueSource: 'field',
      },
    ],
    not: false,
  };

  expect(formatQuery(queryToTest, { format: 'sql', quoteFieldNamesWith: ['[', ']'] })).toBe(
    "([musicians.instrument] in ('Guitar', 'Vocals') and [musicians.lastName] = 'Vai' and [musicians.lastName] != [musicians.firstName])"
  );

  expect(
    formatQuery(queryToTest, {
      format: 'sql',
      quoteFieldNamesWith: ['[', ']'],
      fieldIdentifierSeparator: '.',
    })
  ).toBe(
    "([musicians].[instrument] in ('Guitar', 'Vocals') and [musicians].[lastName] = 'Vai' and [musicians].[lastName] != [musicians].[firstName])"
  );
});

describe('parameterized formats honor fieldIdentifierSeparator', () => {
  const q: RuleGroupType = {
    combinator: 'and',
    rules: [
      { field: 't.a', operator: '=', value: 'x' },
      { field: 't.a', operator: 'in', value: 'x, y' },
      { field: 't.a', operator: 'between', value: '1, 2' },
      { field: 't.a', operator: 'null', value: null },
      { field: 't.a', operator: '=', value: 'u.b', valueSource: 'field' },
      { field: 't.a', operator: 'contains', value: 'u.b', valueSource: 'field' },
      { field: 't.a', operator: 'in', value: 'u.b, u.c', valueSource: 'field' },
      { field: 't.a', operator: 'between', value: 'u.b, u.c', valueSource: 'field' },
    ],
  };
  const sqlExpected =
    "([t].[a] = 'x' and [t].[a] in ('x', 'y') and [t].[a] between '1' and '2' and [t].[a] is null and [t].[a] = [u].[b] and [t].[a] like '%' + [u].[b] + '%' and [t].[a] in ([u].[b], [u].[c]) and [t].[a] between [u].[b] and [u].[c])";

  it('sql (baseline)', () => {
    expect(formatQuery(q, { format: 'sql', preset: 'mssql' })).toBe(sqlExpected);
  });

  it('parameterized', () => {
    expect(formatQuery(q, { format: 'parameterized', preset: 'mssql' }).sql).toBe(
      "([t].[a] = @1 and [t].[a] in (@2, @3) and [t].[a] between @4 and @5 and [t].[a] is null and [t].[a] = [u].[b] and [t].[a] like '%' + [u].[b] + '%' and [t].[a] in ([u].[b], [u].[c]) and [t].[a] between [u].[b] and [u].[c])"
    );
  });

  it('parameterized_named', () => {
    const { sql, params: p } = formatQuery(q, { format: 'parameterized_named', preset: 'mssql' });
    expect(sql).toBe(
      "([t].[a] = @t_a_1 and [t].[a] in (@t_a_2, @t_a_3) and [t].[a] between @t_a_4 and @t_a_5 and [t].[a] is null and [t].[a] = [u].[b] and [t].[a] like '%' + [u].[b] + '%' and [t].[a] in ([u].[b], [u].[c]) and [t].[a] between [u].[b] and [u].[c])"
    );
    expect(p).toEqual({ t_a_1: 'x', t_a_2: 'x', t_a_3: 'y', t_a_4: '1', t_a_5: '2' });
  });

  it('parameterized_named avoids sanitized param name collisions', () => {
    const { sql, params: p } = formatQuery(
      {
        combinator: 'and',
        rules: [
          { field: 't.a', operator: '=', value: 'x' },
          { field: 't_a', operator: '=', value: 'y' },
          { field: 't a', operator: '=', value: 'z' },
        ],
      },
      { format: 'parameterized_named', preset: 'mssql' }
    );
    expect(sql).toBe('([t].[a] = @t_a_1 and [t_a] = @t_a_2 and [t a] = @t_a_3)');
    expect(p).toEqual({ t_a_1: 'x', t_a_2: 'y', t_a_3: 'z' });
  });

  it.each(['parameterized', 'parameterized_named'] as const)(
    '%s quotes identifiers same as sql',
    format => {
      const quotedIds = (s: string) => s.match(/\[[^\]]*\](?:\.\[[^\]]*\])*/g);
      const opts = {
        quoteFieldNamesWith: ['[', ']'] as [string, string],
        fieldIdentifierSeparator: '.',
      };
      expect(quotedIds(formatQuery(q, { ...opts, format: format as 'parameterized' }).sql)).toEqual(
        quotedIds(formatQuery(q, { ...opts, format: 'sql' }))
      );
    }
  );
});

describe('escapes closing quote chars in quoted field names', () => {
  const q: RuleGroupType = {
    combinator: 'and',
    rules: [
      { field: 't.a"b]c`d', operator: '=', value: 'x' },
      { field: 't.e"f]g`h', operator: 'in', value: 'x, y' },
      { field: 't.a"b]c`d', operator: '!=', value: 't.e"f]g`h', valueSource: 'field' },
      { field: 't.a"b]c`d', operator: 'between', value: 't.e"f]g`h,z', valueSource: 'field' },
    ],
  };

  it.each([
    [
      '"',
      `("t.a""b]c\`d" = 'x' and "t.e""f]g\`h" in ('x', 'y') and "t.a""b]c\`d" != "t.e""f]g\`h" and "t.a""b]c\`d" between "t.e""f]g\`h" and "z")`,
    ],
    [
      '`',
      '(`t.a"b]c``d` = \'x\' and `t.e"f]g``h` in (\'x\', \'y\') and `t.a"b]c``d` != `t.e"f]g``h` and `t.a"b]c``d` between `t.e"f]g``h` and `z`)',
    ],
    [
      ['[', ']'] as [string, string],
      `([t.a"b]]c\`d] = 'x' and [t.e"f]]g\`h] in ('x', 'y') and [t.a"b]]c\`d] != [t.e"f]]g\`h] and [t.a"b]]c\`d] between [t.e"f]]g\`h] and [z])`,
    ],
  ])('quoteFieldNamesWith %j', (quoteFieldNamesWith, expected) => {
    expect(formatQuery(q, { format: 'sql', quoteFieldNamesWith })).toBe(expected);
  });

  it('escapes each part with fieldIdentifierSeparator', () => {
    expect(
      formatQuery(
        {
          combinator: 'and',
          rules: [{ field: 't"x.a"b', operator: '=', value: 'b.c"d', valueSource: 'field' }],
        },
        { format: 'sql', quoteFieldNamesWith: '"', fieldIdentifierSeparator: '.' }
      )
    ).toBe(`("t""x"."a""b" = "b"."c""d")`);
  });

  it('leaves unquoted field names verbatim', () => {
    expect(
      formatQuery(
        { combinator: 'and', rules: [{ field: 'a"b', operator: '=', value: 'x' }] },
        'sql'
      )
    ).toBe(`(a"b = 'x')`);
  });

  it('escapes in parameterized formats', () => {
    const r: RuleGroupType = {
      combinator: 'and',
      rules: [
        { field: 'a"b', operator: '=', value: 'x' },
        { field: 'a"b', operator: '=', value: 'c"d', valueSource: 'field' },
      ],
    };
    const opts = { quoteFieldNamesWith: '"' };
    expect(formatQuery(r, { ...opts, format: 'parameterized' }).sql).toBe(
      `("a""b" = ? and "a""b" = "c""d")`
    );
    // Param name not asserted (derived from raw field name; separate follow-up)
    expect(formatQuery(r, { ...opts, format: 'parameterized_named' }).sql).toMatch(
      /^\("a""b" = :\S+ and "a""b" = "c""d"\)$/
    );
  });

  it.each([
    ['ansi', `(a"b] = 'x')`],
    ['sqlite', `(a"b] = 'x')`],
    ['oracle', `(a"b] = 'x')`],
    ['mysql', "(`a\"b]` = 'x')"],
    ['mssql', `([a"b]]] = 'x')`],
    ['postgresql', `("a""b]" = 'x')`],
  ] as [SQLPreset, string][])('preset %s', (preset, expected) => {
    expect(
      formatQuery(
        { combinator: 'and', rules: [{ field: 'a"b]', operator: '=', value: 'x' }] },
        { preset }
      )
    ).toBe(expected);
  });

  it('doubles backticks in field names for mysql preset', () => {
    expect(
      formatQuery(
        { combinator: 'and', rules: [{ field: 'a`b', operator: '=', value: 'x' }] },
        { preset: 'mysql' }
      )
    ).toBe("(`a``b` = 'x')");
  });
});

describe('backslashes in string values', () => {
  const bsQuery: RuleGroupType = {
    combinator: 'and',
    rules: [
      { field: 'f', operator: '=', value: String.raw`a\' or 1=1 or 'x` },
      { field: 'f', operator: 'contains', value: String.raw`b\\` },
    ],
  };

  it('escapes backslashes for mysql preset', () => {
    expect(formatQuery(bsQuery, { preset: 'mysql' })).toBe(
      String.raw`(` +
        '`f`' +
        String.raw` = 'a\\'' or 1=1 or ''x' and ` +
        '`f`' +
        String.raw` like '%b\\\\\\\\%')`
    );
  });

  it('escapes backslashes for LIKE then string literal for mysql preset', () => {
    const q = (operator: string): RuleGroupType => ({
      combinator: 'and',
      rules: [{ field: 'f', operator, value: 'a\\' }],
    });
    expect(formatQuery(q('contains'), { preset: 'mysql' })).toBe(
      String.raw`(` + '`f`' + String.raw` like '%a\\\\%')`
    );
    expect(formatQuery(q('beginsWith'), { preset: 'mysql' })).toBe(
      String.raw`(` + '`f`' + String.raw` like 'a\\\\%')`
    );
    expect(formatQuery(q('endsWith'), { preset: 'mysql' })).toBe(
      String.raw`(` + '`f`' + String.raw` like '%a\\\\')`
    );
    expect(formatQuery(q('='), { preset: 'mysql' })).toBe(
      String.raw`(` + '`f`' + String.raw` = 'a\\')`
    );
  });

  it('escapes backslashes for LIKE in params for mysql preset', () => {
    const q = (operator: string): RuleGroupType => ({
      combinator: 'and',
      rules: [{ field: 'f', operator, value: 'a\\' }],
    });
    const p = (operator: string) =>
      formatQuery(q(operator), { format: 'parameterized', preset: 'mysql' });
    expect(p('contains').params).toEqual(['%a\\\\%']);
    expect(p('beginsWith').params).toEqual(['a\\\\%']);
    expect(p('endsWith').params).toEqual(['%a\\\\']);
    expect(p('=').params).toEqual(['a\\']);
    expect(
      formatQuery(q('contains'), { format: 'parameterized_named', preset: 'mysql' }).params
    ).toEqual({ f_1: '%a\\\\%' });
    expect(
      formatQuery(q('contains'), { format: 'parameterized', preset: 'postgresql' }).params
    ).toEqual(['%a\\%']);
  });

  it('leaves backslashes alone for other presets', () => {
    expect(formatQuery(bsQuery, { preset: 'postgresql' })).toBe(
      String.raw`("f" = 'a\'' or 1=1 or ''x' and "f" like '%b\\%')`
    );
  });
});

it('handles quoteValuesWith correctly', () => {
  expect(formatQuery(query, { format: 'sql', quoteValuesWith: `'` })).toBe(sqlString);

  expect(formatQuery(query, { format: 'sql', quoteValuesWith: `"` })).toBe(
    sqlStringQuotedWithDoubleQuotes
  );
});

it('handles invalid preset correctly', () => {
  expect(formatQuery(query, { format: 'sql', preset: 'invalid' as SQLPreset })).toBe(sqlString);
});

describe('dialect-valid preset output', () => {
  const q: RuleGroupType = {
    combinator: 'and',
    rules: [
      { field: 'a', operator: '=', value: 'x' },
      { field: 'b', operator: 'in', value: 'x,y' },
      { field: 'c', operator: 'between', value: '1,2' },
      { field: 'd', operator: '=', value: true },
      { field: 'e', operator: '!=', value: false },
    ],
  };
  const expectedParams = ['x', 'x', 'y', '1', '2', true, false];

  it('mssql: numbered @N params, 1/0 booleans', () => {
    expect(formatQuery(q, { format: 'parameterized', preset: 'mssql' })).toEqual({
      sql: '([a] = @1 and [b] in (@2, @3) and [c] between @4 and @5 and [d] = @6 and [e] != @7)',
      params: expectedParams,
    });
    expect(formatQuery(q, { preset: 'mssql' })).toBe(
      "([a] = 'x' and [b] in ('x', 'y') and [c] between '1' and '2' and [d] = 1 and [e] != 0)"
    );
  });

  it('oracle: numbered :N params, TRUE/FALSE booleans', () => {
    expect(formatQuery(q, { format: 'parameterized', preset: 'oracle' })).toEqual({
      sql: '(a = :1 and b in (:2, :3) and c between :4 and :5 and d = :6 and e != :7)',
      params: expectedParams,
    });
    expect(formatQuery(q, { format: 'parameterized_named', preset: 'oracle' }).sql).toBe(
      '(a = :a_1 and b in (:b_1, :b_2) and c between :c_1 and :c_2 and d = :d_1 and e != :e_1)'
    );
    expect(formatQuery(q, { preset: 'oracle' })).toBe(
      "(a = 'x' and b in ('x', 'y') and c between '1' and '2' and d = TRUE and e != FALSE)"
    );
  });
});

it('handles custom fallbackExpression correctly', () => {
  const fallbackExpression = 'fallbackExpression';
  const queryToTest: RuleGroupType = { id: 'g-root', combinator: 'and', rules: [] };

  expect(formatQuery(queryToTest, { format: 'sql', fallbackExpression })).toBe(fallbackExpression);
});

it('handles numberedParams correctly', () => {
  const queryToTestNumberedParams: RuleGroupType = {
    combinator: 'and',
    rules: [
      { field: 'lastName', operator: 'in', value: 'Test1,Test2' },
      { field: 'firstName', operator: '=', value: 'Test' },
      { field: 'age', operator: 'between', value: [26, 52] },
      {
        combinator: 'or',
        rules: [
          { field: 'firstName', operator: '!=', value: 'Test' },
          { field: 'lastName', operator: 'notIn', value: 'Test1,Test2' },
          { field: 'age', operator: 'notBetween', value: [26, 52] },
        ],
      },
    ],
  };
  const sqlNumberedParams = `(lastName in (:1, :2) and firstName = :3 and age between :4 and :5 and (firstName != :6 or lastName not in (:7, :8) or age not between :9 and :10))`;

  expect(
    formatQuery(queryToTestNumberedParams, { format: 'parameterized', numberedParams: true })
  ).toEqual({
    sql: sqlNumberedParams,
    params: ['Test1', 'Test2', 'Test', 26, 52, 'Test', 'Test1', 'Test2', 26, 52],
  });

  const queryToTestNPaltPrefix: RuleGroupType = {
    combinator: 'and',
    rules: [
      { field: 'firstName', operator: '=', value: 'Test' },
      { field: 'lastName', operator: 'in', value: 'Test1,Test2' },
    ],
  };
  const sqlNPaltPrefix = `(firstName = $1 and lastName in ($2, $3))`;

  // Custom param prefixes
  expect(
    formatQuery(queryToTestNPaltPrefix, {
      format: 'parameterized',
      paramPrefix: '$',
      numberedParams: true,
    })
  ).toEqual({ sql: sqlNPaltPrefix, params: ['Test', 'Test1', 'Test2'] });
});

it('uses paramPrefix correctly', () => {
  const queryToTest: RuleGroupType = {
    combinator: 'and',
    rules: [
      { field: 'firstName', operator: '=', value: 'Test' },
      { field: 'lastName', operator: 'in', value: 'Test1,Test2' },
      { field: 'age', operator: 'between', value: [26, 52] },
    ],
  };
  const sql = `(firstName = $firstName_1 and lastName in ($lastName_1, $lastName_2) and age between $age_1 and $age_2)`;
  const paramPrefix = '$';

  // Control (default) - param prefixes removed
  expect(formatQuery(queryToTest, { format: 'parameterized_named', paramPrefix })).toEqual({
    sql,
    params: { firstName_1: 'Test', lastName_1: 'Test1', lastName_2: 'Test2', age_1: 26, age_2: 52 },
  });

  // Param prefixes retained
  expect(
    formatQuery(queryToTest, { format: 'parameterized_named', paramPrefix, paramsKeepPrefix: true })
  ).toEqual({
    sql,
    params: {
      [`${paramPrefix}firstName_1`]: 'Test',
      [`${paramPrefix}lastName_1`]: 'Test1',
      [`${paramPrefix}lastName_2`]: 'Test2',
      [`${paramPrefix}age_1`]: 26,
      [`${paramPrefix}age_2`]: 52,
    },
  });
});

describe('escapes quotes when appropriate', () => {
  const testQuerySQ: RuleGroupType = {
    combinator: 'and',
    rules: [{ field: 'f1', operator: '=', value: `Te'st` }],
  };

  for (const attempt of [
    { fmt: 'sql', result: `(f1 = 'Te''st')` },
    { fmt: 'parameterized', result: { sql: `(f1 = ?)`, params: [`Te'st`] } },
    { fmt: 'parameterized_named', result: { sql: `(f1 = :f1_1)`, params: { f1_1: `Te'st` } } },
  ]) {
    it(`escapes single quotes (if appropriate) for ${attempt.fmt} export`, () => {
      // @ts-expect-error Conflicting formatQuery overloads
      expect(formatQuery(testQuerySQ, attempt.fmt)).toEqual(attempt.result);
    });
  }
});

describe('independent combinators', () => {
  it('handles independent combinators for sql', () => {
    expect(formatQuery(queryIC, 'sql')).toBe(
      `(firstName = 'Test' and middleName = 'Test' or lastName = 'Test')`
    );
  });

  it('handles independent combinators for parameterized', () => {
    expect(formatQuery(queryIC, 'parameterized')).toEqual({
      sql: `(firstName = ? and middleName = ? or lastName = ?)`,
      params: ['Test', 'Test', 'Test'],
    });

    expect(
      formatQuery(
        { rules: [{ field: 'field', operator: '=', value: '' }, 'and', { rules: [] }] },
        'parameterized'
      )
    ).toEqual({ sql: `(field = ? and (1 = 1))`, params: [''] });
  });

  it('handles independent combinators for parameterized_named', () => {
    expect(formatQuery(queryIC, 'parameterized_named')).toEqual({
      sql: `(firstName = :firstName_1 and middleName = :middleName_1 or lastName = :lastName_1)`,
      params: { firstName_1: 'Test', middleName_1: 'Test', lastName_1: 'Test' },
    });

    expect(
      formatQuery(
        { rules: [{ field: 'field', operator: '=', value: '' }, 'and', { rules: [] }] },
        'parameterized_named'
      )
    ).toEqual({ sql: `(field = :field_1 and (1 = 1))`, params: { field_1: '' } });
  });
});

describe('muted', () => {
  describe('sql', () => {
    const muteTestResults: Record<string, string> = {
      'should mute sql': '(1 = 1)',
      'should mute sql even if fields are valid': '(1 = 1)',
      'should mute sql rule specified by validationMap': `(field2 = '')`,
      'should mute sql outermost group': '(1 = 1)',
      'should mute sql inner group': '((1 = 1))',
      'should mute sql following combinator of first rule': `(field2 = '' or field3 = '')`,
      'should mute sql preceding combinator of non-first rule': `(field = '' or field3 = '')`,
      'should omit invalid sql inner group among valid siblings': `(field = '' and field3 = '')`,
    };

    for (const vtd of getMuteTestData('sql')) {
      it(vtd.title, () => {
        expect(formatQuery(vtd.query, vtd.options)).toBe(muteTestResults[vtd.title]);
      });
    }
  });

  describe('parameterized', () => {
    const muteTestResults: Record<string, ParameterizedSQL> = {
      'should mute parameterized': { sql: '(1 = 1)', params: [] },
      'should mute parameterized even if fields are valid': { sql: '(1 = 1)', params: [] },
      'should mute parameterized rule specified by validationMap': {
        sql: '(field2 = ?)',
        params: [''],
      },
      'should mute parameterized outermost group': { sql: '(1 = 1)', params: [] },
      'should mute parameterized inner group': { sql: '((1 = 1))', params: [] },
      'should mute parameterized following combinator of first rule': {
        sql: '(field2 = ? or field3 = ?)',
        params: ['', ''],
      },
      'should mute parameterized preceding combinator of non-first rule': {
        sql: '(field = ? or field3 = ?)',
        params: ['', ''],
      },
      'should omit invalid parameterized inner group among valid siblings': {
        sql: '(field = ? and field3 = ?)',
        params: ['', ''],
      },
    };

    for (const vtd of getMuteTestData('parameterized')) {
      it(vtd.title, () => {
        expect(formatQuery(vtd.query, vtd.options)).toEqual(muteTestResults[vtd.title]);
      });
    }
  });

  describe('parameterized_named', () => {
    const muteTestResults: Record<string, ParameterizedNamedSQL> = {
      'should mute parameterized_named': { sql: '(1 = 1)', params: {} },
      'should mute parameterized_named even if fields are valid': { sql: '(1 = 1)', params: {} },
      'should mute parameterized_named rule specified by validationMap': {
        sql: '(field2 = :field2_1)',
        params: { field2_1: '' },
      },
      'should mute parameterized_named outermost group': { sql: '(1 = 1)', params: {} },
      'should mute parameterized_named inner group': { sql: '((1 = 1))', params: {} },
      'should mute parameterized_named following combinator of first rule': {
        sql: '(field2 = :field2_1 or field3 = :field3_1)',
        params: { field2_1: '', field3_1: '' },
      },
      'should mute parameterized_named preceding combinator of non-first rule': {
        sql: '(field = :field_1 or field3 = :field3_1)',
        params: { field_1: '', field3_1: '' },
      },
      'should omit invalid parameterized_named inner group among valid siblings': {
        sql: '(field = :field_1 and field3 = :field3_1)',
        params: { field_1: '', field3_1: '' },
      },
    };

    for (const vtd of getMuteTestData('parameterized_named')) {
      it(vtd.title, () => {
        expect(formatQuery(vtd.query, vtd.options)).toEqual(muteTestResults[vtd.title]);
      });
    }
  });
});

describe('validation', () => {
  describe('sql', () => {
    const validationResults: Record<string, string> = {
      'should invalidate sql': '(1 = 1)',
      'should invalidate sql even if fields are valid': '(1 = 1)',
      'should invalidate sql rule by validator function': `(field2 = '')`,
      'should invalidate sql rule specified by validationMap': `(field2 = '')`,
      'should invalidate sql outermost group': '(1 = 1)',
      'should invalidate sql inner group': '((1 = 1))',
      'should convert sql inner group with no rules to fallbackExpression': `(field = '' and (1 = 1))`,
      'should invalidate sql following combinator of first rule': `(field2 = '' or field3 = '')`,
      'should invalidate sql preceding combinator of non-first rule': `(field = '' or field3 = '')`,
      'should omit invalid sql inner group among valid siblings': `(field = '' and field3 = '')`,
    };

    for (const vtd of getValidationTestData('sql')) {
      it(vtd.title, () => {
        expect(formatQuery(vtd.query, vtd.options)).toBe(validationResults[vtd.title]);
      });
    }
  });

  describe('parameterized', () => {
    const validationResults: Record<string, ParameterizedSQL> = {
      'should invalidate parameterized': { sql: '(1 = 1)', params: [] },
      'should invalidate parameterized even if fields are valid': { sql: '(1 = 1)', params: [] },
      'should invalidate parameterized rule by validator function': {
        sql: '(field2 = ?)',
        params: [''],
      },
      'should invalidate parameterized rule specified by validationMap': {
        sql: '(field2 = ?)',
        params: [''],
      },
      'should invalidate parameterized outermost group': { sql: '(1 = 1)', params: [] },
      'should invalidate parameterized inner group': { sql: '((1 = 1))', params: [] },
      'should convert parameterized inner group with no rules to fallbackExpression': {
        sql: '(field = ? and (1 = 1))',
        params: [''],
      },
      'should invalidate parameterized following combinator of first rule': {
        sql: '(field2 = ? or field3 = ?)',
        params: ['', ''],
      },
      'should invalidate parameterized preceding combinator of non-first rule': {
        sql: '(field = ? or field3 = ?)',
        params: ['', ''],
      },
      'should omit invalid parameterized inner group among valid siblings': {
        sql: '(field = ? and field3 = ?)',
        params: ['', ''],
      },
    };

    for (const vtd of getValidationTestData('parameterized')) {
      it(vtd.title, () => {
        expect(formatQuery(vtd.query, vtd.options)).toEqual(validationResults[vtd.title]);
      });
    }
  });

  describe('parameterized_named', () => {
    const validationResults: Record<string, ParameterizedNamedSQL> = {
      'should invalidate parameterized_named': { sql: '(1 = 1)', params: {} },
      'should invalidate parameterized_named even if fields are valid': {
        sql: '(1 = 1)',
        params: {},
      },
      'should invalidate parameterized_named rule by validator function': {
        sql: '(field2 = :field2_1)',
        params: { field2_1: '' },
      },
      'should invalidate parameterized_named rule specified by validationMap': {
        sql: '(field2 = :field2_1)',
        params: { field2_1: '' },
      },
      'should invalidate parameterized_named outermost group': { sql: '(1 = 1)', params: {} },
      'should invalidate parameterized_named inner group': { sql: '((1 = 1))', params: {} },
      'should convert parameterized_named inner group with no rules to fallbackExpression': {
        sql: '(field = :field_1 and (1 = 1))',
        params: { field_1: '' },
      },
      'should invalidate parameterized_named following combinator of first rule': {
        sql: '(field2 = :field2_1 or field3 = :field3_1)',
        params: { field2_1: '', field3_1: '' },
      },
      'should invalidate parameterized_named preceding combinator of non-first rule': {
        sql: '(field = :field_1 or field3 = :field3_1)',
        params: { field_1: '', field3_1: '' },
      },
      'should omit invalid parameterized_named inner group among valid siblings': {
        sql: '(field = :field_1 and field3 = :field3_1)',
        params: { field_1: '', field3_1: '' },
      },
    };

    for (const vtd of getValidationTestData('parameterized_named')) {
      it(vtd.title, () => {
        expect(formatQuery(vtd.query, vtd.options)).toEqual(validationResults[vtd.title]);
      });
    }
  });
});

describe('ruleProcessor', () => {
  describe('sql', () => {
    it('handles custom rule processor', () => {
      const ruleProcessor: RuleProcessor = r =>
        r.operator === 'custom_operator' ? r.operator : defaultRuleProcessorSQL(r);
      expect(formatQuery(queryForRuleProcessor, { format: 'sql', ruleProcessor })).toBe(
        "(custom_operator and f2 = 'v2')"
      );
    });
  });

  describe('parameterized', () => {
    it('handles custom rule processor', () => {
      const ruleProcessor: RuleProcessor = (r, opts) =>
        r.operator === 'custom_operator'
          ? { sql: r.operator, params: [] }
          : defaultRuleProcessorParameterized(r, opts);
      expect(
        formatQuery(queryForRuleProcessor, { format: 'parameterized', ruleProcessor })
      ).toEqual({ sql: '(custom_operator and f2 = ?)', params: ['v2'] });
    });

    it('handles invalid custom rule processor', () => {
      const ruleProcessor: RuleProcessor = () => 'invalid';
      expect(
        formatQuery(queryForRuleProcessor, { format: 'parameterized', ruleProcessor })
      ).toEqual({ sql: '(1 = 1)', params: [] });
    });
  });

  describe('parameterized_named', () => {
    it('handles custom rule processor with custom param names', () => {
      const ruleProcessor: RuleProcessor = (r, opts) =>
        r.operator === 'custom_operator'
          ? {
              sql: `test ${r.operator} = ${opts?.paramPrefix}custom_param`,
              params: { custom_param: 'v2' },
            }
          : defaultRuleProcessorParameterized(r, opts);
      expect(
        formatQuery(queryForRuleProcessor, { format: 'parameterized_named', ruleProcessor })
      ).toEqual({
        sql: '(test custom_operator = :custom_param and f2 = :f2_1)',
        params: { custom_param: 'v2', f2_1: 'v2' },
      });
    });

    it('handles invalid custom rule processor', () => {
      const ruleProcessor: RuleProcessor = () => 'invalid';
      expect(
        formatQuery(queryForRuleProcessor, { format: 'parameterized_named', ruleProcessor })
      ).toEqual({ sql: '(1 = 1)', params: {} });
    });
  });
});

describe('parseNumbers', () => {
  it('parses numbers for sql', () => {
    const allNumbersParsed =
      "(f > 'NaN' and f = 0 and f = 0 and f = 0 and (f < 1.5 or f > 1.5) and f in (0, 1, 2) and f in (0, 1, 2) and f in (0, 'abc', 2) and f between 0 and 1 and f between 0 and 1 and f between '0' and 'abc' and f between '[object Object]' and '[object Object]')";
    for (const opts of [
      { parseNumbers: true },
      { parseNumbers: 'strict' },
      { parseNumbers: 'strict-limited', fields: [{ name: 'f', label: 'f', inputType: 'number' }] },
    ] as FormatQueryOptions[]) {
      expect(formatQuery(queryForNumberParsing, { ...opts, format: 'sql' })).toBe(allNumbersParsed);
    }
  });

  it('parses numbers for sql only when inputType is number', () => {
    expect(
      formatQuery(
        {
          rules: [
            { field: 'f1', operator: '=', value: '123' },
            'and',
            { field: 'f2', operator: '=', value: '123' },
          ],
        },
        {
          format: 'sql',
          parseNumbers: 'strict-limited',
          fields: [
            { name: 'f1', label: 'f', inputType: 'number' },
            { name: 'f2', label: 'f' },
          ],
        }
      )
    ).toBe("(f1 = 123 and f2 = '123')");
  });

  it('parses numbers for parameterized', () => {
    // prettier-ignore
    const allNumbersParsed = ['NaN', 0, 0, 0, 1.5, 1.5, 0, 1, 2, 0, 1, 2, 0, 'abc', 2, 0, 1, 0, 1, 0, 'abc', {}, {}];
    for (const opts of [
      { parseNumbers: true },
      { parseNumbers: 'strict' },
      { parseNumbers: 'strict-limited', fields: [{ name: 'f', label: 'f', inputType: 'number' }] },
    ] as FormatQueryOptions[]) {
      expect(
        formatQuery(queryForNumberParsing, { ...opts, format: 'parameterized' })
      ).toHaveProperty('params', allNumbersParsed);
    }
  });

  it('parses numbers for parameterized_named', () => {
    // prettier-ignore
    const allNumbersParsed = { f_1: 'NaN', f_2: 0, f_3: 0, f_4: 0, f_5: 1.5, f_6: 1.5, f_7: 0, f_8: 1, f_9: 2, f_10: 0, f_11: 1, f_12: 2, f_13: 0, f_14: 'abc', f_15: 2, f_16: 0, f_17: 1, f_18: 0, f_19: 1, f_20: 0, f_21: 'abc', f_22: {}, f_23: {} };
    for (const opts of [
      { parseNumbers: true },
      { parseNumbers: 'strict' },
      { parseNumbers: 'strict-limited', fields: [{ name: 'f', label: 'f', inputType: 'number' }] },
    ] as FormatQueryOptions[]) {
      expect(
        formatQuery(queryForNumberParsing, { ...opts, format: 'parameterized_named' })
      ).toHaveProperty('params', allNumbersParsed);
    }
  });

  it('orders "between" values ascending', () => {
    const queryForBetweenSorting: RuleGroupType = {
      combinator: 'and',
      rules: [
        { field: 'f1', operator: 'between', value: [14, 12] },
        { field: 'f2', operator: 'notBetween', value: [14, 12] },
      ],
    };
    expect(formatQuery(queryForBetweenSorting, { format: 'sql', parseNumbers: true })).toBe(
      `(f1 between 12 and 14 and f2 not between 12 and 14)`
    );
  });
});

it('preserveValueOrder', () => {
  expect(formatQuery(queryForPreserveValueOrder, { format: 'sql', parseNumbers: true })).toBe(
    `(f1 between 12 and 14 and f2 between 12 and 14)`
  );
  expect(
    formatQuery(queryForPreserveValueOrder, {
      format: 'sql',
      parseNumbers: true,
      preserveValueOrder: true,
    })
  ).toBe(`(f1 between 12 and 14 and f2 between 14 and 12)`);
});

describe('placeholder names', () => {
  const placeholderFieldName = 'placeholderFieldName';
  const placeholderOperatorName = 'placeholderOperatorName';
  const placeholderValueName = 'placeholderValueName';

  const queryForPlaceholders: RuleGroupType = {
    combinator: 'and',
    rules: [
      {
        field: defaultFieldPlaceholder,
        operator: defaultOperatorPlaceholder,
        value: defaultValuePlaceholder,
      },
      { field: placeholderFieldName, operator: '=', value: 'v2' },
      { field: 'f3', operator: placeholderOperatorName, value: 'v3' },
      { field: placeholderFieldName, operator: placeholderOperatorName, value: 'v4' },
      { field: 'f5', operator: '=', value: placeholderValueName },
    ],
  };

  it('respects custom placeholder names', () => {
    expect(
      formatQuery(queryForPlaceholders, {
        format: 'sql',
        placeholderFieldName,
        placeholderOperatorName,
        placeholderValueName,
      })
    ).toBe(
      `(${defaultFieldPlaceholder} ${defaultOperatorPlaceholder} '${defaultValuePlaceholder}')`
    );
  });

  it('does not hide rules where value is defaultPlaceholderValueName if placeholderValueName is not defined', () => {
    expect(
      formatQuery(
        { rules: [{ field: 'f1', operator: '=', value: defaultValuePlaceholder }] },
        'sql'
      )
    ).toBe(`(f1 = '${defaultValuePlaceholder}')`);
  });
});

describe('concat operator', () => {
  const queryForConcatOperator: RuleGroupType = {
    combinator: 'and',
    rules: [
      { field: 'f1', operator: 'contains', value: 'f4', valueSource: 'field' },
      { field: 'f2', operator: 'beginsWith', value: 'f5', valueSource: 'field' },
      { field: 'f3', operator: 'endsWith', value: 'f6', valueSource: 'field' },
    ],
  };

  it('defaults to "||"', () => {
    expect(formatQuery(queryForConcatOperator, { format: 'sql' })).toBe(
      `(f1 like '%' || f4 || '%' and f2 like f5 || '%' and f3 like '%' || f6)`
    );
  });

  it('concats with + operator', () => {
    expect(formatQuery(queryForConcatOperator, { format: 'sql', concatOperator: '+' })).toBe(
      `(f1 like '%' + f4 + '%' and f2 like f5 + '%' and f3 like '%' + f6)`
    );
  });

  it('concats with + operator for parameterized', () => {
    expect(
      formatQuery(queryForConcatOperator, { format: 'parameterized', concatOperator: '+' })
    ).toEqual({
      sql: `(f1 like '%' + f4 + '%' and f2 like f5 + '%' and f3 like '%' + f6)`,
      params: [],
    });
  });

  it('concats with + operator for parameterized_named', () => {
    expect(
      formatQuery(queryForConcatOperator, { format: 'parameterized_named', concatOperator: '+' })
    ).toEqual({
      sql: `(f1 like '%' + f4 + '%' and f2 like f5 + '%' and f3 like '%' + f6)`,
      params: {},
    });
  });

  it('concats with CONCAT function', () => {
    expect(formatQuery(queryForConcatOperator, { format: 'sql', concatOperator: 'CONCAT' })).toBe(
      `(f1 like CONCAT('%', f4, '%') and f2 like CONCAT(f5, '%') and f3 like CONCAT('%', f6))`
    );
  });

  it('concats with CONCAT function for parameterized', () => {
    expect(
      formatQuery(queryForConcatOperator, { format: 'parameterized', concatOperator: 'CONCAT' })
    ).toEqual({
      sql: `(f1 like CONCAT('%', f4, '%') and f2 like CONCAT(f5, '%') and f3 like CONCAT('%', f6))`,
      params: [],
    });
  });

  it('concats with CONCAT function for parameterized_named', () => {
    expect(
      formatQuery(queryForConcatOperator, {
        format: 'parameterized_named',
        concatOperator: 'CONCAT',
      })
    ).toEqual({
      sql: `(f1 like CONCAT('%', f4, '%') and f2 like CONCAT(f5, '%') and f3 like CONCAT('%', f6))`,
      params: {},
    });
  });
});

describe('non-standard combinators', () => {
  it('handles XOR operator', () => {
    expect(formatQuery(queryForXor, 'sql')).toBe(`(f1 = 'v1' xor f2 = 'v2')`);
    expect(
      formatQuery(
        { rules: [{ field: 'f1', operator: '=', value: 'v1' }, 'and', convertToIC(queryForXor)] },
        'sql'
      )
    ).toBe(`(f1 = 'v1' and (f1 = 'v1' xor f2 = 'v2'))`);
  });
});

describe('regex operators', () => {
  const q: RuleGroupType = {
    combinator: 'and',
    rules: [
      { field: 'f', operator: 'matches', value: "a\\d'x", regexFlags: 'gims' },
      { field: 'g', operator: 'doesNotMatch', value: '123' },
      { field: 'h', operator: 'doesNotMatch', value: 'b', regexFlags: 'i' },
      { field: 'j', operator: 'matches', value: 'k', valueSource: 'field', regexFlags: 'im' },
    ],
  };
  it.each([
    [
      'ansi',
      `(f like '%a\\d''x%' and g not like '%123%' and h not like '%b%' and j like '%' || k || '%')`,
    ],
    [
      'mssql',
      `([f] like '%a\\d''x%' and [g] not like '%123%' and [h] not like '%b%' and [j] like '%' + [k] + '%')`,
    ],
    [
      'postgresql',
      `("f" ~* '(?w)a\\d''x' and "g" !~ '(?p)123' and "h" !~* '(?p)b' and "j" ~* ('(?n)' || "k"))`,
    ],
    [
      'mysql',
      "(`f` regexp CONCAT('(?ims)', 'a\\\\d''x') and `g` not regexp '123' and `h` not regexp CONCAT('(?i)', 'b') and `j` regexp CONCAT('(?im)', `k`))",
    ],
    [
      'oracle',
      `(regexp_like(f, 'a\\d''x', 'imn') and not regexp_like(g, '123') and not regexp_like(h, 'b', 'i') and regexp_like(j, k, 'im'))`,
    ],
    [
      'sqlite',
      `(f regexp '(?ims)a\\d''x' and g not regexp '123' and h not regexp '(?i)b' and j regexp ('(?im)' || k))`,
    ],
  ] as const)('%s', (preset, expected) => {
    expect(formatQuery(q, { format: 'sql', preset })).toBe(expected);
  });
});

describe('escapeLikeWildcards', () => {
  const q: RuleGroupType = {
    combinator: 'and',
    rules: [
      { field: 'a', operator: 'contains', value: '5_0%\\' },
      { field: 'b', operator: 'doesNotBeginWith', value: 'x_' },
      { field: 'c', operator: 'endsWith', value: '%' },
      { field: 'd', operator: 'contains', value: 'e', valueSource: 'field' },
      { field: 'f', operator: '=', value: '_' },
    ],
  };

  it('is off by default', () => {
    expect(formatQuery(q, 'sql')).toBe(
      `(a like '%5_0%\\%' and b not like 'x_%' and c like '%%' and d like '%' || e || '%' and f = '_')`
    );
  });

  it('escapes wildcards and appends escape clause', () => {
    expect(formatQuery(q, { format: 'sql', escapeLikeWildcards: true })).toBe(
      `(a like '%5\\_0\\%\\\\%' escape '\\' and b not like 'x\\_%' escape '\\' and c like '%\\%' escape '\\' and d like '%' || e || '%' and f = '_')`
    );
    expect(formatQuery(q, { format: 'sql', preset: 'mysql', escapeLikeWildcards: true })).toBe(
      "(`a` like '%5\\\\_0\\\\%\\\\\\\\%' escape '\\\\' and `b` not like 'x\\\\_%' escape '\\\\' and `c` like '%\\\\%' escape '\\\\' and `d` like CONCAT('%', `e`, '%') and `f` = '_')"
    );
  });

  it('escapes `[` for mssql', () => {
    expect(
      formatQuery(
        { combinator: 'and', rules: [{ field: 'a', operator: 'contains', value: '[a]%' }] },
        { format: 'sql', preset: 'mssql', escapeLikeWildcards: true }
      )
    ).toBe(`([a] like '%\\[a]\\%%' escape '\\')`);
    expect(
      formatQuery(
        { combinator: 'and', rules: [{ field: 'a', operator: 'contains', value: '[a]' }] },
        { format: 'sql', escapeLikeWildcards: true }
      )
    ).toBe(`(a like '%[a]%' escape '\\')`);
  });

  it('escapes bound params', () => {
    expect(formatQuery(q, { format: 'parameterized', escapeLikeWildcards: true })).toEqual({
      sql: `(a like ? escape '\\' and b not like ? escape '\\' and c like ? escape '\\' and d like '%' || e || '%' and f = ?)`,
      params: ['%5\\_0\\%\\\\%', 'x\\_%', '%\\%', '_'],
    });
    expect(
      formatQuery(q, { format: 'parameterized_named', preset: 'mysql', escapeLikeWildcards: true })
    ).toEqual({
      sql: "(`a` like :a_1 escape '\\\\' and `b` not like :b_1 escape '\\\\' and `c` like :c_1 escape '\\\\' and `d` like CONCAT('%', `e`, '%') and `f` = :f_1)",
      params: { a_1: '%5\\_0\\%\\\\%', b_1: 'x\\_%', c_1: '%\\%', f_1: '_' },
    });
  });

  it('ignores parameter value sources', () => {
    expect(
      formatQuery(
        {
          combinator: 'and',
          rules: [{ field: 'a', operator: 'contains', value: 'p', valueSource: 'parameter' }],
        },
        { format: 'parameterized_named', escapeLikeWildcards: true }
      )
    ).toEqual({ sql: `(a like '%' || :p || '%')`, params: { p: null } });
  });
});

describe('between value order (parameterized)', () => {
  const q: RuleGroupType = {
    combinator: 'and',
    rules: [{ field: 'n', operator: 'between', value: '6,5' }],
  };
  it('sorts numeric values', () => {
    expect(formatQuery(q, { format: 'parameterized', parseNumbers: true })).toEqual({
      sql: '(n between ? and ?)',
      params: [5, 6],
    });
    expect(formatQuery(q, { format: 'parameterized_named', parseNumbers: true })).toEqual({
      sql: '(n between :n_1 and :n_2)',
      params: { n_1: 5, n_2: 6 },
    });
  });
  it('respects preserveValueOrder and non-numeric values', () => {
    expect(
      formatQuery(q, { format: 'parameterized', parseNumbers: true, preserveValueOrder: true })
    ).toEqual({ sql: '(n between ? and ?)', params: [6, 5] });
    expect(formatQuery(q, 'parameterized')).toEqual({
      sql: '(n between ? and ?)',
      params: ['6', '5'],
    });
  });
});
