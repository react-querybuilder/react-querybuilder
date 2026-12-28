import { defineContract, postgres18, postgresDriver } from '@prisma/orm-postgres/contract-builder';
import postgres from '@prisma/orm-postgres/runtime';
import type { RuleGroupType } from '@react-querybuilder/core';
import { formatQuery } from '@react-querybuilder/core';
import { createSchema, dropSchema, getSharedPgClient, reserveSchema } from '@rqb-dbpool';
import {
  CREATE_MUSICIANS_TABLE,
  dateLibraryFunctions,
  fields,
  INSERT_MUSICIANS,
  musicians,
  testCases,
} from '../dbqueryTestUtils';
import { getDatetimeRuleProcessorPrismaORM } from '../getDatetimeRuleProcessorPrismaORM';

const schema = reserveSchema('dt_prisma_orm_pg');
const table = `"${schema}".musicians`;

const contract = defineContract(
  { requiredCapabilities: [...postgres18, ...postgresDriver], namespaces: [schema] },
  ({ field, model, type }) => ({
    models: {
      Musician: model('Musician', {
        namespace: schema,
        fields: {
          first_name: field.column(type.String()),
          middle_name: field.column(type.String()).optional(),
          last_name: field.column(type.String()),
          birthdate: field.column(type.Date()),
          created_at: field.column(type.DateTime()),
          updated_at: field.column(type.DateTime({ as: 'string' })),
        },
      }).sql({ table: 'musicians' }),
    },
  })
);

const findMusicians = async (
  query: RuleGroupType,
  apiFns: (typeof dateLibraryFunctions)[number][1]
) => {
  const db = postgres({ contract, pg: await getSharedPgClient(), verifyContractSignature: false });
  const where = formatQuery(query, {
    format: 'prisma_orm',
    fields,
    ruleProcessor: getDatetimeRuleProcessorPrismaORM(apiFns),
  });
  return db.orm[schema].Musician.where(where)
    .orderBy(m => m.last_name.asc())
    .all();
};

beforeAll(async () => {
  const db = await createSchema(schema);
  await db.exec(CREATE_MUSICIANS_TABLE('postgresql', table));
  await db.exec(INSERT_MUSICIANS('postgresql', table));
});

afterAll(async () => {
  await dropSchema(schema);
});

for (const [libName, apiFns] of dateLibraryFunctions) {
  describe(libName, () => {
    for (const [testCaseName, [query, expectation]] of Object.entries(testCases)) {
      test(testCaseName, async () => {
        const result = await findMusicians(query, apiFns);
        // oxlint-disable no-conditional-expect
        if (expectation === 'all') {
          expect(result).toHaveLength(musicians.length);
        } else {
          expect(result).toHaveLength(1);
          expect(result[0].last_name).toBe(expectation);
        }
        // oxlint-enable no-conditional-expect
      });
    }

    // Would be off by one day in some time zones if passed as a `Date`
    test('date-only equality', async () => {
      const result = await findMusicians(
        { combinator: 'and', rules: [{ field: 'birthdate', operator: '=', value: '1960-06-06' }] },
        apiFns
      );
      expect(result.map(m => m.last_name)).toEqual(['Vai']);
    });

    test('string-based timestamp', async () => {
      const result = await findMusicians(
        {
          combinator: 'and',
          rules: [
            { field: 'updated_at', operator: 'between', value: ['1957-01-01', '2957-01-01'] },
          ],
        },
        apiFns
      );
      expect(result).toHaveLength(musicians.length);
    });
  });
}
