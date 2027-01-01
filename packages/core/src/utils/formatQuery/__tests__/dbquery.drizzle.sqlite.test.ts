import { Database } from 'bun:sqlite';
import { getOperators } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import type { RuleGroupType } from '../../../types';
import { convertToIC } from '../../convertQuery';
import { formatQuery } from '../../formatQuery';
import { dbTestsDrizzle } from '../dbqueryDrizzleTestUtils';
import type { TestSQLParams } from '../dbqueryTestUtils';
import { dbSetup, superUsers } from '../dbqueryTestUtils';

const bunSQLiteDB = new Database();

const columnsSQLite = {
  firstName: text().notNull(),
  lastName: text().notNull(),
  enhanced: integer().notNull(),
  madeUpName: text().notNull(),
  nickname: text().notNull(),
  powerUpAge: integer(),
};

const superusers = sqliteTable('superusers', columnsSQLite);

const drizzleSQLiteDB = drizzle({ schema: { superusers }, client: bunSQLiteDB });

const superUsersSQLite = superUsers('sqlite');

const testSQLite = ({ query, expectedResult, fqOptions }: TestSQLParams) => {
  // The `where` usages below are load-bearing for the `DrizzleWhereCallback` type: passing it to
  // `findMany({ where })` and calling it with real Drizzle operators proves the local stand-in
  // types stay assignable to `drizzle-orm`'s own. Don't "simplify" them away.
  describe.each(['standard', 'independent combinators'])('%s', testType => {
    const queryToTest = testType === 'independent combinators' ? convertToIC(query) : query;
    const where = formatQuery(queryToTest, { ...fqOptions, format: 'drizzle' });
    test('relational queries', async () => {
      const resultRQ = await drizzleSQLiteDB.query.superusers.findMany({ where });
      expect(resultRQ).toEqual(expectedResult);
    });
    test('query builder', async () => {
      const resultQB = await drizzleSQLiteDB
        .select()
        .from(superusers)
        .where(where(superusers, getOperators()));
      expect(resultQB).toEqual(expectedResult);
    });
  });
};

describe('Drizzle (SQLite)', () => {
  beforeAll(() => {
    bunSQLiteDB.run(dbSetup('sqlite'));
  });

  afterAll(() => {
    bunSQLiteDB.close();
  });

  test('negated empty groups match nothing', async () => {
    const empty = { combinator: 'and', not: true, rules: [] };
    const rule = { field: 'firstName', operator: '=', value: 'Clark' };
    const names = async (query: RuleGroupType) =>
      (
        await drizzleSQLiteDB.query.superusers.findMany({ where: formatQuery(query, 'drizzle') })
      ).map(u => u.madeUpName);
    expect(await names(empty)).toEqual([]);
    expect(await names({ combinator: 'and', rules: [rule, empty] })).toEqual([]);
    expect(await names({ combinator: 'or', rules: [rule, empty] })).toEqual(['Superman']);
  });

  // Common tests
  for (const [name, t] of Object.entries(dbTestsDrizzle(superUsersSQLite))) {
    describe(name, () => {
      testSQLite(t);
    });
  }
});
