import type { ValueProcessorOptions } from '@react-querybuilder/core';
import type { ExpressionNode, PrismaORMRawTag, PrismaORMSerializerRegistry } from '../types';
import { coerceLeafValue } from './leafValue';

/**
 * Prisma ORM serialization context: the raw SQL tag, the model accessor used to resolve `field`
 * operands, and an optional function to wrap literal values before they are bound.
 */
export interface PrismaORMSerializeContext {
  raw: PrismaORMRawTag;
  model: Record<string, unknown>;
  bindValue?: (value: unknown) => unknown;
}

/**
 * Recursively serializes an expression node to a Prisma ORM operand (field, SQL fragment, or
 * literal). `field` nodes resolve to `model[field]` (Prisma throws if the field doesn't exist);
 * `parameter` nodes emit the name as a string literal; `value` nodes emit the raw (number-coerced)
 * literal, passed through `ctx.bindValue` if provided; `func` nodes delegate to the registered
 * serializer.
 */
export const serializePrismaORM = (
  node: ExpressionNode,
  serializers: PrismaORMSerializerRegistry,
  ctx: PrismaORMSerializeContext,
  options: ValueProcessorOptions = {}
): unknown => {
  if (node.kind === 'field') {
    return ctx.model[node.field];
  }
  if (node.kind === 'parameter') {
    return node.parameter;
  }
  if (node.kind === 'value') {
    const value = coerceLeafValue(
      node,
      options.parseNumbers ? true : undefined,
      options.bigIntOnOverflow
    );
    return ctx.bindValue ? ctx.bindValue(value) : value;
  }
  const serializer = serializers[node.fn];
  if (!serializer) {
    throw new Error(`No "prisma_orm" serializer for expression function "${node.fn}"`);
  }
  const args = node.args.map(arg => serializePrismaORM(arg, serializers, ctx, options));
  return serializer(ctx.raw, options, ...args);
};
