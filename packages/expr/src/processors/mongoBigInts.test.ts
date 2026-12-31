/* @vitest-environment node */

import { formatQuery } from '@react-querybuilder/core';
import { describe, expect, it } from 'vitest';
import { expressionRuleProcessorMongoDB, expressionRuleProcessorMongoDBQuery } from '../index';
import type { ExpressionNode } from '../types';
import { serializeMongoAgg } from '../utils/serializeMongoAgg';

const leaf = (value: unknown): ExpressionNode => ({ kind: 'value', value }) as ExpressionNode;
const field: ExpressionNode = { kind: 'field', field: 'g' };

const run = (operator: string, value: unknown, extra: object = {}) =>
  formatQuery(
    { combinator: 'and', rules: [{ field: 'f', operator, value, ...extra }] },
    { format: 'mongodb_query', ruleProcessor: expressionRuleProcessorMongoDBQuery }
  );

const int64 = 9007199254740993n;

describe.each([
  [2n ** 70n, 2 ** 70],
  [-(2n ** 70n), -(2 ** 70)],
  [2n ** 63n, 2 ** 63],
  [5n, 5],
  [int64, int64],
  [-(2n ** 63n), -(2n ** 63n)],
])('expression `bigint` %s', (value, expected) => {
  it('converts value leaves', () => {
    expect(serializeMongoAgg(leaf(value), {})).toStrictEqual(expected);
    expect(serializeMongoAgg(leaf([value]), {})).toStrictEqual([expected]);
    expect(
      run(
        '=',
        { kind: 'func', fn: 'add', args: [field, leaf(value)] },
        { valueSource: 'expression' }
      )
    ).toStrictEqual({ $expr: { $eq: ['$f', { $add: ['$g', expected] }] } });
  });

  it('converts `between` bounds', () => {
    expect(run('between', [leaf(value), leaf(value)], { valueSource: 'expression' })).toStrictEqual(
      { $expr: { $and: [{ $gte: ['$f', expected] }, { $lte: ['$f', expected] }] } }
    );
  });

  it('converts plain values compared to an expression', () => {
    const lhs = { lhs: { kind: 'func', fn: 'abs', args: [field] } };
    expect(run('=', value, lhs)).toStrictEqual({ $expr: { $eq: [{ $abs: '$g' }, expected] } });
  });
});

describe('"mongodb" non-finite values', () => {
  it.each([2n ** 1024n, -(2n ** 1024n), Number.NaN, Number.POSITIVE_INFINITY])(
    'omits %s',
    value => {
      const sum: ExpressionNode = { kind: 'func', fn: 'add', args: [field, leaf(value)] };
      const abs: ExpressionNode = { kind: 'func', fn: 'abs', args: [field] };
      for (const rule of [
        { field: 'f', operator: '=', value: sum, valueSource: 'expression' as const },
        { field: 'f', operator: '=', value, lhs: abs },
      ]) {
        expect(
          formatQuery(
            { combinator: 'and', rules: [rule] },
            { format: 'mongodb', ruleProcessor: expressionRuleProcessorMongoDB }
          )
        ).toBe('{"$and":[{"$expr":true}]}');
      }
    }
  );
});

// Like Mongoose subdocuments: internal cycles removed by `toJSON`
it('serializes values with cycles removed by `toJSON`', () => {
  const value: Record<string, unknown> = { toJSON: () => 'x' };
  value.parent = value;
  expect(expressionRuleProcessorMongoDB({ field: 'f', operator: '=', value }, {})).toBe(
    '{"f":"x"}'
  );
});
