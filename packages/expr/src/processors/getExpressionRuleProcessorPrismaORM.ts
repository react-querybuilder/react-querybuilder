import type { RuleProcessor } from '@react-querybuilder/core';
import {
  betweenOperators,
  defaultRuleProcessorPrismaORM,
  lc,
  parseNumber,
  shouldRenderAsNumber,
} from '@react-querybuilder/core';
import { defaultFunctionMeta } from '../functions/meta';
import { defaultPrismaORMSerializers } from '../functions/prismaORM';
import { getRuleExpressions } from '../registry';
import type { PrismaORMRawTag, PrismaORMSerializerRegistry } from '../types';
import { serializePrismaORM } from '../utils/serializePrismaORM';
import { validateExpression } from '../utils/validateExpression';

type BinaryFn = (raw: PrismaORMRawTag, lhs: unknown, rhs: unknown) => unknown;

// One template per operator since `fns.raw` can't interpolate SQL text
const COMPARE: Record<string, BinaryFn> = {
  '=': (raw, a, b) => raw`${a} = ${b}`,
  '!=': (raw, a, b) => raw`${a} <> ${b}`,
  '<': (raw, a, b) => raw`${a} < ${b}`,
  '<=': (raw, a, b) => raw`${a} <= ${b}`,
  '>': (raw, a, b) => raw`${a} > ${b}`,
  '>=': (raw, a, b) => raw`${a} >= ${b}`,
  contains: (raw, a, b) => raw`${a} like ('%' || ${b} || '%')`,
  doesnotcontain: (raw, a, b) => raw`${a} not like ('%' || ${b} || '%')`,
  beginswith: (raw, a, b) => raw`${a} like (${b} || '%')`,
  doesnotbeginwith: (raw, a, b) => raw`${a} not like (${b} || '%')`,
  endswith: (raw, a, b) => raw`${a} like ('%' || ${b})`,
  doesnotendwith: (raw, a, b) => raw`${a} not like ('%' || ${b})`,
};

const BETWEEN_OPERATORS = new Set<string>([...betweenOperators].map(lc));

const MAX_INT4 = 2_147_483_647;

/**
 * PostgreSQL infers the type of a bound number from the other operand, so `intColumn * 1.5` and
 * `2 + 3` would fail. Casting gives numbers the same types they'd have as literals.
 */
const castPostgresNumber = (raw: PrismaORMRawTag, value: unknown): unknown =>
  typeof value !== 'number' && typeof value !== 'bigint'
    ? value
    : (typeof value === 'bigint' || Number.isInteger(value)) &&
        value <= MAX_INT4 &&
        value >= -MAX_INT4
      ? raw`cast(${value} as integer)`
      : raw`cast(${value} as numeric)`;

interface PrismaFns {
  and: () => { returnType: { codecId: string } };
  raw: (
    strings: TemplateStringsArray,
    ...values: unknown[]
  ) => { returns: (codecId: string) => unknown };
}

/**
 * Generates a rule processor with expression support for use by
 * {@link @react-querybuilder/core!formatQuery formatQuery} with the "prisma_orm" format.
 * Expression rules compose SQL fragments with Prisma's `fns.raw` (arithmetic, `abs`,
 * `least`/`greatest`, `upper`/`lower`, etc.). The model and `fns` are provided by Prisma when it
 * calls the generated function, so no `context` is required. Pass custom `serializers` to add
 * functions or override built-ins; they are merged over {@link defaultPrismaORMSerializers}. Rules
 * without expressions, or with an unsupported operator, fall back to the stock processor.
 */
export const getExpressionRuleProcessorPrismaORM =
  (serializers?: PrismaORMSerializerRegistry): RuleProcessor =>
  (rule, options) => {
    const opts = options ?? {};
    const serial = serializers
      ? { ...defaultPrismaORMSerializers, ...serializers }
      : defaultPrismaORMSerializers;
    const expr = getRuleExpressions(rule, opts);
    if (!expr || (!expr.lhs && !expr.rhs)) return defaultRuleProcessorPrismaORM(rule, opts);

    const { prismaModel: model, prismaFns } = (opts.context ?? {}) as {
      prismaModel?: Record<string, unknown>;
      prismaFns?: PrismaFns;
    };
    // Missing context: defer to stock processor (which returns undefined / omits).
    if (!model || !prismaFns) return defaultRuleProcessorPrismaORM(rule, opts);

    const operator = lc(rule.operator);
    const unary = operator === 'null' || operator === 'notnull';
    const compare = COMPARE[operator];
    const betweenExpr = BETWEEN_OPERATORS.has(operator) && !!(expr.rhs || expr.rhs2);
    if (!unary && !compare && !betweenExpr) return defaultRuleProcessorPrismaORM(rule, opts);

    const validate = { functions: serial, meta: defaultFunctionMeta };
    if (
      (expr.lhs && !validateExpression(expr.lhs, validate).valid) ||
      (expr.rhs && !validateExpression(expr.rhs, validate).valid) ||
      (expr.rhs2 && !validateExpression(expr.rhs2, validate).valid)
    ) {
      return undefined;
    }

    // Fragments must declare a codec, but it only affects how selected values are decoded. Boolean
    // is correct for the outermost fragment and has no effect on the SQL of nested ones.
    const { codecId } = prismaFns.and().returnType;
    const raw: PrismaORMRawTag = (strings, ...values) =>
      prismaFns.raw(strings, ...values).returns(codecId);
    const bindValue = (v: unknown) => (codecId.startsWith('pg/') ? castPostgresNumber(raw, v) : v);

    const ctx = { raw, model, bindValue };
    const lhs = expr.lhs ? serializePrismaORM(expr.lhs, serial, ctx, opts) : model[rule.field];

    if (unary) {
      return operator === 'notnull' ? raw`${lhs} is not null` : raw`${lhs} is null`;
    }

    if (betweenExpr) {
      if (!expr.rhs || !expr.rhs2) return undefined;
      const from = serializePrismaORM(expr.rhs, serial, ctx, opts);
      const to = serializePrismaORM(expr.rhs2, serial, ctx, opts);
      return operator === 'notbetween'
        ? raw`${lhs} not between ${from} and ${to}`
        : raw`${lhs} between ${from} and ${to}`;
    }

    const rhs = expr.rhs
      ? serializePrismaORM(expr.rhs, serial, ctx, opts)
      : rule.valueSource === 'field'
        ? model[rule.value]
        : bindValue(
            shouldRenderAsNumber(rule.value, opts.parseNumbers)
              ? parseNumber(rule.value, { parseNumbers: opts.parseNumbers })
              : rule.value
          );
    return compare(raw, lhs, rhs);
  };
