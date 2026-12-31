/* @vitest-environment node */

import { formatQuery } from '@react-querybuilder/core';
import { describe, expect, it } from 'vitest';
import {
  expressionRuleProcessorCEL,
  expressionRuleProcessorJsonLogic,
  expressionRuleProcessorMongoDBQuery,
  expressionRuleProcessorParameterized,
} from '../index';
import { getRuleExpressions } from '../registry';
import type { ExpressionNode } from '../types';
import { coerceLeafValue } from '../utils/leafValue';
import { serializeDrizzle } from '../utils/serializeDrizzle';
import { serializeJsonLogic } from '../utils/serializeJsonLogic';
import { serializeMongoAgg } from '../utils/serializeMongoAgg';
import { serializePrismaORM } from '../utils/serializePrismaORM';
import { serializeTanStackDb } from '../utils/serializeTanStackDb';

const s = '9007199254740993';
const n = 9007199254740993n;
const leaf: ExpressionNode = { kind: 'value', value: s };
const lhs: ExpressionNode = { kind: 'func', fn: 'abs', args: [{ kind: 'field', field: 'g' }] };
const options = { parseNumbers: true, bigIntOnOverflow: true };

const run = (
  format: 'parameterized' | 'jsonlogic' | 'mongodb_query',
  rule: { operator: string; value: unknown; valueSource?: 'expression'; lhs?: ExpressionNode }
) =>
  formatQuery(
    { combinator: 'and', rules: [{ field: 'f', ...rule }] },
    {
      format,
      ...options,
      ruleProcessor: {
        parameterized: expressionRuleProcessorParameterized,
        jsonlogic: expressionRuleProcessorJsonLogic,
        mongodb_query: expressionRuleProcessorMongoDBQuery,
      }[format],
    }
  );

describe('expression `bigIntOnOverflow`', () => {
  it('applies to value leaves', () => {
    expect(coerceLeafValue(leaf, true, true)).toBe(n);
    expect(coerceLeafValue(leaf, true)).toBe(9007199254740992);
    const serial = {} as never;
    expect(serializeDrizzle(leaf, serial, serial, options)).toBe(n);
    expect(serializePrismaORM(leaf, serial, serial, options)).toBe(n);
    expect(serializeTanStackDb(leaf, serial, serial, options)).toBe(n);
    expect(
      formatQuery(
        { combinator: 'and', rules: [{ field: 'f', operator: '=', value: s, lhs }] },
        { format: 'cel', ...options, ruleProcessor: expressionRuleProcessorCEL }
      )
    ).toBe(`(g < 0 ? -g : g) == ${s}`);
    const numeric: ExpressionNode = { ...leaf, valueType: 'number' };
    expect(serializeJsonLogic(numeric, serial, options)).toBe(n);
    expect(serializeMongoAgg(numeric, serial, options)).toBe(n);
  });

  it('applies to "between" bounds', () => {
    expect(
      getRuleExpressions(
        { field: 'f', operator: 'between', value: [s, '5'], lhs } as never,
        options
      )
    ).toStrictEqual({ lhs, rhs: { kind: 'value', value: 5 }, rhs2: { kind: 'value', value: n } });
  });

  it('applies to plain values compared to an expression', () => {
    expect(run('parameterized', { operator: '=', value: s, lhs })).toStrictEqual({
      sql: '(ABS(g) = ?)',
      params: [n],
    });
    expect(run('jsonlogic', { operator: '=', value: s, lhs })).toStrictEqual({
      and: [{ '==': [{ abs: { var: 'g' } }, n] }],
    });
    expect(run('mongodb_query', { operator: '=', value: s, lhs })).toStrictEqual({
      $expr: { $eq: [{ $abs: '$g' }, n] },
    });
  });

  it('applies to numeric leaves in expressions', () => {
    const value: ExpressionNode = { ...leaf, valueType: 'number' };
    expect(run('mongodb_query', { operator: '=', value, valueSource: 'expression' })).toStrictEqual(
      { $expr: { $eq: ['$f', n] } }
    );
  });
});
