import { defineContract, postgres18, postgresDriver } from '@prisma/orm-postgres/contract-builder';
import postgres from '@prisma/orm-postgres/runtime';
import { createSchema, dropSchema, getSharedPgClient, reserveSchema } from '@rqb-dbpool';
import type { RuleGroupType } from '../../../types';
import { convertToIC } from '../../convertQuery';
import type { TestSQLParams } from '../dbqueryTestUtils';
import { dbSetup, dbTests, fields, superUsers } from '../dbqueryTestUtils';
import { formatQuery } from '../formatQuery';

const schema = reserveSchema('prisma_orm_pg');
const superUsersPostgres = superUsers('postgres');

// Defined in code, so there's no emit step
const contract = defineContract(
  { requiredCapabilities: [...postgres18, ...postgresDriver], namespaces: [schema] },
  ({ field, model, type }) => ({
    models: {
      SuperUser: model('SuperUser', {
        namespace: schema,
        fields: {
          firstName: field.column(type.String()),
          lastName: field.column(type.String()),
          enhanced: field.column(type.Boolean()),
          madeUpName: field.column(type.String()),
          nickname: field.column(type.String()),
          powerUpAge: field.column(type.Int()).optional(),
        },
      }).sql({ table: 'superusers' }),
    },
  })
);

const getSuperUser = async () => {
  const db = postgres({ contract, pg: await getSharedPgClient(), verifyContractSignature: false });
  return db.orm[schema].SuperUser;
};

beforeAll(async () => {
  const db = await createSchema(schema);
  await db.exec(dbSetup('postgres', { schema }));
});

afterAll(async () => {
  await dropSchema(schema);
});

const testPrismaORM = ({ query, expectedResult, fqOptions }: TestSQLParams) => {
  test.each(['standard', 'independent combinators'])('%s', async testType => {
    const SuperUser = await getSuperUser();
    const where = formatQuery(testType === 'independent combinators' ? convertToIC(query) : query, {
      fields,
      parseNumbers: 'strict-limited',
      ...fqOptions,
      format: 'prisma_orm',
    });
    const result = await SuperUser.where(where)
      .orderBy(u => u.madeUpName.asc())
      .all();
    expect(result as unknown[]).toEqual(expectedResult);
  });
};

const findNames = async (query: RuleGroupType, options = {}) => {
  const SuperUser = await getSuperUser();
  const where = formatQuery(query, { ...options, format: 'prisma_orm' });
  const result = await SuperUser.where(where)
    .orderBy(u => u.madeUpName.asc())
    .all();
  return result.map(u => u.madeUpName);
};

const allNames = superUsersPostgres.map(u => u.madeUpName);

describe('Prisma ORM 8+', () => {
  // Field-to-field `like` variants are not supported (rule is omitted)
  for (const [name, t] of Object.entries(dbTests(superUsersPostgres)).filter(
    ([k]) => k !== 'f2f contains' && k !== 'f2f beginsWith'
  )) {
    describe(name, () => {
      testPrismaORM(t);
    });
  }

  describe('field-to-field', () => {
    const f2f = (field: string, operator: string, value: unknown): RuleGroupType => ({
      combinator: 'and',
      rules: [{ field, operator, value, valueSource: 'field' }],
    });
    const names = (fn: (u: (typeof superUsersPostgres)[number]) => boolean) =>
      superUsersPostgres.filter(u => fn(u)).map(u => u.madeUpName);

    test('between', async () => {
      const between = names(u => u.lastName >= u.firstName && u.lastName <= u.madeUpName);
      expect(await findNames(f2f('lastName', 'between', ['firstName', 'madeUpName']))).toEqual(
        between
      );
      expect(await findNames(f2f('lastName', 'notBetween', 'firstName,madeUpName'))).toEqual(
        allNames.filter(n => !between.includes(n))
      );
    });

    test('in/notIn', async () => {
      expect(await findNames(f2f('firstName', 'in', ['firstName', 'lastName']))).toEqual(allNames);
      expect(await findNames(f2f('firstName', 'in', ['lastName']))).toEqual([]);
      expect(await findNames(f2f('firstName', 'notIn', 'lastName,nickname'))).toEqual(allNames);
    });
  });

  describe('negation', () => {
    test('root group excludes rows for which the condition is null', async () => {
      expect(
        await findNames({
          not: true,
          combinator: 'and',
          rules: [{ field: 'powerUpAge', operator: '>', value: 15 }],
        })
      ).toEqual(['Spider-Man', 'Superman']);
    });

    test('nested groups', async () => {
      expect(
        await findNames({
          not: true,
          combinator: 'or',
          rules: [
            {
              not: true,
              combinator: 'or',
              rules: [
                { field: 'madeUpName', operator: 'endsWith', value: 'man' },
                { field: 'firstName', operator: '=', value: 'Peter' },
              ],
            },
            { field: 'firstName', operator: '=', value: 'Bruce' },
          ],
        })
      ).toEqual(['Spider-Man', 'Superman']);
    });
  });

  describe('fallbacks', () => {
    const invalidQuery: RuleGroupType = {
      combinator: 'and',
      rules: [
        { field: '~', operator: '=', value: '' },
        { field: 'firstName', operator: 'invalid', value: '' },
        { field: 'powerUpAge', operator: 'between', value: [0] },
        { field: 'madeUpName', operator: 'contains', value: 'nickname', valueSource: 'field' },
        { not: true, combinator: 'or', rules: [{ field: '~', operator: '=', value: '' }] },
      ],
    };

    test('no valid rules matches all rows', async () => {
      expect(await findNames({ combinator: 'and', rules: [] })).toEqual(allNames);
      expect(await findNames(invalidQuery)).toEqual(allNames);
      expect(await findNames(invalidQuery, { validator: () => false })).toEqual(allNames);
    });

    test('negated empty groups match nothing', async () => {
      const empty: RuleGroupType = { not: true, combinator: 'and', rules: [] };
      const rule = { field: 'firstName', operator: '=', value: 'Clark' };
      expect(await findNames(empty)).toEqual([]);
      expect(await findNames({ combinator: 'and', rules: [rule, empty] })).toEqual([]);
      expect(await findNames({ combinator: 'or', rules: [rule, empty] })).toEqual(['Superman']);
    });

    test('no valid rules is refused for bulk writes', async () => {
      const SuperUser = await getSuperUser();
      for (const where of [
        formatQuery(invalidQuery, 'prisma_orm'),
        formatQuery(invalidQuery, { format: 'prisma_orm', validator: () => false }),
      ]) {
        await expect(
          (async () => SuperUser.where(where).updateAll({ nickname: 'x' }))()
        ).rejects.toMatchObject({ code: 'ORM.WHERE_MISSING' });
        await expect((async () => SuperUser.where(where).deleteAll())()).rejects.toMatchObject({
          code: 'ORM.WHERE_MISSING',
        });
      }
      expect(await findNames({ combinator: 'and', rules: [] })).toEqual(allNames);
    });
  });

  test('unknown fields throw', async () => {
    await expect(
      findNames({ combinator: 'and', rules: [{ field: 'nope', operator: '=', value: 1 }] })
    ).rejects.toMatchObject({ code: 'ORM.FIELD_UNKNOWN' });
    await expect(
      findNames({
        combinator: 'and',
        rules: [{ field: 'firstName', operator: '=', value: 'nope', valueSource: 'field' }],
      })
    ).rejects.toMatchObject({ code: 'ORM.FIELD_UNKNOWN' });
  });

  test('escapeLikeWildcards', async () => {
    const query: RuleGroupType = {
      combinator: 'and',
      rules: [{ field: 'madeUpName', operator: 'beginsWith', value: '_at' }],
    };
    expect(await findNames(query)).toEqual(['Batman']);
    expect(await findNames(query, { escapeLikeWildcards: true })).toEqual([]);
  });
});
