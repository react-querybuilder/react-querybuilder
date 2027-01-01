import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { reserveModel } from '@rqb-dbmongo';
import type { Model, QueryFilter } from 'mongoose';
import { Schema } from 'mongoose';
import type { DefaultRuleGroupType, ExportFormat } from '../../../types';
import type { AugmentedSuperUser, SuperUser, TestSQLParams } from '../dbqueryTestUtils';
import {
  augmentedSuperUsers,
  dbTests,
  genObjectsMatchQuery,
  genStringsMatchQuery,
  matchModeTests,
  superUsers,
} from '../dbqueryTestUtils';
import { formatQuery } from '../formatQuery';

const regexCases: [string, DefaultRuleGroupType, (u: { madeUpName: string }) => boolean][] = [
  [
    'matches i',
    {
      combinator: 'and',
      rules: [{ field: 'madeUpName', operator: 'matches', value: '^bat|MAN$', regexFlags: 'i' }],
    },
    u => /^bat|MAN$/i.test(u.madeUpName),
  ],
  [
    'doesNotMatch',
    {
      combinator: 'and',
      rules: [{ field: 'madeUpName', operator: 'doesNotMatch', value: 'man$' }],
    },
    u => !u.madeUpName.endsWith('man'),
  ],
];

const cleanProjection = { _id: 0, __v: 0, createdAt: 0, updatedAt: 0 } as const;

const addId = <T extends SuperUser | AugmentedSuperUser>(u: T) =>
  Object.assign(u, { id: u.madeUpName });

const superUsersMongoDB = superUsers('mongodb').map(addId);
const augmentedSuperUsersMongoDB = augmentedSuperUsers('mongodb').map(addId);

interface SuperUserMongoDB extends Omit<SuperUser, 'enhanced' | 'powerUpAge'> {
  id: string;
  enhanced?: boolean | null | undefined;
  powerUpAge?: number | null | undefined;
}
interface AugmentedSuperUserMongoDB extends SuperUserMongoDB {
  nicknames: string[];
  earlyPencilers: {
    firstName: unknown;
    lastName: unknown;
    generationalSuffix?: string | null | undefined;
  }[];
}

let SuperHero: Model<SuperUserMongoDB>;
let AugmentedSuperHero: Model<AugmentedSuperUserMongoDB>;

const superHeroSchema = {
  id: { type: String, required: true },
  firstName: { type: String, required: true },
  lastName: { type: String, required: true },
  enhanced: { type: Boolean },
  madeUpName: { type: String, required: true },
  nickname: { type: String, required: true },
  powerUpAge: { type: Number },
} as const;

const drops: (() => Promise<void>)[] = [];

beforeAll(async () => {
  const sh = await reserveModel('superhero', new Schema<SuperUserMongoDB>(superHeroSchema));
  drops.push(sh.drop);
  SuperHero = sh.model;
  await SuperHero.insertMany(superUsersMongoDB);

  const nestedSchema = {
    firstName: { type: String, required: true },
    lastName: { type: String, required: true },
    generationalSuffix: { type: String },
  } as const;
  const nestedSchemaMongoose = new Schema(nestedSchema, { _id: false });
  const ash = await reserveModel(
    'augmentedsuperhero',
    new Schema<AugmentedSuperUserMongoDB>({
      ...superHeroSchema,
      nicknames: { type: [String], required: true },
      earlyPencilers: { type: [nestedSchemaMongoose], required: true },
    })
  );
  drops.push(ash.drop);
  AugmentedSuperHero = ash.model;
  await AugmentedSuperHero.insertMany(augmentedSuperUsersMongoDB);
}, 30_000);

afterAll(async () => {
  await Promise.all(drops.map(d => d()));
});

describe('MongoDB', () => {
  // Common tests
  describe('common', () => {
    for (const [name, { query, expectedResult, fqOptions }] of Object.entries(
      dbTests(superUsersMongoDB)
    )) {
      for (const avoidFieldsAsKeys of [false, true]) {
        // f2f comparison ops (!=, <) produce aggregation expressions → aggrn mode only
        // f2f string ops (contains, beginsWith) produce $where → query mode only
        if (name === 'f2f !=' || name === 'f2f <') {
          if (!avoidFieldsAsKeys) continue;
        } else if (name === 'f2f contains' || name === 'f2f beginsWith') {
          if (avoidFieldsAsKeys) continue;
        }
        describe(avoidFieldsAsKeys ? 'aggrn' : 'query', () => {
          for (const [format, processorFn] of [
            ['mongodb', (v: string, afak) => JSON.parse(afak ? `{"$expr":${v}}` : v)],
            ['mongodb_query', (v, afak) => (afak ? { $expr: v } : v)],
          ] as [ExportFormat, (v: unknown, afak?: boolean) => QueryFilter<SuperUserMongoDB>][]) {
            describe(format, () => {
              test(
                name,
                async () => {
                  const mongoDbQuery = formatQuery(query, {
                    ...fqOptions,
                    format,
                    context: { avoidFieldsAsKeys },
                  });
                  const queryResult = await SuperHero.find(
                    processorFn(mongoDbQuery, avoidFieldsAsKeys),
                    cleanProjection
                  );
                  expect(queryResult).toMatchObject(expectedResult);
                },
                { retry: 4 }
              );
            });
          }
        });
      }
    }
  });

  describe('regex', () => {
    for (const [name, query, fn] of regexCases) {
      for (const avoidFieldsAsKeys of [false, true]) {
        test(`${name}${avoidFieldsAsKeys ? ' (aggrn)' : ''}`, async () => {
          const q = formatQuery(query, { format: 'mongodb_query', context: { avoidFieldsAsKeys } });
          const queryResult = await SuperHero.find(
            (avoidFieldsAsKeys ? { $expr: q } : q) as QueryFilter<SuperUserMongoDB>,
            cleanProjection
          );
          expect(queryResult).toMatchObject(superUsersMongoDB.filter(u => fn(u)));
        });
      }
    }
  });

  describe('match modes', () => {
    const testMongoDBaugmented = (
      name: string,
      { query, expectedResult, fqOptions }: TestSQLParams
    ) => {
      test(
        name,
        async () => {
          const mongoDbQuery = formatQuery(query, { ...fqOptions, format: 'mongodb_query' });
          // The `cleanProjection` method below only cleans the top-level objects, so nested documents still have `_id`, etc.
          // const queryResult = await AugmentedSuperHero.find(mongoDbQuery, cleanProjection);
          // ...so we do this instead:
          const queryResult = JSON.parse(
            JSON.stringify(
              await AugmentedSuperHero.find(mongoDbQuery, cleanProjection),
              (key, value) => (key.startsWith('_') ? undefined : value)
            )
          );
          expect(queryResult).toMatchObject(expectedResult);
        },
        { retry: 4 }
      );
    };

    const runTest = (
      name: string,
      query: DefaultRuleGroupType,
      filterFn: (u: (typeof augmentedSuperUsersMongoDB)[number]) => boolean
    ) => {
      testMongoDBaugmented(name, {
        query,
        expectedResult: augmentedSuperUsersMongoDB.filter(u => filterFn(u)),
      });
    };

    describe('strings', () => {
      for (const [name, mm, fn] of matchModeTests.strings) {
        runTest(name, genStringsMatchQuery(mm), fn);
      }
    });

    describe('objects', () => {
      for (const [name, mm, fn] of matchModeTests.objects) {
        runTest(name, genObjectsMatchQuery(mm), fn);
      }
    });
  });
});

describe('MongoDB hostile field names ($where)', () => {
  test('bracket-quoted path never returns extra rows', async () => {
    // Unescaped: `this.firstName.includes('')||true||this.firstName.includes(...)` → all rows
    const field = "firstName.includes('')||true||this.firstName";
    const mongoDbQuery = formatQuery(
      {
        combinator: 'and',
        rules: [{ field, operator: 'contains', value: 'lastName', valueSource: 'field' }],
      },
      'mongodb_query'
    );
    // Escaped path is a nonexistent property, so the JS may throw; either way, no rows
    const queryResult = await SuperHero.find(mongoDbQuery as QueryFilter<SuperUserMongoDB>).catch(
      () => []
    );
    expect(queryResult).toHaveLength(0);
  });
});

test('integers outside the safe range', async () => {
  const { model, drop } = await reserveModel('bigints', new Schema({ n: BigInt }));
  try {
    // Native collection (no casting)
    const ns = [9007199254740992n, 9007199254740993n, 9007199254740994n];
    await model.collection.insertMany(ns.map(n => ({ n })));
    const find = async (operator: string, value: unknown) => {
      const filter = formatQuery(
        { combinator: 'and', rules: [{ field: 'n', operator, value }] },
        'mongodb_query'
      );
      const docs = await model.collection.find(filter, { useBigInt64: true }).toArray();
      return docs.map(d => d.n);
    };
    expect(await find('=', ns[1])).toEqual([ns[1]]);
    expect(await find('>', ns[1])).toEqual([ns[2]]);
    expect(await find('in', [1, ns[1]])).toEqual([ns[1]]);
    expect(await find('between', [ns[1], ns[2]])).toEqual([ns[1], ns[2]]);
    expect(await find('<', 2n ** 64n)).toEqual(ns);
  } finally {
    await drop();
  }
});

describe('empty groups', () => {
  const empty: DefaultRuleGroupType = { combinator: 'and', rules: [] };
  const notEmpty: DefaultRuleGroupType = { ...empty, not: true };
  const clark: DefaultRuleGroupType['rules'][number] = {
    field: 'firstName',
    operator: '=',
    value: 'Clark',
  };
  const match = (mode: 'all' | 'none' | 'atLeast', value: DefaultRuleGroupType) =>
    ({
      combinator: 'and',
      rules: [{ field: 'nicknames', operator: '=', match: { mode, threshold: 1 }, value }],
    }) as DefaultRuleGroupType;
  const everyone = augmentedSuperUsersMongoDB.map(u => u.madeUpName).toSorted();

  test.each<[string, DefaultRuleGroupType, string[]]>([
    ['negated', notEmpty, []],
    ['negated (and)', { combinator: 'and', rules: [clark, notEmpty] }, []],
    ['negated (or)', { combinator: 'or', rules: [clark, notEmpty] }, ['Superman']],
    ['all', match('all', empty), everyone],
    ['all (negated)', match('all', notEmpty), []],
    ['atLeast', match('atLeast', empty), everyone],
    ['atLeast (negated)', match('atLeast', notEmpty), []],
    ['none (negated)', match('none', notEmpty), everyone],
  ])('%s', async (_, query, expected) => {
    for (const filter of [
      formatQuery(query, 'mongodb_query'),
      JSON.parse(formatQuery(query, 'mongodb')),
    ]) {
      const results = await AugmentedSuperHero.find(filter);
      expect(results.map(u => u.madeUpName).toSorted()).toEqual(expected);
    }
  });
});
