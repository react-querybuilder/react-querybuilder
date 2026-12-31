/* @vitest-environment node */

import { formatQuery } from '@react-querybuilder/core';
import jsonLogic from 'json-logic-js';
import { describe, expect, it } from 'vitest';
import {
  expressionRuleProcessorCEL,
  expressionRuleProcessorElasticSearch,
  expressionRuleProcessorJsonLogic,
  expressionRuleProcessorSpEL,
} from '../index';
import type { ExpressionNode } from '../types';

const s = '9007199254740993';
const g: ExpressionNode = { kind: 'field', field: 'g' };
const leaf = (value: unknown, valueType?: string): ExpressionNode =>
  ({ kind: 'value', value, valueType }) as ExpressionNode;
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
  it.each(['add', 'subtract', 'multiply', 'divide', 'mod', 'min', 'max'])(
    '"%s" evaluates w/ large integers',
    name => {
      const logic = run('jsonlogic', fn(name, s));
      expect(() => jsonLogic.apply(logic as never, { f: 1, g: 2 })).not.toThrow();
      expect(JSON.stringify(logic)).toContain('9007199254740992');
    }
  );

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
