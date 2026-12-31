/* @vitest-environment node */

import { describe, expect, it } from 'vitest';
import {
  expressionRuleProcessorDrizzle,
  expressionRuleProcessorPrismaORM,
  expressionRuleProcessorSequelize,
  expressionRuleProcessorTanStackDB,
} from '../index';
import type { ExpressionNode } from '../types';

const n = 9007199254740993n;
const lhs: Extract<ExpressionNode, { kind: 'func' }> = {
  kind: 'func',
  fn: 'abs',
  args: [{ kind: 'field', field: 'g' }],
};
const rule = { field: 'f', operator: '=', value: '9007199254740993', lhs };

// Mock operators/functions return their arguments
const ops = new Proxy(
  {},
  {
    get:
      (_t, name) =>
      (...args: unknown[]) => [name, ...args],
  }
);
const names = new Proxy({}, { get: (_t, name) => name });
const tag = (strings: TemplateStringsArray, ...values: unknown[]) => ({ strings, values });

const run = (
  processor: typeof expressionRuleProcessorDrizzle,
  context: Record<string, unknown>,
  expression = lhs
) =>
  processor({ ...rule, lhs: expression }, { parseNumbers: true, bigIntOnOverflow: true, context });

describe('`bigIntOnOverflow` w/ plain values compared to an expression', () => {
  it('applies in Drizzle', () => {
    const result = run(expressionRuleProcessorDrizzle, {
      columns: { f: 'f', g: 'g' },
      drizzleOperators: { sql: Object.assign(tag, { raw: String }) },
    });
    expect(result).toStrictEqual({
      strings: ['', ' ', ' ', ''],
      values: [{ strings: ['abs(', ')'], values: ['g'] }, '=', n],
    });
  });

  it('applies in Sequelize', () => {
    const result = run(expressionRuleProcessorSequelize, {
      sequelizeOperators: names,
      sequelizeWhere: (_attr: unknown, logic: unknown) => logic,
      sequelizeLiteral: (s: string) => s,
      sequelizeCol: (s: string) => s,
    });
    expect(result).toStrictEqual({ eq: n });
  });

  it('applies in TanStack DB', () => {
    // No `abs` in TanStack DB
    const result = run(
      expressionRuleProcessorTanStackDB,
      {
        tanStackDbOperators: ops,
        _tanstackDbRefs: { t: { f: 'f', g: 'g' } },
        _tanstackDbPrimaryRef: 't',
      },
      { ...lhs, fn: 'upper' }
    );
    expect(result).toStrictEqual(['eq', ['upper', 'g'], n]);
  });

  it('applies in Prisma ORM', () => {
    const result = run(expressionRuleProcessorPrismaORM, {
      prismaModel: { f: {}, g: {} },
      prismaFns: {
        and: () => ({ returnType: { codecId: 'sqlite/bool@1' } }),
        raw: (strings: TemplateStringsArray, ...values: unknown[]) => ({
          returns: () => tag(strings, ...values),
        }),
      },
    });
    expect(result).toStrictEqual({
      strings: ['', ' = ', ''],
      values: [{ strings: ['abs(', ')'], values: [{}] }, n],
    });
  });
});
