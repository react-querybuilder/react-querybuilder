/* @vitest-environment node */

import { formatQuery } from '@react-querybuilder/core';
import jsonLogic from 'json-logic-js';
import { describe, expect, it } from 'vitest';
import {
  expressionRuleProcessorCEL,
  expressionRuleProcessorCypher,
  expressionRuleProcessorJSONata,
  expressionRuleProcessorMongoDB,
  expressionRuleProcessorNL,
  expressionRuleProcessorSPARQL,
  expressionRuleProcessorSQL,
  expressionRuleProcessorElasticSearch,
  expressionRuleProcessorJsonLogic,
  expressionRuleProcessorParameterized,
  expressionRuleProcessorSpEL,
  getExpressionRuleProcessorSequelize,
} from '../index';
import type { ExpressionNode } from '../types';

const s = '9007199254740993';
const g: ExpressionNode = { kind: 'field', field: 'g' };
const leaf = (value: unknown, valueType?: string): ExpressionNode => ({
  kind: 'value',
  value,
  valueType,
});
const fn = (name: string, value: unknown): ExpressionNode => ({
  kind: 'func',
  fn: name,
  args: [g, leaf(value, 'number')],
});

const run = (format: 'cel' | 'spel' | 'elasticsearch' | 'jsonlogic', value: ExpressionNode) =>
  formatQuery(
    { combinator: 'and', rules: [{ field: 'f', operator: '=', value, valueSource: 'expression' }] },
    {
      format,
      parseNumbers: true,
      bigIntOnOverflow: true,
      ruleProcessor: {
        cel: expressionRuleProcessorCEL,
        spel: expressionRuleProcessorSpEL,
        elasticsearch: expressionRuleProcessorElasticSearch,
        jsonlogic: expressionRuleProcessorJsonLogic,
      }[format],
    }
  );

const painless = (literal: string) => ({
  bool: {
    must: [
      {
        bool: { filter: { script: { script: `doc['f'].value == (doc['g'].value + ${literal})` } } },
      },
    ],
  },
});

describe('expression number literals', () => {
  it.each<[unknown, string, string, string]>([
    [5, '5', '5', '5'],
    [3_000_000_000, '3000000000', '3000000000L', '3000000000L'],
    [s, s, `${s}L`, `${s}L`],
    [
      '-9223372036854775808',
      '-9223372036854775808',
      "new java.math.BigInteger('-9223372036854775808')",
      '(-9223372036854775807L - 1L)',
    ],
    [
      '18446744073709551615',
      '18446744073709551615u',
      "new java.math.BigInteger('18446744073709551615')",
      '18446744073709551615.0',
    ],
    [
      '-1180591620717411303424',
      '-1180591620717411303424.0',
      "new java.math.BigInteger('-1180591620717411303424')",
      '-1180591620717411303424.0',
    ],
  ])('renders %o', (value, cel, spel, es) => {
    expect(run('cel', fn('add', value))).toBe(`f == (g + ${cel})`);
    expect(run('spel', fn('add', value))).toBe(`f == (g + ${spel})`);
    expect(run('elasticsearch', fn('add', value))).toStrictEqual(painless(es));
  });
});

describe('jsonlogic expression arguments', () => {
  it.each([
    ['add', '+'],
    ['subtract', '-'],
    ['multiply', '*'],
    ['divide', '/'],
    ['mod', '%'],
    ['min', 'min'],
    ['max', 'max'],
  ])('"%s" evaluates w/ large integers', (name, op) => {
    const logic = run('jsonlogic', fn(name, s));
    expect(() => jsonLogic.apply(logic as never, { f: 1, g: 2 })).not.toThrow();
    expect(logic).toStrictEqual({
      and: [{ '==': [{ var: 'f' }, { [op]: [{ var: 'g' }, 9007199254740992] }] }],
    });
  });

  it('keeps `bigint`s outside of arguments', () => {
    expect(run('jsonlogic', leaf(s, 'number'))).toStrictEqual({
      and: [{ '==': [{ var: 'f' }, BigInt(s)] }],
    });
  });
});

it.each([true, false])(
  'passes `bigint`s through in "jsonlogic" arguments (bigIntOnOverflow: %s)',
  bigIntOnOverflow => {
    const n = 9007199254740993n;
    for (const value of [n, [n], 5n]) {
      expect(
        formatQuery(
          {
            combinator: 'and',
            rules: [
              { field: 'f', operator: '=', value: fn('add', value), valueSource: 'expression' },
            ],
          },
          { format: 'jsonlogic', bigIntOnOverflow, ruleProcessor: expressionRuleProcessorJsonLogic }
        )
      ).toStrictEqual({ and: [{ '==': [{ var: 'f' }, { '+': [{ var: 'g' }, value] }] }] });
    }
  }
);

describe('"between" bound order', () => {
  const s2 = '1152921504606846990';
  const processors = {
    cel: expressionRuleProcessorCEL,
    spel: expressionRuleProcessorSpEL,
    parameterized: expressionRuleProcessorParameterized,
    sql: expressionRuleProcessorSQL,
    elasticsearch: expressionRuleProcessorElasticSearch,
    natural_language: expressionRuleProcessorNL,
    jsonata: expressionRuleProcessorJSONata,
    cypher: expressionRuleProcessorCypher,
    gql: expressionRuleProcessorCypher,
    sparql: expressionRuleProcessorSPARQL,
    mongodb: expressionRuleProcessorMongoDB,
  };
  const runBetween = (format: keyof typeof processors) =>
    formatQuery(
      {
        combinator: 'and',
        rules: [{ field: 'f', operator: 'between', value: [s2, 2 ** 60], lhs: g }],
      },
      { format, parseNumbers: true, bigIntOnOverflow: true, ruleProcessor: processors[format] }
    );

  const lo = s2;
  const hi = '1152921504606847000';
  const cypher = `(g >= ${lo} AND g <= ${hi})`;

  it.each<[keyof typeof processors, unknown]>([
    ['cel', `(g >= ${lo} && g <= ${hi})`],
    ['spel', `(g >= ${lo}L and g <= ${hi}L)`],
    ['sql', `(g between ${lo} and ${hi})`],
    [
      'elasticsearch',
      {
        bool: {
          must: [
            {
              bool: {
                filter: {
                  script: { script: `doc['g'].value >= ${lo}L && doc['g'].value <= ${hi}L` },
                },
              },
            },
          ],
        },
      },
    ],
    ['natural_language', `g is between ${lo} and ${hi}`],
    ['jsonata', `(g >= ${lo} and g <= ${hi})`],
    ['cypher', cypher],
    ['gql', cypher],
    ['sparql', `(?g >= ${lo} && ?g <= ${hi})`],
    ['mongodb', `{"$expr":{"$and":[{"$gte":["$g",${lo}]},{"$lte":["$g",${hi}]}]}}`],
  ])('follows printed literals in "%s"', (format, expected) => {
    expect(runBetween(format)).toStrictEqual(expected);
  });

  it('follows numeric values otherwise', () => {
    expect(runBetween('parameterized')).toStrictEqual({
      sql: '(g between ? and ?)',
      params: [2 ** 60, BigInt(s2)],
    });
  });
});

describe('w/o `bigIntOnOverflow`', () => {
  const big = '9007199254740993';
  const hi = '9007199254740995';
  const processors = {
    cel: expressionRuleProcessorCEL,
    spel: expressionRuleProcessorSpEL,
    jsonata: expressionRuleProcessorJSONata,
    cypher: expressionRuleProcessorCypher,
    sparql: expressionRuleProcessorSPARQL,
    natural_language: expressionRuleProcessorNL,
    elasticsearch: expressionRuleProcessorElasticSearch,
  };
  const f = (format: string, rule: object) =>
    JSON.stringify(
      formatQuery(
        { combinator: 'and', rules: [{ field: 'f', operator: '=', value: '', ...rule }] },
        {
          format: format as 'cel',
          parseNumbers: true,
          ruleProcessor: processors[format as keyof typeof processors],
        }
      )
    );

  it.each(Object.keys(processors))('keeps digits of value leaves in "%s"', format => {
    const result = f(format, { valueSource: 'expression', value: fn('add', big) });
    expect(result).toContain(big);
  });

  it.each(Object.keys(processors))('keeps digits of "between" bounds in "%s"', format => {
    const result = f(format, { lhs: g, operator: 'between', value: [big, hi] });
    expect(result).toContain(big);
    expect(result).toContain(hi);
  });

  it.each(['cel', 'spel', 'jsonata', 'cypher', 'sparql'])(
    'keeps digits of "in" in "%s"',
    format => {
      expect(f(format, { lhs: g, operator: 'in', value: [big] })).toContain(big);
    }
  );

  it('keeps digits of "between" bounds in "sequelize" literals', () => {
    const result = getExpressionRuleProcessorSequelize()(
      { field: '', lhs: g, operator: 'between', value: [big, hi] },
      {
        format: 'sequelize',
        parseNumbers: true,
        context: {
          sequelizeOperators: { between: 'between' },
          sequelizeWhere: (_: unknown, logic: Record<string, unknown>) => logic,
          sequelizeLiteral: (v: string) => v,
          sequelizeCol: (v: string) => v,
        },
      }
    );
    expect(result).toStrictEqual({ between: [big, hi] });
  });

  it.each<[unknown[], string[]]>([
    [
      ['1152921504606846990', 2 ** 60],
      ['1152921504606846990', '1152921504606847000'],
    ],
    [
      ['99999999999999995000000', 1e23],
      ['99999999999999995000000', '1e+23'],
    ],
    [
      [-1e23, '-99999999999999995000000'],
      ['-1e+23', '-99999999999999995000000'],
    ],
  ])('orders %o by printed value', (value, [from, to]) => {
    const rule = { field: '', lhs: g, operator: 'between', value };
    expect(
      getExpressionRuleProcessorSequelize()(rule, {
        format: 'sequelize',
        parseNumbers: true,
        context: {
          sequelizeOperators: { between: 'between' },
          sequelizeWhere: (_: unknown, logic: Record<string, unknown>) => logic,
          sequelizeLiteral: (v: string) => v,
          sequelizeCol: (v: string) => v,
        },
      })
    ).toStrictEqual({ between: [from, to] });
    expect(expressionRuleProcessorSQL(rule, { format: 'sql', parseNumbers: true })).toBe(
      `g between ${from} and ${to}`
    );
  });

  it('still rounds bound parameters', () => {
    expect(
      formatQuery(
        {
          combinator: 'and',
          rules: [{ field: 'f', operator: '=', valueSource: 'expression', value: leaf(big) }],
        },
        {
          format: 'parameterized',
          parseNumbers: true,
          ruleProcessor: expressionRuleProcessorParameterized,
        }
      )
    ).toStrictEqual({ sql: '(f = ?)', params: [9007199254740992] });
  });
});
