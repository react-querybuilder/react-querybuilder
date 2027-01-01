/* @vitest-environment node */

import type { RuleGroupType, RuleType } from '@react-querybuilder/core';
import type { FullField } from '@react-querybuilder/core';
import { formatQuery } from '@react-querybuilder/core';
import { dateLibraryFunctions, fields } from '../dbqueryTestUtils';
import { getDatetimeRuleProcessorDrizzle } from '../getDatetimeRuleProcessorDrizzle';
import { getDatetimeRuleProcessorPrisma } from '../getDatetimeRuleProcessorPrisma';
import { getDatetimeRuleProcessorSequelize } from '../getDatetimeRuleProcessorSequelize';
import { getDatetimeRuleProcessorTanStackDB } from '../getDatetimeRuleProcessorTanStackDB';

const apiFns = dateLibraryFunctions.find(([name]) => name === 'Day.js')![1];

// Stubbed operator/ref objects: real driver runtime deps aren't needed because the
// default processors only call these as opaque builders. Each stub echoes its arguments.
const operatorStub = (...args: unknown[]) => args;
const sqlStub = <T>(...x: T[]): T[] => x;
sqlStub.raw = (s: string) => s;

const comparisonQuery: RuleGroupType = {
  combinator: 'and',
  rules: [{ field: 'birthdate', operator: '>', value: '1957-01-01' }],
};
// Reversed operands exercise the chronological-reorder branch.
const betweenQuery: RuleGroupType = {
  combinator: 'and',
  rules: [{ field: 'birthdate', operator: 'between', value: ['1969-01-01', '1957-01-01'] }],
};
const fallbackQuery: RuleGroupType = {
  combinator: 'and',
  rules: [{ field: 'firstName', operator: '=', value: 'Steve' }],
};

const comparisonRule = comparisonQuery.rules[0] as RuleType;
const betweenRule = betweenQuery.rules[0] as RuleType;
const fallbackRule = fallbackQuery.rules[0] as RuleType;

const fieldOf = (name: string) => fields.find(f => f.name === name)! as unknown as FullField;
const firstField = fields[0] as unknown as FullField;

const expectedDate = (s: string) => apiFns.toDate(s);

describe('drizzle', () => {
  // oxlint-disable-next-line typescript/no-explicit-any
  const drizzleOperators: any = {
    and: operatorStub,
    between: operatorStub,
    eq: operatorStub,
    gt: operatorStub,
    gte: operatorStub,
    inArray: operatorStub,
    isNotNull: operatorStub,
    isNull: operatorStub,
    like: operatorStub,
    lt: operatorStub,
    lte: operatorStub,
    ne: operatorStub,
    notBetween: operatorStub,
    notInArray: operatorStub,
    notLike: operatorStub,
    sql: sqlStub,
  };
  const columns = Object.fromEntries(fields.map(f => [f.name, { name: f.name }]));
  const ruleProcessor = getDatetimeRuleProcessorDrizzle(apiFns);
  const context = { columns, drizzleOperators };

  test('converts comparison values to Date objects', () => {
    const where = formatQuery(comparisonQuery, { format: 'drizzle', fields, ruleProcessor });
    // `gt(column, Date)` → [column, Date]
    expect(where(columns as never, drizzleOperators)).toEqual([
      [{ name: 'birthdate' }, expectedDate('1957-01-01')],
    ]);
  });

  test('orders between operands chronologically', () => {
    const where = formatQuery(betweenQuery, { format: 'drizzle', fields, ruleProcessor });
    expect(where(columns as never, drizzleOperators)).toEqual([
      [{ name: 'birthdate' }, expectedDate('1957-01-01'), expectedDate('1969-01-01')],
    ]);
  });

  // drizzle-orm <1 and >=1, respectively
  test.each(['string', 'string date'])('passes strings to "%s" columns', dataType => {
    const stringContext = { columns: { birthdate: { dataType } }, drizzleOperators };
    const fieldData = fieldOf('birthdate');
    expect(ruleProcessor(comparisonRule, { context: stringContext, fieldData })).toEqual([
      { dataType },
      '1957-01-01',
    ]);
    expect(ruleProcessor(betweenRule, { context: stringContext, fieldData })).toEqual([
      { dataType },
      '1957-01-01',
      '1969-01-01',
    ]);
  });

  test('uses UTC ISO strings for string-mode timestamps', () => {
    const stringContext = { columns: { at: { dataType: 'string' } }, drizzleOperators };
    expect(
      ruleProcessor(
        { field: 'at', operator: '=', value: '2024-01-02T03:04:05+01:00' },
        {
          context: stringContext,
          fieldData: { name: 'at', value: 'at', label: 'at', datatype: 'timestamp' },
        }
      )
    ).toEqual([{ dataType: 'string' }, '2024-01-02T02:04:05.000Z']);
  });

  test.each([
    { dataType: 'string', columnType: 'PgTimestampString' },
    { dataType: 'string', columnType: 'MySqlDateTimeString' },
    { dataType: 'string timestamp' },
  ])('converts date-only values for timestamp columns: %o', column => {
    const columnContext = { columns: { at: column }, drizzleOperators };
    for (const datatype of ['date', 'timestamp']) {
      expect(
        ruleProcessor(
          { field: 'at', operator: 'between', value: '2024-01-03,2024-01-02' },
          { context: columnContext, fieldData: { name: 'at', value: 'at', label: 'at', datatype } }
        )
      ).toEqual([column, new Date(2024, 0, 2).toISOString(), new Date(2024, 0, 3).toISOString()]);
    }
  });

  test.each(['beginsWith', 'doesNotContain'])(
    'keeps date-only values for "%s" on timestamp columns',
    operator => {
      const column = { dataType: 'string', columnType: 'PgTimestampString' };
      expect(
        getDatetimeRuleProcessorDrizzle(apiFns)(
          { field: 'at', operator, value: '2024-01-02' },
          {
            context: {
              columns: { at: column },
              drizzleOperators: { ...drizzleOperators, like: operatorStub, notLike: operatorStub },
              isDateField: true,
            },
            fieldData: { name: 'at', value: 'at', label: 'at', datatype: 'timestamp' },
          }
        )
      ).toEqual([column, expect.stringMatching(/^%?2024-01-02%$/)]);
    }
  );

  test('keeps date-only values for timestamp-named columns in subqueries', () => {
    const column = { dataType: 'string', columnType: 'PgTimestampString' };
    expect(
      ruleProcessor(
        { field: 'at', operator: '=', value: '2024-01-02' },
        {
          context: { columns: { at: column }, drizzleOperators, useRawFields: true },
          fieldData: { name: 'at', value: 'at', label: 'at', datatype: 'timestamp' },
        }
      )
    ).toEqual(['at', '2024-01-02']);
  });

  test.each(['date', 'object date'])('splits lists for "%s" columns', dataType => {
    const dateContext = { columns: { birthdate: { dataType } }, drizzleOperators };
    expect(
      ruleProcessor(
        { field: 'birthdate', operator: 'between', value: '1969-01-01,1957-01-01' },
        { context: dateContext, fieldData: fieldOf('birthdate') }
      )
    ).toEqual([{ dataType }, expectedDate('1957-01-01'), expectedDate('1969-01-01')]);
  });

  test('falls back to the default processor for non-date fields', () => {
    expect(ruleProcessor(fallbackRule, { context, fieldData: firstField })).toEqual([
      { name: 'firstName' },
      'Steve',
    ]);
  });
});

describe('sequelize', () => {
  const Op = {
    eq: Symbol('eq'),
    ne: Symbol('ne'),
    lt: Symbol('lt'),
    lte: Symbol('lte'),
    gt: Symbol('gt'),
    gte: Symbol('gte'),
    in: Symbol('in'),
    notIn: Symbol('notIn'),
    between: Symbol('between'),
    notBetween: Symbol('notBetween'),
    is: Symbol('is'),
    not: Symbol('not'),
    like: Symbol('like'),
    notLike: Symbol('notLike'),
    substring: Symbol('substring'),
    startsWith: Symbol('startsWith'),
    endsWith: Symbol('endsWith'),
    col: Symbol('col'),
  };
  const context = { isDateField: true, sequelizeOperators: Op };
  const ruleProcessor = getDatetimeRuleProcessorSequelize(apiFns);
  const fieldData = fieldOf('birthdate');

  test('converts comparison values to Date objects', () => {
    const out = ruleProcessor(comparisonRule, { context, fieldData }) as {
      birthdate: Record<symbol, unknown>;
    };
    expect(out.birthdate[Op.gt]).toEqual(expectedDate('1957-01-01'));
  });

  test('orders between operands chronologically', () => {
    const out = ruleProcessor(betweenRule, { context, fieldData }) as {
      birthdate: Record<symbol, Date[]>;
    };
    expect(out.birthdate[Op.between]).toEqual([
      expectedDate('1957-01-01'),
      expectedDate('1969-01-01'),
    ]);
  });

  test('falls back to the default processor for non-date fields', () => {
    const out = ruleProcessor(fallbackRule, { context, fieldData: firstField }) as {
      firstName: Record<symbol, unknown>;
    };
    expect(out.firstName[Op.eq]).toBe('Steve');
  });
});

describe('tanstack_db', () => {
  // oxlint-disable-next-line typescript/no-explicit-any
  const ops: any = {
    and: operatorStub,
    eq: operatorStub,
    gt: operatorStub,
    gte: operatorStub,
    inArray: operatorStub,
    isNull: operatorStub,
    like: operatorStub,
    lt: operatorStub,
    lte: operatorStub,
    not: operatorStub,
  };
  const refs = { musicians: Object.fromEntries(fields.map(f => [f.name, { col: f.name }])) };
  const context = {
    isDateField: true,
    tanStackDbOperators: ops,
    _tanstackDbRefs: refs,
    _tanstackDbPrimaryRef: 'musicians',
  };
  const ruleProcessor = getDatetimeRuleProcessorTanStackDB(apiFns);
  const fieldData = fieldOf('birthdate');

  test('converts comparison values to Date objects', () => {
    expect(ruleProcessor(comparisonRule, { context, fieldData })).toEqual([
      { col: 'birthdate' },
      expectedDate('1957-01-01'),
    ]);
  });

  test('orders between operands chronologically', () => {
    // between → and(gte(col, first), lte(col, second))
    expect(ruleProcessor(betweenRule, { context, fieldData })).toEqual([
      [{ col: 'birthdate' }, expectedDate('1957-01-01')],
      [{ col: 'birthdate' }, expectedDate('1969-01-01')],
    ]);
  });

  test('falls back to the default processor for non-date fields', () => {
    expect(ruleProcessor(fallbackRule, { context, fieldData: firstField })).toEqual([
      { col: 'firstName' },
      'Steve',
    ]);
  });
});

describe('comma-separated date lists', () => {
  const rule: RuleType = {
    field: 'birthdate',
    operator: 'between',
    value: '1969-01-01,1957-01-01',
  };
  const dates = [expectedDate('1957-01-01'), expectedDate('1969-01-01')];
  const options = { context: { isDateField: true }, fieldData: fieldOf('birthdate') };

  test('prisma', () => {
    expect(getDatetimeRuleProcessorPrisma(apiFns)(rule, options)).toEqual({
      birthdate: { gte: dates[0], lte: dates[1] },
    });
  });

  test('sequelize', () => {
    const between = Symbol('between');
    const out = getDatetimeRuleProcessorSequelize(apiFns)(rule, {
      ...options,
      context: { isDateField: true, sequelizeOperators: { between } },
    }) as { birthdate: Record<symbol, unknown> };
    expect(out.birthdate[between]).toEqual(dates);
  });

  test('tanstack_db', () => {
    const op = (...args: unknown[]) => args;
    expect(
      getDatetimeRuleProcessorTanStackDB(apiFns)(rule, {
        ...options,
        context: {
          isDateField: true,
          tanStackDbOperators: { and: op, gte: op, lte: op },
          _tanstackDbRefs: { t: { birthdate: 'ref' } },
          _tanstackDbPrimaryRef: 't',
        },
      })
    ).toEqual([
      ['ref', dates[0]],
      ['ref', dates[1]],
    ]);
  });
});
