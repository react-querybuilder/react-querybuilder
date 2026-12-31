import type {
  FormatQueryOptions,
  RuleGroupType,
  RuleGroupTypeAny,
  RuleProcessor,
} from '../../../types';
import { defaultRuleProcessorMongoDB } from '../defaultRuleProcessorMongoDB';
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
  queryWithMatchModes,
  testQueryDQ,
} from '../formatQueryTestUtils';
import { defaultMongoDBValueProcessor, stringifyFinite, stringifyWithBigInts } from '../index';

// `$regexMatch` w/ non-string input guard (`avoidFieldsAsKeys`)
const guardedRegexMatch = (f: string, regex: unknown, neg = false) => {
  const m = { $regexMatch: { input: `$${f}`, regex } };
  return { $cond: [{ $eq: [{ $type: `$${f}` }, 'string'] }, neg ? { $not: m } : m, neg] };
};

const expectBoth = (
  query: RuleGroupTypeAny,
  expectation: unknown,
  fqOptions?: FormatQueryOptions
) => {
  expectMongoDB(query, expectation, fqOptions);
  expectMongoDBQuery(query, expectation, fqOptions);
};
const expectMongoDB = (
  query: RuleGroupTypeAny,
  expectation: unknown,
  fqOptions?: FormatQueryOptions
) => {
  expect(JSON.parse(formatQuery(query, { ...fqOptions, format: 'mongodb' }))).toEqual(expectation);
};
const expectMongoDBQuery = (
  query: RuleGroupTypeAny,
  expectation: unknown,
  fqOptions?: FormatQueryOptions
) => {
  expect(formatQuery(query, { ...fqOptions, format: 'mongodb_query' })).toEqual(expectation);
};

const mongoQuery: RuleGroupType = {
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
const mongoQueryWithValueSourceField: RuleGroupType = {
  id: 'g-root',
  combinator: 'and',
  rules: [
    { field: 'invalid', operator: 'invalid', value: '', valueSource: 'field' },
    { field: 'firstName', operator: 'null', value: '', valueSource: 'field' },
    { field: 'lastName', operator: 'notNull', value: '', valueSource: 'field' },
    { field: 'firstName', operator: 'in', value: 'middleName,lastName', valueSource: 'field' },
    { field: 'lastName', operator: 'notIn', value: 'middleName,lastName', valueSource: 'field' },
    { field: 'firstName', operator: 'in', value: false, valueSource: 'field' },
    { field: 'firstName', operator: 'between', value: 'middleName,lastName', valueSource: 'field' },
    {
      field: 'firstName',
      operator: 'between',
      value: ['middleName', 'lastName'],
      valueSource: 'field',
    },
    {
      field: 'lastName',
      operator: 'notBetween',
      value: 'middleName,lastName',
      valueSource: 'field',
    },
    { field: 'firstName', operator: 'between', value: '', valueSource: 'field' },
    { field: 'firstName', operator: 'between', value: false, valueSource: 'field' },
    { field: 'age', operator: '=', value: 'iq', valueSource: 'field' },
    { field: 'isMusician', operator: '=', value: 'isCreative', valueSource: 'field' },
    { field: 'email', operator: 'contains', value: 'atSign', valueSource: 'field' },
    { field: 'email', operator: 'beginsWith', value: 'name', valueSource: 'field' },
    { field: 'email', operator: 'endsWith', value: 'dotCom', valueSource: 'field' },
    { field: 'hello', operator: 'doesNotContain', value: 'dotCom', valueSource: 'field' },
    { field: 'job', operator: 'doesNotBeginWith', value: 'noJob', valueSource: 'field' },
    { field: 'job', operator: 'doesNotEndWith', value: 'noJob', valueSource: 'field' },
    {
      id: 'g-sub1',
      combinator: 'or',
      rules: [{ field: 'job', operator: '=', value: 'executiveJobName', valueSource: 'field' }],
      not: false,
    },
  ],
  not: false,
};
const mongoQueryExpectation = {
  $and: [
    { firstName: null },
    { lastName: { $ne: null } },
    { firstName: { $in: ['Test', 'This'] } },
    { lastName: { $nin: ['Test', 'This'] } },
    { firstName: { $in: [] } },
    { firstName: { $gte: 'Test', $lte: 'This' } },
    { firstName: { $gte: 'Test', $lte: 'This' } },
    { $or: [{ lastName: { $lt: 'Test' } }, { lastName: { $gt: 'This' } }] },
    { age: { $gte: 12, $lte: 14 } },
    { age: '26' },
    { isMusician: true },
    { isLucky: false },
    { email: { $regex: '@' } },
    { email: { $regex: '^ab' } },
    { email: { $regex: 'com$' } },
    { hello: { $not: { $regex: 'com' } } },
    { job: { $not: { $regex: '^Man' } } },
    { job: { $not: { $regex: 'ger$' } } },
    { $or: [{ job: 'Sales Executive' }, { job: { $in: [] } }] },
  ],
};
const mongoQueryExpectationForAvoidFieldsAsKeys = {
  $and: [
    { $eq: ['$firstName', null] },
    { $ne: ['$lastName', null] },
    { $in: ['$firstName', ['Test', 'This']] },
    { $not: { $in: ['$lastName', ['Test', 'This']] } },
    { $in: ['$firstName', []] },
    { $and: [{ $gte: ['$firstName', 'Test'] }, { $lte: ['$firstName', 'This'] }] },
    { $and: [{ $gte: ['$firstName', 'Test'] }, { $lte: ['$firstName', 'This'] }] },
    { $or: [{ $lt: ['$lastName', 'Test'] }, { $gt: ['$lastName', 'This'] }] },
    { $and: [{ $gte: ['$age', 12] }, { $lte: ['$age', 14] }] },
    { $eq: ['$age', '26'] },
    { $eq: ['$isMusician', true] },
    { $eq: ['$isLucky', false] },
    guardedRegexMatch('email', '@'),
    guardedRegexMatch('email', '^ab'),
    guardedRegexMatch('email', 'com$'),
    guardedRegexMatch('hello', 'com', true),
    guardedRegexMatch('job', '^Man', true),
    guardedRegexMatch('job', 'ger$', true),
    { $or: [{ $eq: ['$job', 'Sales Executive'] }, { $in: ['$job', []] }] },
  ],
};
const mongoQueryExpectationForValueSourceField = {
  $and: [
    { firstName: null },
    { lastName: { $ne: null } },
    { $where: '[this.middleName,this.lastName].includes(this.firstName)' },
    { $where: '![this.middleName,this.lastName].includes(this.lastName)' },
    { $where: '[].includes(this.firstName)' },
    { $gte: ['$firstName', '$middleName'], $lte: ['$firstName', '$lastName'] },
    { $gte: ['$firstName', '$middleName'], $lte: ['$firstName', '$lastName'] },
    { $or: [{ $lt: ['$lastName', '$middleName'] }, { $gt: ['$lastName', '$lastName'] }] },
    { $eq: ['$age', '$iq'] },
    { $eq: ['$isMusician', '$isCreative'] },
    { $where: 'this.email.includes(this.atSign)' },
    { $where: 'this.email.startsWith(this.name)' },
    { $where: 'this.email.endsWith(this.dotCom)' },
    { $where: '!this.hello.includes(this.dotCom)' },
    { $where: '!this.job.startsWith(this.noJob)' },
    { $where: '!this.job.endsWith(this.noJob)' },
    { $eq: ['$job', '$executiveJobName'] },
  ],
};

const mongoQueryExpectationForMatchModes = {
  $and: [
    {
      $expr: {
        $eq: [
          {
            $size: {
              $ifNull: [
                {
                  $filter: {
                    as: 'item',
                    cond: { $and: [guardedRegexMatch('$item', 'S')] },
                    input: '$fs',
                  },
                },
                [],
              ],
            },
          },
          { $size: { $ifNull: ['$fs', []] } },
        ],
      },
    },
    {
      $expr: {
        $eq: [
          {
            $size: {
              $ifNull: [
                {
                  $filter: {
                    as: 'item',
                    cond: { $and: [guardedRegexMatch('$item.fv', 'S')] },
                    input: '$fs',
                  },
                },
                [],
              ],
            },
          },
          { $size: { $ifNull: ['$fs', []] } },
        ],
      },
    },
    { $nor: [{ fs: { $regex: 'S' } }] },
    { fs: { $regex: 'S' } },
    { fs: { $regex: 'S' } },
    { $nor: [{ fs: { $regex: 'S' } }] },
    {
      $expr: {
        $gte: [
          {
            $size: {
              $ifNull: [
                {
                  $filter: {
                    as: 'item',
                    cond: { $and: [guardedRegexMatch('$item', 'S')] },
                    input: '$fs',
                  },
                },
                [],
              ],
            },
          },
          2,
        ],
      },
    },
    {
      $expr: {
        $gte: [
          {
            $size: {
              $ifNull: [
                {
                  $filter: {
                    as: 'item',
                    cond: { $and: [guardedRegexMatch('$item.fv', 'S')] },
                    input: '$fs',
                  },
                },
                [],
              ],
            },
          },
          2,
        ],
      },
    },
    {
      $expr: {
        $gte: [
          {
            $size: {
              $ifNull: [
                {
                  $filter: {
                    as: 'item',
                    cond: { $and: [guardedRegexMatch('$item', 'S')] },
                    input: '$fs',
                  },
                },
                [],
              ],
            },
          },
          { $multiply: [{ $size: { $ifNull: ['$fs', []] } }, 0.5] },
        ],
      },
    },
    {
      $expr: {
        $lte: [
          {
            $size: {
              $ifNull: [
                {
                  $filter: {
                    as: 'item',
                    cond: { $and: [guardedRegexMatch('$item', 'S')] },
                    input: '$fs',
                  },
                },
                [],
              ],
            },
          },
          2,
        ],
      },
    },
    {
      $expr: {
        $lte: [
          {
            $size: {
              $ifNull: [
                {
                  $filter: {
                    as: 'item',
                    cond: { $and: [guardedRegexMatch('$item', 'S')] },
                    input: '$fs',
                  },
                },
                [],
              ],
            },
          },
          { $multiply: [{ $size: { $ifNull: ['$fs', []] } }, 0.5] },
        ],
      },
    },
    {
      $expr: {
        $eq: [
          {
            $size: {
              $ifNull: [
                {
                  $filter: {
                    as: 'item',
                    cond: { $and: [guardedRegexMatch('$item', 'S')] },
                    input: '$fs',
                  },
                },
                [],
              ],
            },
          },
          2,
        ],
      },
    },
    {
      $expr: {
        $eq: [
          {
            $size: {
              $ifNull: [
                {
                  $filter: {
                    as: 'item',
                    cond: { $and: [guardedRegexMatch('$item', 'S')] },
                    input: '$fs',
                  },
                },
                [],
              ],
            },
          },
          { $multiply: [{ $size: { $ifNull: ['$fs', []] } }, 0.5] },
        ],
      },
    },
    {
      $expr: {
        $eq: [
          {
            $size: {
              $ifNull: [
                {
                  $filter: {
                    as: 'item',
                    cond: {
                      $and: [
                        {
                          $and: [guardedRegexMatch('$item', 'S'), guardedRegexMatch('$item', 'S')],
                        },
                      ],
                    },
                    input: '$fs',
                  },
                },
                [],
              ],
            },
          },
          { $size: { $ifNull: ['$fs', []] } },
        ],
      },
    },
    {
      $expr: {
        $gte: [
          {
            $size: {
              $ifNull: [
                {
                  $filter: {
                    as: 'item',
                    cond: {
                      $and: [
                        {
                          $and: [guardedRegexMatch('$item', 'S'), guardedRegexMatch('$item', 'S')],
                        },
                      ],
                    },
                    input: '$fs',
                  },
                },
                [],
              ],
            },
          },
          2,
        ],
      },
    },
  ],
};

it('formats to mongo query correctly', () => {
  expectBoth(mongoQuery, mongoQueryExpectation);
  expectBoth(mongoQuery, mongoQueryExpectationForAvoidFieldsAsKeys, {
    context: { avoidFieldsAsKeys: true },
  });
  expectBoth(mongoQueryWithValueSourceField, mongoQueryExpectationForValueSourceField);
  // Test for newline in value
  expectBoth(
    { combinator: 'and', rules: [{ field: 'f1', operator: '=', value: 'value\nwith newline' }] },
    { f1: 'value\nwith newline' }
  );
  expectMongoDB(mongoQueryWithValueSourceField, mongoQueryExpectationForValueSourceField, {
    format: 'mongodb',
    valueProcessor: defaultMongoDBValueProcessor,
  });
  // Test for `not` at top level
  expectBoth(
    { not: true, combinator: 'and', rules: [{ field: 'f1', operator: '=', value: 'v1' }] },
    { $nor: [{ f1: 'v1' }] }
  );
  // Test for `not` at top level with multiple rules — exercises the multi-rule $and branch
  expectBoth(
    {
      not: true,
      combinator: 'and',
      rules: [
        { field: 'f1', operator: '=', value: 'v1' },
        { field: 'f2', operator: '=', value: 'v2' },
      ],
    },
    { $nor: [{ $and: [{ f1: 'v1' }, { f2: 'v2' }] }] }
  );
  // Test for `not` at nested group level
  expectBoth(
    {
      combinator: 'and',
      rules: [
        {
          not: true,
          combinator: 'or',
          rules: [
            { field: 'f1', operator: '=', value: 'v1' },
            { field: 'f2', operator: '=', value: 'v2' },
          ],
        },
      ],
    },
    { $and: [{ $nor: [{ $or: [{ f1: 'v1' }, { f2: 'v2' }] }] }] }
  );
  // Test for double negation — `not: true` inside a `not: true` group
  // The outer $and wrapper appears because hasChildRules=true prevents the single-item shortcut
  expectBoth(
    {
      not: true,
      combinator: 'and',
      rules: [
        {
          not: true,
          combinator: 'or',
          rules: [
            { field: 'f1', operator: '=', value: 'v1' },
            { field: 'f2', operator: '=', value: 'v2' },
          ],
        },
      ],
    },
    { $nor: [{ $and: [{ $nor: [{ $or: [{ f1: 'v1' }, { f2: 'v2' }] }] }] }] }
  );
  // In expression context (inExpressionContext: true), `$not` must still be used instead of `$nor`
  expectMongoDBQuery(
    { not: true, combinator: 'and', rules: [{ field: 'f1', operator: '=', value: 'v1' }] },
    { $not: { $eq: ['$f1', 'v1'] } },
    { context: { avoidFieldsAsKeys: true, inExpressionContext: true } }
  );
  // End-to-end: match mode `all` with `not: true` inside the value's rule group.
  // Validates that `$not` is used inside $filter.cond (expression context) while
  // `$nor` would be used for the same group in query-predicate context.
  expectMongoDBQuery(
    {
      combinator: 'and',
      rules: [
        {
          field: 'fs',
          operator: '=',
          value: {
            combinator: 'and',
            not: true,
            rules: [{ field: '', operator: 'contains', value: 'S' }],
          },
          match: { mode: 'all' },
        },
      ],
    },
    {
      $expr: {
        $eq: [
          {
            $size: {
              $ifNull: [
                {
                  $filter: {
                    input: '$fs',
                    as: 'item',
                    cond: { $and: [{ $not: guardedRegexMatch('$item', 'S') }] },
                  },
                },
                [],
              ],
            },
          },
          { $size: { $ifNull: ['$fs', []] } },
        ],
      },
    }
  );
  expectBoth(queryWithMatchModes, mongoQueryExpectationForMatchModes);
  // Just a coverage thing here:
  expectBoth(
    {
      combinator: 'and',
      rules: [
        {
          field: 'fs',
          operator: '=',
          value: { combinator: 'and', rules: [{ field: '', operator: '>=', value: 12 }] },
          match: { mode: 'all' },
        },
      ],
    },
    {
      $expr: {
        $eq: [
          {
            $size: {
              $ifNull: [
                {
                  $filter: {
                    as: 'item',
                    cond: {
                      $and: [{ $and: [{ $ne: ['$$item', null] }, { $gte: ['$$item', 12] }] }],
                    },
                    input: '$fs',
                  },
                },
                [],
              ],
            },
          },
          { $size: { $ifNull: ['$fs', []] } },
        ],
      },
    }
  );
});

it('handles operator case variations', () => {
  expect(formatQuery(queryAllOperators, 'mongodb_query')).toEqual(
    formatQuery(queryAllOperatorsRandomCase, 'mongodb_query')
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
  expectBoth(testQueryDQ, { f1: `Te"st` });
});

it('escapes regex metacharacters in string-match values', () => {
  const q: RuleGroupType = {
    combinator: 'and',
    rules: [
      { field: 'f', operator: 'contains', value: 'a.b' },
      { field: 'f', operator: 'beginsWith', value: '(x|y)' },
      { field: 'f', operator: 'doesNotEndWith', value: '1+1' },
    ],
  };
  expect(formatQuery(q, 'mongodb_query')).toEqual({
    $and: [
      { f: { $regex: String.raw`a\.b` } },
      { f: { $regex: String.raw`^\(x\|y\)` } },
      { f: { $not: { $regex: String.raw`1\+1$` } } },
    ],
  });
  expect(formatQuery(q, { format: 'mongodb_query', context: { avoidFieldsAsKeys: true } })).toEqual(
    {
      $and: [
        guardedRegexMatch('f', String.raw`a\.b`),
        guardedRegexMatch('f', String.raw`^\(x\|y\)`),
        guardedRegexMatch('f', String.raw`1\+1$`, true),
      ],
    }
  );
});

it('independent combinators', () => {
  expectBoth(queryIC, {
    $or: [{ $and: [{ firstName: 'Test' }, { middleName: 'Test' }] }, { lastName: 'Test' }],
  });
});

describe('validation', () => {
  for (const fmt of ['mongodb', 'mongodb_query'] as const) {
    const validationResults: Record<string, unknown> = {
      [`should invalidate ${fmt}`]: { $and: [{ $expr: true }] },
      [`should invalidate ${fmt} even if fields are valid`]: { $and: [{ $expr: true }] },
      [`should invalidate ${fmt} rule by validator function`]: { field2: '' },
      [`should invalidate ${fmt} rule specified by validationMap`]: { field2: '' },
      [`should invalidate ${fmt} outermost group`]: { $and: [{ $expr: true }] },
      [`should invalidate ${fmt} inner group`]: { $and: [{ $expr: true }] },
      [`should convert ${fmt} inner group with no rules to fallbackExpression`]: {
        $and: [{ field: '' }, { $and: [{ $expr: true }] }],
      },
      [`should invalidate ${fmt} following combinator of first rule`]: {
        $or: [{ field2: '' }, { field3: '' }],
      },
      [`should invalidate ${fmt} preceding combinator of non-first rule`]: {
        $or: [{ field: '' }, { field3: '' }],
      },
    };

    for (const vtd of getValidationTestData(fmt)) {
      if (validationResults[vtd.title] !== undefined) {
        if (fmt === 'mongodb') {
          it(vtd.title, () => {
            expectMongoDB(vtd.query, validationResults[vtd.title], vtd.options);
          });
        } else {
          it(vtd.title, () => {
            expectMongoDBQuery(vtd.query, validationResults[vtd.title], vtd.options);
          });
        }
      }
    }
  }
});

it('ruleProcessor', () => {
  const ruleProcessor: RuleProcessor = r =>
    r.operator === 'custom_operator' ? `{"${r.operator}":true}` : defaultRuleProcessorMongoDB(r);
  expectMongoDB(
    queryForRuleProcessor,
    { $and: [{ custom_operator: true }, { f2: 'v2' }] },
    { ruleProcessor }
  );
  expectMongoDB(
    queryForRuleProcessor,
    { $and: [{ custom_operator: true }, { f2: 'v2' }] },
    { valueProcessor: ruleProcessor }
  );

  const ruleProcessorMDBQuery: RuleProcessor = r =>
    r.operator === 'custom_operator' ? { [r.operator]: true } : defaultRuleProcessorMongoDBQuery(r);
  expectMongoDBQuery(
    queryForRuleProcessor,
    { $and: [{ custom_operator: true }, { f2: 'v2' }] },
    { ruleProcessor: ruleProcessorMDBQuery }
  );
  expectMongoDBQuery(
    queryForRuleProcessor,
    { $and: [{ custom_operator: true }, { f2: 'v2' }] },
    { valueProcessor: ruleProcessorMDBQuery }
  );
});

it('preserveValueOrder', () => {
  expectMongoDB(
    queryForPreserveValueOrder,
    { $and: [{ f1: { $gte: 12, $lte: 14 } }, { f2: { $gte: 12, $lte: 14 } }] },
    {}
  );
  expectMongoDB(
    queryForPreserveValueOrder,
    { $and: [{ f1: { $gte: 12, $lte: 14 } }, { f2: { $gte: 14, $lte: 12 } }] },
    { preserveValueOrder: true }
  );
});

it('parseNumbers', () => {
  const allNumbersParsed = {
    $and: [
      { f: { $gt: 'NaN' } },
      { f: 0 },
      { f: 0 },
      { f: 0 },
      { $or: [{ f: { $lt: 1.5 } }, { f: { $gt: 1.5 } }] },
      { f: { $in: [0, 1, 2] } },
      { f: { $in: [0, 1, 2] } },
      { f: { $in: [0, 'abc', 2] } },
      { f: { $gte: 0, $lte: 1 } },
      { f: { $gte: 0, $lte: 1 } },
      { f: { $gte: 0, $lte: 'abc' } },
      { f: { $gte: {}, $lte: {} } },
    ],
  };
  for (const opts of [
    { parseNumbers: true },
    { parseNumbers: 'strict' },
    { parseNumbers: 'strict-limited', fields: [{ name: 'f', label: 'f', inputType: 'number' }] },
  ] as FormatQueryOptions[]) {
    expectBoth(queryForNumberParsing, allNumbersParsed, opts);
  }
});

it('handles matches/doesNotMatch', () => {
  const q: RuleGroupType = {
    combinator: 'and',
    rules: [
      { field: 'f', operator: 'matches', value: '^a.b', regexFlags: 'gixu' },
      { field: 'f', operator: 'doesNotMatch', value: 'x+' },
      { field: 'f', operator: 'matches', value: 'g', valueSource: 'field' },
    ],
  };
  expect(formatQuery(q, 'mongodb_query')).toEqual({
    $and: [
      { f: { $regex: '^a.b', $options: 'ix' } },
      { f: { $not: { $regex: 'x+' } } },
      { $where: 'this.f.includes(this.g)' },
    ],
  });
  expect(formatQuery(q, { format: 'mongodb_query', context: { avoidFieldsAsKeys: true } })).toEqual(
    {
      $and: [
        {
          $cond: [
            { $eq: [{ $type: '$f' }, 'string'] },
            { $regexMatch: { input: '$f', regex: { $literal: '^a.b' }, options: 'ix' } },
            false,
          ],
        },
        guardedRegexMatch('f', { $literal: 'x+' }, true),
        { $where: 'this.f.includes(this.g)' },
      ],
    }
  );
  expect(formatQuery(q, 'mongodb')).toBe(
    '{"$and":[{"f":{"$regex":"^a.b","$options":"ix"}},{"f":{"$not":{"$regex":"x+"}}},{"$where":"this.f.includes(this.g)"}]}'
  );
});

describe('bigints', () => {
  const big = 9007199254740993n;
  const eq = (value: unknown): RuleGroupType => ({
    combinator: 'and',
    rules: [{ field: 'f', operator: '=', value }],
  });

  it('keeps integers that only fit in int64 as bigints', () => {
    const maxInt64 = 2n ** 63n - 1n;
    for (const value of [big, -big, 9007199254740992n, maxInt64, -maxInt64 - 1n]) {
      expect(formatQuery(eq(value), 'mongodb_query')).toEqual({ f: value });
      expect(formatQuery(eq(value), 'mongodb')).toBe(`{"f":${value}}`);
    }
  });

  it('converts safe integers and integers outside the int64 range to numbers', () => {
    for (const value of [0n, -7n, 9007199254740991n, 2n ** 63n, -(2n ** 63n) - 1n]) {
      expect(formatQuery(eq(value), 'mongodb_query')).toEqual({ f: Number(value) });
      expect(formatQuery(eq(value), 'mongodb')).toBe(`{"f":${Number(value)}}`);
    }
  });

  it('handles all value operators', () => {
    const query: RuleGroupType = {
      combinator: 'and',
      rules: [
        { field: 'a', operator: '>', value: big },
        { field: 'b', operator: 'in', value: [1n, big, '2'] },
        { field: 'c', operator: 'notIn', value: [-big] },
        { field: 'd', operator: 'between', value: [big, 1] },
        { field: 'e', operator: 'notBetween', value: [big, -big] },
      ],
    };
    expect(formatQuery(query, 'mongodb_query')).toEqual({
      $and: [
        { a: { $gt: big } },
        { b: { $in: [1, big, '2'] } },
        { c: { $nin: [-big] } },
        { d: { $gte: 1, $lte: big } },
        { $or: [{ e: { $lt: -big } }, { e: { $gt: big } }] },
      ],
    });
    expect(formatQuery(query, 'mongodb')).toBe(
      `{"$and":[{"a":{"$gt":${big}}},{"b":{"$in":[1,${big},"2"]}},{"c":{"$nin":[-${big}]}},{"d":{"$gte":1,"$lte":${big}}},{"$or":[{"e":{"$lt":-${big}}},{"e":{"$gt":${big}}}]}]}`
    );
    expect(
      formatQuery(
        { combinator: 'and', rules: [{ field: 'd', operator: 'between', value: [big, 1] }] },
        { format: 'mongodb_query', preserveValueOrder: true }
      )
    ).toEqual({ d: { $gte: big, $lte: 1 } });
  });

  it('handles match modes', () => {
    const query: RuleGroupType = {
      combinator: 'and',
      rules: [{ field: 'f', operator: '=', match: { mode: 'all' }, value: eq(big) }],
    };
    const result = formatQuery(query, 'mongodb_query');
    expect(result.$expr.$eq[0].$size.$ifNull[0].$filter.cond).toEqual({
      $and: [{ $eq: ['$$item.f', big] }],
    });
    expect(formatQuery(query, 'mongodb')).toContain(`{"$eq":["$$item.f",${big}]}`);
  });
});

it('stringifyWithBigInts matches JSON.stringify other than bigints', () => {
  const value = {
    a: [1, 'x"\n', null, undefined, () => 1, { b: true, c: undefined, d: () => 1 }],
    'k"': new Date(0),
    n: Number.NaN,
    o: { toJSON: () => 'custom' },
    e: [{}, []],
    // oxlint-disable-next-line no-sparse-arrays
    s: [1, , 2],
    j: { toJSON: (key: string) => `key:${key}` },
  };
  expect(stringifyWithBigInts(value)).toBe(JSON.stringify(value));
  expect(stringifyWithBigInts({ a: [9007199254740993n, { b: -1n }] })).toBe(
    '{"a":[9007199254740993,{"b":-1}]}'
  );
  // Strings resembling the internal marker
  expect(stringifyWithBigInts({ '#1': ['#1', '##2', 3n] })).toBe('{"#1":["#1","##2",3]}');
  for (const s of ['#', '##', '#1', '#-1', '##1', 'x"#1', '"#1"', '\\', '\\"#1', '#\n', '#1":']) {
    for (const v of [s, { [s]: s }, [s, s], new String(s)]) {
      expect(stringifyWithBigInts(v)).toBe(JSON.stringify(v));
      expect(stringifyWithBigInts([v, -1n, v])).toBe(
        `[${JSON.stringify(v)},-1,${JSON.stringify(v)}]`
      );
    }
  }
  expect(stringifyWithBigInts(undefined)).toBeUndefined();
  expect(stringifyWithBigInts(1n)).toBe('1');
  class C {
    x = 2n ** 60n;
  }
  expect(stringifyWithBigInts([new C(), { toJSON: () => ({ a: 1n }) }])).toBe(
    '[{"x":1152921504606846976},{"a":1}]'
  );
});

it('stringifyWithBigInts handles long runs of the internal prefix', () => {
  const s = '#'.repeat(100_000);
  expect(stringifyWithBigInts({ s, n: 1n })).toBe(`{"s":"${s}","n":1}`);
});

it('stringifyWithBigInts handles long runs of escaped characters', () => {
  const s = '\\'.repeat(10_000_000);
  // Not `toBe`, to avoid printing the strings
  expect(stringifyWithBigInts({ s, n: 1n }) === `{"s":"${s}${s}","n":1}`).toBe(true);
});

it('stringifyWithBigInts only evaluates getters and toJSON once', () => {
  const calls = { get: 0, toJSON: 0 };
  const value = {
    n: 1n,
    get g() {
      return ++calls.get === 1 ? 'ok' : '#123';
    },
    j: { toJSON: () => (++calls.toJSON === 1 ? 'ok' : '#123') },
  };
  expect(stringifyWithBigInts(value)).toBe('{"n":1,"g":"ok","j":"ok"}');
  expect(calls).toEqual({ get: 1, toJSON: 1 });
});

// Like Mongoose subdocuments: internal cycles removed by `toJSON`
it('checks for non-finite values after `toJSON`', () => {
  const cyclic = (a: unknown) => {
    const v: Record<string, unknown> = { toJSON: () => ({ a }) };
    v.parent = v;
    return v;
  };
  const run = (value: unknown) =>
    formatQuery({ combinator: 'and', rules: [{ field: 'f', operator: '=', value }] }, 'mongodb');
  expect(run(cyclic(1))).toBe('{"f":{"a":1}}');
  expect(run(cyclic(Number.NaN))).toBe('{"$and":[{"$expr":true}]}');
  expect(stringifyFinite({ toJSON: () => Number.POSITIVE_INFINITY })).toBe('');
  expect(stringifyFinite({ a: new Number(Number.NaN) })).toBe('');
});
