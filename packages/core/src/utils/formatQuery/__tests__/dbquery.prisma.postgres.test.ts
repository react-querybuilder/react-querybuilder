import { createSchema, dropSchema, getSharedPrismaAdapter, reserveSchema } from '@rqb-dbpool';
import type { RuleGroupType } from '../../../types';
import type { TestSQLParams } from '../dbqueryTestUtils';
import { CREATE_INDEX, CREATE_TABLE, dbTests, fields, superUsers } from '../dbqueryTestUtils';
import { formatQuery } from '../formatQuery';
// oxlint-disable-next-line ban-ts-comment
// @ts-ignore This only fails before generating the adapter, but we don't care
import { PrismaClient } from '../prisma/generated/prisma-client/client';

const schema = reserveSchema('prisma_pg');
const superUsersPostgres = superUsers('postgres');

const prisma = new PrismaClient({ adapter: await getSharedPrismaAdapter(schema) });

beforeAll(async () => {
  const db = await createSchema(schema);
  await db.exec(`${CREATE_TABLE('postgres', { schema })}; ${CREATE_INDEX({ schema })}`);
  await prisma.superusers.createMany({ data: superUsersPostgres });
});

afterAll(async () => {
  await prisma.$disconnect();
  await dropSchema(schema);
});

const testPrisma = ({ query, expectedResult, fqOptions }: TestSQLParams) => {
  test('sql', async () => {
    const where = formatQuery(query, {
      ...fqOptions,
      format: 'prisma',
      fields,
      parseNumbers: 'strict-limited',
    });
    const queryResult = await prisma.superusers.findMany({ where, orderBy: { madeUpName: 'asc' } });
    expect(queryResult).toEqual(expectedResult);
  });
};

describe('Prisma', () => {
  test('negated empty groups match nothing', async () => {
    const empty = { combinator: 'and', not: true, rules: [] };
    const rule = { field: 'firstName', operator: '=', value: 'Clark' };
    const names = async (query: RuleGroupType) =>
      (await prisma.superusers.findMany({ where: formatQuery(query, 'prisma') })).map(
        (u: { madeUpName: string }) => u.madeUpName
      );
    expect(await names(empty)).toEqual([]);
    expect(await names({ combinator: 'and', rules: [rule, empty] })).toEqual([]);
    expect(await names({ combinator: 'or', rules: [rule, empty] })).toEqual(['Superman']);
    const matchAll = { combinator: 'and', rules: [] };
    const all = await names(matchAll);
    expect(all).toHaveLength(superUsersPostgres.length);
    expect(await names({ combinator: 'or', rules: [rule, matchAll] })).toEqual(all);
    expect(await names({ combinator: 'and', not: true, rules: [matchAll] })).toEqual([]);
    expect(await names({ combinator: 'and', rules: [rule, matchAll] })).toEqual(['Superman']);
  });

  test('negated nested groups', async () => {
    const query: RuleGroupType = {
      combinator: 'and',
      rules: [
        { field: 'madeUpName', operator: 'endsWith', value: 'man' },
        {
          combinator: 'and',
          not: true,
          rules: [{ field: 'firstName', operator: '=', value: 'Clark' }],
        },
      ],
    };
    const result = await prisma.superusers.findMany({
      where: formatQuery(query, 'prisma'),
      orderBy: { madeUpName: 'asc' },
    });
    expect(result.map((u: { madeUpName: string }) => u.madeUpName)).toEqual(
      superUsersPostgres
        .filter(u => u.madeUpName.endsWith('man') && u.firstName !== 'Clark')
        .map(u => u.madeUpName)
        .toSorted()
    );
  });

  test('passes field references through to string operators', async () => {
    const value = prisma.superusers.fields.firstName;
    const where = formatQuery(
      { combinator: 'and', rules: [{ field: 'firstName', operator: 'contains', value }] },
      'prisma'
    );
    expect(where).toStrictEqual({ firstName: { contains: value } });
    await expect(prisma.superusers.findMany({ where })).resolves.toHaveLength(
      superUsersPostgres.length
    );
  });

  // Prisma does not support field-to-field comparisons (returns undefined)
  for (const [name, t] of Object.entries(dbTests(superUsersPostgres)).filter(
    ([k]) => !k.startsWith('f2f ')
  )) {
    describe(name, () => {
      testPrisma(t);
    });
  }
});
