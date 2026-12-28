import { defineContract, postgres18, postgresDriver } from '@prisma/orm-postgres/contract-builder';
import postgres from '@prisma/orm-postgres/runtime';
import type { FormatQueryOptions, RuleGroupType } from '@react-querybuilder/core';
import { formatQuery } from '@react-querybuilder/core';
import { createSchema, dropSchema, getSharedPgClient, reserveSchema } from '@rqb-dbpool';
import {
  CREATE_PRODUCTS_TABLE,
  exprRule,
  field as f,
  fields,
  fn,
  group,
  INSERT_PRODUCTS,
  testCases,
  value,
} from '../dbqueryTestUtils';
import { expressionRuleProcessorPrismaORM } from '../index';

const schema = reserveSchema('expr_prisma_orm_pg');
const table = `"${schema}".products`;

const contract = defineContract(
  { requiredCapabilities: [...postgres18, ...postgresDriver], namespaces: [schema] },
  ({ field, model, type }) => ({
    models: {
      Product: model('Product', {
        namespace: schema,
        fields: {
          id: field.column(type.Int()).id(),
          name: field.column(type.String()),
          price: field.column(type.Float()),
          qty: field.column(type.Int()),
          discount: field.column(type.Float()),
          rating: field.column(type.Float()).optional(),
        },
      }).sql({ table: 'products' }),
    },
  })
);

const findIds = async (query: RuleGroupType, options: FormatQueryOptions = {}) => {
  const db = postgres({ contract, pg: await getSharedPgClient(), verifyContractSignature: false });
  const where = formatQuery(query, {
    ...options,
    format: 'prisma_orm',
    fields,
    ruleProcessor: expressionRuleProcessorPrismaORM,
  });
  const rows = await db.orm[schema].Product.where(where)
    .orderBy(p => p.id.asc())
    .all();
  return rows.map(r => r.id);
};

beforeAll(async () => {
  const db = await createSchema(schema);
  await db.exec(CREATE_PRODUCTS_TABLE('postgresql', table));
  await db.exec(INSERT_PRODUCTS(table));
});

afterAll(async () => {
  await dropSchema(schema);
});

const num = (v: number | bigint) => value(v, 'number');

const prismaTestCases: typeof testCases = {
  ...testCases,
  // qty * 1.5: 7.5, 4.5, 3, 6, 15
  'integer column with decimal': [
    group(exprRule({ operator: '>' }, { lhs: fn('multiply', f('qty'), num(1.5)), rhs: num(6.5) })),
    [1, 5],
  ],
  'plain decimal compared to integer expression': [
    group(exprRule({ operator: '>', value: 4.5 }, { lhs: fn('add', f('qty'), num(1)) })),
    [1, 4, 5],
  ],
  'literals only': [
    group(exprRule({ field: 'qty', operator: '>=' }, { rhs: fn('add', num(2), num(2n)) })),
    [1, 4, 5],
  ],
  // Same as SQL literals: 5/2=2, 3/2=1, 2/2=1, 4/2=2, 10/2=5
  'integer division': [
    group(exprRule({ operator: '=' }, { lhs: fn('divide', f('qty'), num(2)), rhs: num(2) })),
    [1, 4],
  ],
  'large integer': [
    group(exprRule({ operator: '<' }, { lhs: fn('abs', f('qty')), rhs: num(3_000_000_000) })),
    [1, 2, 3, 4, 5],
  ],
  // 3000000001/2=1500000000
  'large integer division': [
    group(
      exprRule(
        { operator: '=' },
        { lhs: fn('divide', num(3_000_000_001), num(2)), rhs: num(1_500_000_000) }
      )
    ),
    [1, 2, 3, 4, 5],
  ],
  // least(price, qty, 3): 3, 3, 2, 3, 3
  variadic: [
    group(
      exprRule({ operator: '=' }, { lhs: fn('min', f('price'), f('qty'), num(3)), rhs: num(3) })
    ),
    [1, 2, 4, 5],
  ],
  'string match with number': [
    group(exprRule({ operator: 'contains', value: 5 }, { lhs: fn('upper', f('name')) })),
    [],
  ],
  'string match with field': [
    group(
      exprRule(
        { operator: 'beginsWith', value: 'name', valueSource: 'field' },
        { lhs: fn('lower', f('name')) }
      )
    ),
    [5],
  ],
  // Excludes null ratings
  'negated group': [
    {
      not: true,
      ...group(exprRule({ operator: '>' }, { lhs: fn('abs', f('rating')), rhs: num(3) })),
    },
    [5],
  ],
  'no expression': [group({ field: 'name', operator: 'beginsWith', value: 'G' }), [2, 4]],
};

for (const [testCaseName, [query, expectedIds]] of Object.entries(prismaTestCases)) {
  test(testCaseName, async () => {
    expect(await findIds(query)).toEqual(expectedIds);
  });
}

test('wildcards are escaped', async () => {
  const query = group(exprRule({ operator: 'contains', value: '%' }, { lhs: f('name') }));
  expect(await findIds(query)).toEqual([1, 2, 3, 4, 5]);
  expect(await findIds(query, { escapeLikeWildcards: true })).toEqual([]);
});

test('mixed between bounds stay strings', async () => {
  const query = group(exprRule({ operator: 'between', value: ['10', 'zzz'] }, { lhs: f('name') }));
  expect(await findIds(query, { parseNumbers: true })).toEqual([1, 2, 3, 4, 5]);
});

test('unknown field throws', async () => {
  await expect(
    findIds(group(exprRule({ operator: '>' }, { lhs: fn('abs', f('nope')), rhs: num(1) })))
  ).rejects.toMatchObject({ code: 'ORM.FIELD_UNKNOWN' });
});
