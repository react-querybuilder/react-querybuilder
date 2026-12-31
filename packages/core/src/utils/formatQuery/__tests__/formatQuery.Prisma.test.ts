import type {
  FormatQueryOptions,
  RuleGroupType,
  RuleGroupTypeAny,
  RuleProcessor,
} from '../../../types';
import { defaultRuleProcessorMongoDBQuery } from '../defaultRuleProcessorMongoDBQuery';
import { formatQuery } from '../formatQuery';
import {
  getValidationTestData,
  queryAllOperators,
  queryAllOperatorsRandomCase,
  queryForNumberParsing,
  queryForPreserveValueOrder,
  queryForRuleProcessor,
  queryIC,
  testQueryDQ,
} from '../formatQueryTestUtils';

const expectPrisma = (
  query: RuleGroupTypeAny,
  expectation: unknown,
  fqOptions?: FormatQueryOptions
) => {
  expect(formatQuery(query, { ...fqOptions, format: 'prisma' })).toEqual(expectation);
};

const prismaQuery: RuleGroupType = {
  id: 'g-root',
  combinator: 'and',
  rules: [
    { field: '~', operator: '~', value: 'Placeholder' },
    { field: '~', operator: '=', value: 'Placeholder' },
    { field: 'firstName', operator: '~', value: 'Placeholder' },
    { field: 'invalid', value: '', operator: 'invalid' },
    { field: 'firstName', value: '', operator: 'null' },
    { field: 'lastName', value: '', operator: 'notNull' },
    { field: 'firstName', value: 'Test,This', operator: 'in' },
    { field: 'lastName', value: 'Test,This', operator: 'notIn' },
    { field: 'firstName', value: false, operator: 'in' },
    { field: 'firstName', value: 'Test,This', operator: 'between' },
    { field: 'firstName', value: ['Test', 'This'], operator: 'between' },
    { field: 'lastName', value: 'Test,This', operator: 'notBetween' },
    { field: 'firstName', value: '', operator: 'between' },
    { field: 'firstName', value: false, operator: 'between' },
    { field: 'age', value: '12,14', operator: 'between' },
    { field: 'age', value: '26', operator: '=' },
    { field: 'isMusician', value: true, operator: '=' },
    { field: 'isLucky', value: false, operator: '=' },
    { field: 'email', value: '@', operator: 'contains' },
    { field: 'email', value: 'ab', operator: 'beginsWith' },
    { field: 'email', value: 'com', operator: 'endsWith' },
    { field: 'hello', value: 'com', operator: 'doesNotContain' },
    { field: 'job', value: 'Man', operator: 'doesNotBeginWith' },
    { field: 'job', value: 'ger', operator: 'doesNotEndWith' },
    {
      id: 'g-sub1',
      combinator: 'or',
      rules: [
        { field: 'job', value: 'Sales Executive', operator: '=' },
        { field: 'job', value: [], operator: 'in' },
        { field: 'job', value: ['just one value'], operator: 'between' },
      ],
      not: false,
    },
  ],
  not: false,
};

const prismaQueryExpectation = {
  AND: [
    { firstName: null },
    { lastName: { not: null } },
    { firstName: { in: ['Test', 'This'] } },
    { lastName: { notIn: ['Test', 'This'] } },
    { firstName: { in: [] } },
    { firstName: { gte: 'Test', lte: 'This' } },
    { firstName: { gte: 'Test', lte: 'This' } },
    { OR: [{ lastName: { lt: 'Test' } }, { lastName: { gt: 'This' } }] },
    { age: { gte: '12', lte: '14' } },
    { age: '26' },
    { isMusician: true },
    { isLucky: false },
    { email: { contains: '@' } },
    { email: { startsWith: 'ab' } },
    { email: { endsWith: 'com' } },
    { NOT: { hello: { contains: 'com' } } },
    { NOT: { job: { startsWith: 'Man' } } },
    { NOT: { job: { endsWith: 'ger' } } },
    { OR: [{ job: 'Sales Executive' }, { job: { in: [] } }] },
  ],
};

it('formats to prisma query correctly', () => {
  expectPrisma(prismaQuery, prismaQueryExpectation);
  expectPrisma({ rules: [{ field: 'f', operator: '=', value: 'v', valueSource: 'field' }] }, {});
  expectPrisma(
    { rules: [{ field: 'f', operator: '=', value: { rules: [] }, match: { mode: 'all' } }] },
    {}
  );
  // Test for newline in value and `not` at top level
  expectPrisma(
    {
      not: true,
      combinator: 'and',
      rules: [{ field: 'f1', operator: '=', value: 'value\nwith newline' }],
    },
    { NOT: { f1: 'value\nwith newline' } }
  );
});

it('handles operator case variations', () => {
  expect(formatQuery(queryAllOperators, 'prisma')).toEqual(
    formatQuery(queryAllOperatorsRandomCase, 'prisma')
  );
});

// oxlint-disable-next-line vitest/warn-todo
it.todo(
  'handles custom fallbackExpression correctly'
  // , () => {
  //   // oxlint-disable-next-line typescript/no-explicit-any
  //   const fallbackExpression: any = { fallback: true };
  //   const queryToTest: RuleGroupType = { id: 'g-root', combinator: 'and', rules: [] };
  //   testBoth(queryToTest, fallbackExpression, { fallbackExpression });
  // }
);

it('escapes quotes when appropriate', () => {
  expectPrisma(testQueryDQ, { f1: `Te"st` });
});

it('independent combinators', () => {
  expectPrisma(queryIC, {
    OR: [{ AND: [{ firstName: 'Test' }, { middleName: 'Test' }] }, { lastName: 'Test' }],
  });
});

describe('validation', () => {
  for (const fmt of ['mongodb', 'prisma'] as const) {
    const validationResults: Record<string, unknown> = {
      [`should invalidate ${fmt}`]: {},
      [`should invalidate ${fmt} even if fields are valid`]: {},
      [`should invalidate ${fmt} rule by validator function`]: { field2: '' },
      [`should invalidate ${fmt} rule specified by validationMap`]: { field2: '' },
      [`should invalidate ${fmt} outermost group`]: {},
      [`should invalidate ${fmt} inner group`]: {},
      [`should convert ${fmt} inner group with no rules to fallbackExpression`]: {
        AND: [{ field: '' }, {}],
      },
      [`should invalidate ${fmt} following combinator of first rule`]: {
        OR: [{ field2: '' }, { field3: '' }],
      },
      [`should invalidate ${fmt} preceding combinator of non-first rule`]: {
        OR: [{ field: '' }, { field3: '' }],
      },
    };

    for (const vtd of getValidationTestData(fmt)) {
      if (validationResults[vtd.title] !== undefined) {
        it(vtd.title, () => {
          expectPrisma(vtd.query, validationResults[vtd.title], vtd.options);
        });
      }
    }
  }
});

it('ruleProcessor', () => {
  const ruleProcessor: RuleProcessor = r =>
    r.operator === 'custom_operator' ? { [r.operator]: true } : defaultRuleProcessorMongoDBQuery(r);
  expectPrisma(
    queryForRuleProcessor,
    { AND: [{ custom_operator: true }, { f2: 'v2' }] },
    { ruleProcessor: ruleProcessor }
  );
  expectPrisma(
    queryForRuleProcessor,
    { AND: [{ custom_operator: true }, { f2: 'v2' }] },
    { valueProcessor: ruleProcessor }
  );
});

it('preserveValueOrder', () => {
  expectPrisma(
    queryForPreserveValueOrder,
    { AND: [{ f1: { gte: '12', lte: '14' } }, { f2: { gte: '12', lte: '14' } }] },
    {}
  );
  expectPrisma(
    queryForPreserveValueOrder,
    { AND: [{ f1: { gte: '12', lte: '14' } }, { f2: { gte: '14', lte: '12' } }] },
    { preserveValueOrder: true }
  );
  expectPrisma(
    queryForPreserveValueOrder,
    { AND: [{ f1: { gte: 12, lte: 14 } }, { f2: { gte: 12, lte: 14 } }] },
    { parseNumbers: true }
  );
  expectPrisma(
    queryForPreserveValueOrder,
    { AND: [{ f1: { gte: 12, lte: 14 } }, { f2: { gte: 14, lte: 12 } }] },
    { parseNumbers: true, preserveValueOrder: true }
  );
});

it('parseNumbers', () => {
  const allNumbersParsed = {
    AND: [
      { f: { gt: 'NaN' } },
      { f: 0 },
      { f: 0 },
      { f: 0 },
      { OR: [{ f: { lt: 1.5 } }, { f: { gt: 1.5 } }] },
      { f: { in: [0, 1, 2] } },
      { f: { in: [0, 1, 2] } },
      { f: { in: [0, 'abc', 2] } },
      { f: { gte: 0, lte: 1 } },
      { f: { gte: 0, lte: 1 } },
      { f: { gte: 0, lte: 'abc' } },
      { f: { gte: {}, lte: {} } },
    ],
  };
  for (const opts of [
    { parseNumbers: true },
    { parseNumbers: 'strict' },
    { parseNumbers: 'strict-limited', fields: [{ name: 'f', label: 'f', inputType: 'number' }] },
  ] as FormatQueryOptions[]) {
    expectPrisma(queryForNumberParsing, allNumbersParsed, opts);
  }
  const noNumbersParsed = {
    AND: [
      { f: { gt: 'NaN' } },
      { f: '0' },
      { f: '    0    ' },
      { f: 0 },
      { OR: [{ f: { lt: '1.5' } }, { f: { gt: 1.5 } }] },
      { f: { in: ['0', '1', '2'] } },
      { f: { in: [0, 1, 2] } },
      { f: { in: ['0', 'abc', '2'] } },
      { f: { gte: '0', lte: '1' } },
      { f: { gte: 0, lte: 1 } },
      { f: { gte: '0', lte: 'abc' } },
      { f: { gte: {}, lte: {} } },
    ],
  };
  expectPrisma(queryForNumberParsing, noNumbersParsed, { parseNumbers: false });
});

describe('bigint', () => {
  const bigPos = 9007199254740993n;
  const bigPosPrev = 9007199254740992n;
  const bigNeg = -9007199254740993n;
  const bigNegNext = -9007199254740992n;
  const bigHuge = 10n ** 400n;
  const collectLeaves = (v: unknown): unknown[] =>
    Array.isArray(v)
      ? v.flatMap(collectLeaves)
      : v && typeof v === 'object'
        ? Object.values(v).flatMap(collectLeaves)
        : [v];

  it('preserves bigint values and strict types across operators and parseNumbers modes', () => {
    const cases: [string, unknown, Record<string, unknown>][] = [
      ['=', bigPos, { id: bigPos }],
      ['=', 0n, { id: 0n }],
      ['!=', bigNeg, { id: { not: bigNeg } }],
      ['<', bigPos, { id: { lt: bigPos } }],
      ['<=', bigNeg, { id: { lte: bigNeg } }],
      ['>', 42n, { id: { gt: 42n } }],
      ['>=', bigHuge, { id: { gte: bigHuge } }],
      ['in', [bigPos, bigNeg, 0n], { id: { in: [bigPos, bigNeg, 0n] } }],
      ['notIn', [42n, bigHuge], { id: { notIn: [42n, bigHuge] } }],
      ['between', [bigNeg, bigPos], { id: { gte: bigNeg, lte: bigPos } }],
      ['notBetween', [0n, bigPos], { OR: [{ id: { lt: 0n } }, { id: { gt: bigPos } }] }],
    ];
    const query: RuleGroupType = {
      combinator: 'and',
      rules: cases.map(([operator, value]) => ({ field: 'id', operator, value })),
    };
    const expected = { AND: cases.map(([, , exp]) => exp) };
    const parseModes: FormatQueryOptions[] = [
      {},
      { parseNumbers: false },
      { parseNumbers: true },
      { parseNumbers: 'strict' },
      {
        parseNumbers: 'strict-limited',
        fields: [{ name: 'id', label: 'ID', inputType: 'number' }],
      },
      { parseNumbers: 'strict-limited', fields: [{ name: 'id', label: 'ID', inputType: 'text' }] },
      { parseNumbers: 'enhanced' },
      { parseNumbers: 'native' },
    ];

    for (const opts of parseModes) {
      const result = formatQuery(query, { ...opts, format: 'prisma' });
      expect(result).toStrictEqual(expected);
      expect(collectLeaves(result).every(v => typeof v === 'bigint')).toBe(true);
    }
  });

  it('preserves mixed lists, negated groups, and independent combinators', () => {
    const mixed = [bigPos, bigNeg, 0n, 42, '42', 'abc', null];
    const parsedMixed = [bigPos, bigNeg, 0n, 42, 42, 'abc', null];
    const listModes: [FormatQueryOptions, unknown[]][] = [
      [{}, mixed],
      [{ parseNumbers: false }, mixed],
      [{ parseNumbers: true }, parsedMixed],
    ];
    for (const op of ['in', 'notIn'] as const) {
      const q: RuleGroupType = {
        combinator: 'and',
        rules: [{ field: 'id', operator: op, value: mixed }],
      };
      for (const [opts, expectedVals] of listModes) {
        const res = formatQuery(q, { ...opts, format: 'prisma' });
        expect(res).toStrictEqual({ id: { [op]: expectedVals } });
        expect(res.id[op].map((v: unknown) => typeof v)).toEqual(expectedVals.map(v => typeof v));
      }
    }

    expect(
      formatQuery(
        { not: true, combinator: 'and', rules: [{ field: 'id', operator: '=', value: bigPos }] },
        'prisma'
      )
    ).toStrictEqual({ NOT: { id: bigPos } });
    expect(
      formatQuery(
        {
          rules: [
            { field: 'id', operator: '=', value: bigPos },
            'or',
            { field: 'id', operator: 'in', value: [bigNeg, 0n] },
          ],
        },
        'prisma'
      )
    ).toStrictEqual({ OR: [{ id: bigPos }, { id: { in: [bigNeg, 0n] } }] });
  });

  it('preserves null, numeric string, field ref, and reversed range semantics', () => {
    const controlCases: [string, unknown, unknown, unknown, 'field'?][] = [
      ['=', null, { id: null }, { id: null }],
      ['!=', null, { id: { not: null } }, { id: { not: null } }],
      ['null', '', { id: null }, { id: null }],
      ['notNull', '', { id: { not: null } }, { id: { not: null } }],
      // Current behavior: numeric strings parse to lossy JS numbers; '0/0' stays string
      ['=', '9007199254740993', { id: '9007199254740993' }, { id: 9007199254740992 }],
      ['=', '42', { id: '42' }, { id: 42 }],
      ['=', '0/0', { id: '0/0' }, { id: '0/0' }],
      [
        'in',
        ['9007199254740993', '42', '0/0'],
        { id: { in: ['9007199254740993', '42', '0/0'] } },
        { id: { in: [9007199254740992, 42, '0/0'] } },
      ],
      ['=', 'otherId', {}, {}, 'field'],
    ];
    for (const [operator, value, unparsed, parsed, valueSource] of controlCases) {
      const q: RuleGroupType = {
        combinator: 'and',
        rules: [{ field: 'id', operator, value, valueSource }],
      };
      expect(formatQuery(q, 'prisma')).toStrictEqual(unparsed);
      expect(formatQuery(q, { format: 'prisma', parseNumbers: true })).toStrictEqual(parsed);
    }

    const reversed: RuleGroupType = {
      combinator: 'and',
      rules: [
        { field: 'id', operator: 'between', value: [bigPos, bigPosPrev] },
        { field: 'id', operator: 'notBetween', value: [bigNegNext, bigNeg] },
      ],
    };
    const swapped = {
      AND: [
        { id: { gte: bigPosPrev, lte: bigPos } },
        { OR: [{ id: { lt: bigNeg } }, { id: { gt: bigNegNext } }] },
      ],
    };
    const unswapped = {
      AND: [
        { id: { gte: bigPos, lte: bigPosPrev } },
        { OR: [{ id: { lt: bigNegNext } }, { id: { gt: bigNeg } }] },
      ],
    };
    const rangeModes: [FormatQueryOptions, Record<string, unknown>][] = [
      [{}, swapped],
      [{ preserveValueOrder: true }, unswapped],
      [{ parseNumbers: false }, unswapped],
    ];
    for (const [opts, expected] of rangeModes) {
      expect(formatQuery(reversed, { ...opts, format: 'prisma' })).toStrictEqual(expected);
    }
  });
});
