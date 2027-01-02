/* @vitest-environment node */

import type { RuleProcessor, RuleType } from '@react-querybuilder/core';
import { formatQuery } from '@react-querybuilder/core';
import { describe, expect, it } from 'vitest';
import {
  expressionRuleProcessorCEL,
  expressionRuleProcessorCypher,
  expressionRuleProcessorElasticSearch,
  expressionRuleProcessorJSONata,
  expressionRuleProcessorJsonLogic,
  expressionRuleProcessorMongoDB,
  expressionRuleProcessorMongoDBQuery,
  expressionRuleProcessorNL,
  expressionRuleProcessorParameterized,
  expressionRuleProcessorSPARQL,
  expressionRuleProcessorSpEL,
  expressionRuleProcessorSQL,
  getExpressionRuleProcessorDrizzle,
  getExpressionRuleProcessorPrismaORM,
  getExpressionRuleProcessorSequelize,
} from '../index';
import type { ExpressionNode } from '../types';

const lhs: ExpressionNode = { kind: 'func', fn: 'upper', args: [{ kind: 'field', field: 'f' }] };
const leaf = (value: unknown, valueType?: string): ExpressionNode => ({
  kind: 'value',
  value,
  valueType,
});

const plain = { field: '', lhs, operator: 'contains', value: '012' } as RuleType;
const node = { ...plain, valueSource: 'expression', value: leaf('012', 'number') } as RuleType;
const numeric = { ...plain, value: 12 } as RuleType;

const run = (rule: RuleType, format: string, ruleProcessor: RuleProcessor) =>
  formatQuery(
    { combinator: 'and', rules: [rule] },
    { format: format as 'cel', parseNumbers: true, ruleProcessor }
  ) as unknown;

const script = (s: string) => ({
  bool: { must: [{ bool: { filter: { script: { script: s } } } }] },
});
const mongo = (v: string) => ({ $expr: { $gte: [{ $indexOfCP: [{ $toUpper: '$f' }, v] }, 0] } });

describe.each([
  ['plain value', plain, '012'],
  ['value node', node, '012'],
  ['number', numeric, '12'],
])('string operator w/ %s', (_, rule, v) => {
  it.each([
    ['cel', expressionRuleProcessorCEL, `f.upperAscii().contains("${v}")`],
    [
      'spel',
      expressionRuleProcessorSpEL,
      `f.toUpperCase() matches '.*'.concat('${v}').concat('.*')`,
    ],
    ['jsonata', expressionRuleProcessorJSONata, `$contains($uppercase(f), "${v}")`],
    ['cypher', expressionRuleProcessorCypher, `toUpper(f) CONTAINS '${v}'`],
    ['sparql', expressionRuleProcessorSPARQL, `CONTAINS(UCASE(?f), "${v}")`],
    ['natural_language', expressionRuleProcessorNL, `the uppercase of f contains '${v}'`],
    [
      'sql',
      expressionRuleProcessorSQL,
      rule === node ? `(UPPER(f) like '%' || '012' || '%')` : `(UPPER(f) like '%${v}%')`,
    ],
    ['mongodb_query', expressionRuleProcessorMongoDBQuery, mongo(v)],
    ['mongodb', expressionRuleProcessorMongoDB, JSON.stringify(mongo(v))],
    [
      'jsonlogic',
      expressionRuleProcessorJsonLogic,
      { and: [{ in: [v, { upper: { var: 'f' } }] }] },
    ],
    [
      'elasticsearch',
      expressionRuleProcessorElasticSearch,
      script(`doc['f'].value.toUpperCase().contains('${v}')`),
    ],
  ] as const)('"%s"', (format, processor, expected) => {
    expect(run(rule, format, processor)).toStrictEqual(expected);
  });

  it('"parameterized"', () => {
    expect(run(rule, 'parameterized', expressionRuleProcessorParameterized)).toStrictEqual(
      rule === node
        ? { sql: `(UPPER(f) like '%' || ? || '%')`, params: [v] }
        : { sql: `(UPPER(f) like ?)`, params: [`%${v}%`] }
    );
  });
});

describe('string operator in library processors', () => {
  const sql = Object.assign((s: TemplateStringsArray, ...v: unknown[]) => [s.raw.join('?'), ...v], {
    raw: (v: string) => v,
  });

  it.each([
    ['plain value', plain],
    ['value node', node],
  ])('passes a string to "drizzle" (%s)', (_, rule) => {
    const result = getExpressionRuleProcessorDrizzle()(
      { ...rule, lhs: { kind: 'field', field: 'f' } },
      { parseNumbers: true, context: { columns: { f: 'F' }, drizzleOperators: { sql } } }
    );
    expect(result).toStrictEqual(['? like ?', 'F', [`'%' || ? || '%'`, '012']]);
  });

  it.each([
    ['plain value', plain],
    ['value node', node],
  ])('binds a string w/o cast in "prisma_orm" (%s)', (_, rule) => {
    const prismaFns = {
      and: () => ({ returnType: { codecId: 'pg/bool@1' } }),
      raw: (s: TemplateStringsArray, ...v: unknown[]) => ({
        returns: () => [s.raw.join('?'), ...v],
      }),
    };
    const result = getExpressionRuleProcessorPrismaORM()(
      { ...rule, lhs: { kind: 'field', field: 'f' } },
      { parseNumbers: true, context: { prismaModel: { f: 'F' }, prismaFns } }
    );
    expect(result).toStrictEqual([`? like ('%' || ? || '%')`, 'F', '012']);
  });

  it('escapes parameter values in "prisma_orm"', () => {
    const prismaFns = {
      and: () => ({ returnType: { codecId: 'pg/bool@1' } }),
      raw: (_: TemplateStringsArray, ...v: unknown[]) => ({ returns: () => v }),
    };
    const result = getExpressionRuleProcessorPrismaORM()(
      { ...plain, lhs: { kind: 'field', field: 'f' }, value: 'a_%', valueSource: 'parameter' },
      { escapeLikeWildcards: true, context: { prismaModel: { f: 'F' }, prismaFns } }
    );
    expect(result).toStrictEqual(['F', String.raw`a\_\%`]);
  });

  it('quotes a value node in "sequelize"', () => {
    const result = getExpressionRuleProcessorSequelize()(node, {
      parseNumbers: true,
      context: {
        sequelizeOperators: { like: 'like' },
        sequelizeWhere: (_: unknown, logic: Record<string, unknown>) => logic,
        sequelizeLiteral: (v: string) => v,
        sequelizeCol: (v: string) => v,
      },
    });
    expect(result).toStrictEqual({ like: `'%' || '012' || '%'` });
  });
});

describe('non-literal and nested operands', () => {
  it('leaves fields, parameters, and function args alone', () => {
    const f = (value: ExpressionNode) => run({ ...node, value }, 'cel', expressionRuleProcessorCEL);
    expect(f({ kind: 'field', field: 'g' })).toBe('f.upperAscii().contains(g)');
    expect(f({ kind: 'parameter', parameter: 'p' })).toBe('f.upperAscii().contains(p)');
    expect(f({ kind: 'func', fn: 'upper', args: [leaf('012')] })).toBe(
      'f.upperAscii().contains(12.upperAscii())'
    );
  });

  it('comma-joins arrays', () => {
    expect(run({ ...plain, value: ['012', 3] }, 'cel', expressionRuleProcessorCEL)).toBe(
      'f.upperAscii().contains("012,3")'
    );
  });

  it.each([null, undefined, Object.create(null)])('passes %s through', value => {
    expect(
      expressionRuleProcessorJsonLogic({ ...plain, value }, { format: 'jsonlogic' })
    ).toStrictEqual({ in: [value, { upper: { var: 'f' } }] });
  });

  it('keeps `$`-prefixed MongoDB literals as literals', () => {
    expect(
      run({ ...node, value: leaf('$g') }, 'mongodb_query', expressionRuleProcessorMongoDBQuery)
    ).toStrictEqual({
      $expr: { $gte: [{ $indexOfCP: [{ $toUpper: '$f' }, { $literal: '$g' }] }, 0] },
    });
  });
});
