import type { DefaultOperatorName } from '../../types';
import { isPojo } from '../misc';
import type { MongoDbSupportedOperators } from './types';

export const getRegExStr = (re: string | RegExp): string =>
  typeof re === 'string' ? re : re.source;

export const isPrimitive = (v: unknown): v is string | number | bigint | boolean =>
  typeof v === 'string' || typeof v === 'number' || typeof v === 'bigint' || typeof v === 'boolean';

/**
 * Whether a value can be a list item, range bound, or `$expr` operand. (Direct comparisons like
 * `$eq` also accept arrays and objects.)
 */
export const isMongoDbComparable = (v: unknown): boolean =>
  !(Array.isArray(v) || isPojo(v) || v instanceof RegExp);

export const mongoDbToRqbOperatorMap: Partial<
  Record<MongoDbSupportedOperators, DefaultOperatorName>
> = {
  $eq: '=',
  $ne: '!=',
  $gt: '>',
  $gte: '>=',
  $lt: '<',
  $lte: '<=',
} satisfies Partial<Record<MongoDbSupportedOperators, DefaultOperatorName>>;

/** Comparison aggregation operators that can carry expression operands, mapped to RQB operators. */
export const mongoDbExprComparisonMap: Record<string, DefaultOperatorName> = {
  $eq: '=',
  $ne: '!=',
  $gt: '>',
  $gte: '>=',
  $lt: '<',
  $lte: '<=',
};

/** Flips a comparison operator (for operand order reversal); non-comparisons pass through. */
export const flipMongoDbOperator = (op: DefaultOperatorName): DefaultOperatorName =>
  op === '<' ? '>' : op === '<=' ? '>=' : op === '>' ? '<' : op === '>=' ? '<=' : op;

/**
 * A MongoDB `$expr` comparison operand that is a candidate expression subtree: an
 * aggregation-operator object (e.g. `{ $multiply: [...] }`). Bare `"$field"` strings and
 * literals are not expression operands. The expr-supplied `getExpression` handler decides
 * whether it maps to a known function.
 */
export const isMongoDBExpressionOperand = (operand: unknown): boolean => isPojo(operand);

/** Reads a MongoDB field-path operand (`"$field"`), returning the field name or `null`. */
export const mongoDbFieldRef = (operand: unknown): string | null =>
  typeof operand === 'string' && operand.startsWith('$') ? operand.slice(1) : null;

/** Determines if an operand is a field path (`"$field"`), not a variable (`"$$v"`). */
export const isMongoDbFieldPath = (operand: unknown): operand is string =>
  typeof operand === 'string' && /^\$[^$]/.test(operand);

/** Reads a `["$f1", "$f2"]` payload as field names. `null` for variables (`"$$v"`) or other operands. */
export const mongoDbFieldPair = (operands: unknown): [string, string] | null =>
  Array.isArray(operands) && operands.length === 2 && operands.every(isMongoDbFieldPath)
    ? [operands[0].slice(1), operands[1].slice(1)]
    : null;
