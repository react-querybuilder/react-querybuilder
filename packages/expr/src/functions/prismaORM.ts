import type { PrismaORMRawTag, PrismaORMSerializer, PrismaORMSerializerRegistry } from '../types';

// `raw` can't join lists, so variadic calls are nested: `least(least(a, b), c)`.
const variadic =
  (
    fn: (raw: PrismaORMRawTag, a: unknown, b: unknown) => unknown,
    sqliteFn: (raw: PrismaORMRawTag, a: unknown, b: unknown) => unknown
  ): PrismaORMSerializer =>
  (raw, opts, ...args) =>
    args.reduce((a, b) => (opts?.preset === 'sqlite' ? sqliteFn : fn)(raw, a, b));

/**
 * Built-in "prisma_orm" serializers. Arithmetic and `mod` emit parenthesized infix SQL
 * (`+ - * / %`); `abs` emits `abs(...)`; `min`/`max` emit `least(...)`/`greatest(...)`
 * (or `min(...)`/`max(...)` for the `sqlite` preset); `upper`/`lower` emit `upper(...)`/
 * `lower(...)`. Each serializer receives a raw SQL tag, the format options, then the
 * serialized argument operands.
 */
export const defaultPrismaORMSerializers: PrismaORMSerializerRegistry = {
  add: (raw, _o, a, b) => raw`(${a} + ${b})`,
  subtract: (raw, _o, a, b) => raw`(${a} - ${b})`,
  multiply: (raw, _o, a, b) => raw`(${a} * ${b})`,
  divide: (raw, _o, a, b) => raw`(${a} / ${b})`,
  mod: (raw, _o, a, b) => raw`(${a} % ${b})`,
  abs: (raw, _o, x) => raw`abs(${x})`,
  min: variadic(
    (raw, a, b) => raw`least(${a}, ${b})`,
    (raw, a, b) => raw`min(${a}, ${b})`
  ),
  max: variadic(
    (raw, a, b) => raw`greatest(${a}, ${b})`,
    (raw, a, b) => raw`max(${a}, ${b})`
  ),
  upper: (raw, _o, x) => raw`upper(${x})`,
  lower: (raw, _o, x) => raw`lower(${x})`,
};
