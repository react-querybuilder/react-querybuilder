import type { RuleGroupType } from '@react-querybuilder/core';
import { formatQuery } from '@react-querybuilder/core';
import { createSchema, dropSchema, getSharedPGlite, reserveSchema } from '@rqb-dbpool';
import { getOperators } from 'drizzle-orm';
import { date, integer, pgSchema, timestamp } from 'drizzle-orm/pg-core';
import { drizzle } from 'drizzle-orm/pglite';
import { dateLibraryFunctions } from '../dbqueryTestUtils';
import { getDatetimeRuleProcessorDrizzle } from '../getDatetimeRuleProcessorDrizzle';

const schemaName = reserveSchema('dt_drizzle_pg');
const table = pgSchema(schemaName).table('t', {
  id: integer(),
  ds: date().array(),
  ts: timestamp().array(),
});
const fields = [
  { name: 'ds', label: 'ds', datatype: 'date' },
  { name: 'ts', label: 'ts', datatype: 'timestamp' },
];

const originalTZ = process.env.TZ;

beforeAll(async () => {
  const db = await createSchema(schemaName);
  await db.exec(`
    CREATE TABLE "${schemaName}".t (id int, ds date[], ts timestamp[]);
    INSERT INTO "${schemaName}".t VALUES
      (1, '{2020-01-01,2021-01-01}', '{2020-01-01,2021-01-01}'),
      (2, '{2019-01-01}', '{2019-01-01}');
  `);
}, 10_000);

afterEach(() => {
  if (originalTZ === undefined) delete process.env.TZ;
  else process.env.TZ = originalTZ;
});

afterAll(async () => {
  await dropSchema(schemaName);
});

describe.each(dateLibraryFunctions)('subqueries on arrays of dates (%s)', (_libName, apiFns) => {
  describe.each(['UTC', 'Asia/Tokyo', 'America/Los_Angeles'])('%s', tz => {
    test.each([
      ['>', '2020-06-01'],
      ['=', '2021-01-01'],
      ['in', ['2021-01-01']],
      ['in', '2021-01-01,2021-02-01'],
      ['between', ['2021-01-01', '2020-06-01']],
    ])('%s %o', async (operator, value) => {
      process.env.TZ = tz;
      const db = drizzle({ client: await getSharedPGlite() });
      for (const field of ['ds', 'ts']) {
        const query: RuleGroupType = {
          combinator: 'and',
          rules: [
            {
              field,
              operator: '=',
              match: { mode: 'some' },
              value: { combinator: 'and', rules: [{ field: '', operator, value }] },
            },
          ],
        };
        const where = formatQuery(query, {
          format: 'drizzle',
          preset: 'postgresql',
          fields,
          ruleProcessor: getDatetimeRuleProcessorDrizzle(apiFns),
        });
        const result = await db
          .select({ id: table.id })
          .from(table)
          .where(where(table, getOperators()));
        expect(result).toEqual([{ id: 1 }]);
      }
    });
  });
});
