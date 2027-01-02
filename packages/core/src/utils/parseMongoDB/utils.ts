import type { DefaultOperatorName } from '../../types';
import { isPojo } from '../misc';
import { objectKeys } from '../objectUtils';
import type { MongoDbSupportedOperators } from './types';

export const getRegExStr = (re: string | RegExp): string =>
  typeof re === 'string' ? re : re.source;

export const isPrimitive = (v: unknown): v is string | number | bigint | boolean =>
  typeof v === 'string' || typeof v === 'number' || typeof v === 'bigint' || typeof v === 'boolean';

// String literals are matched so digits within them are skipped
const jsonStringOrNumber = /"[^"\\]*(?:\\.[^"\\]*)*"|-?\d+(?:\.\d+)?(?:[Ee][+-]?\d+)?/g;

/**
 * Replaces each string in `quoted` that is a number in `parsed` with a `bigint`. Iterative since
 * `JSON.parse` accepts deeper nesting than the call stack.
 */
const restoreBigInts = (parsed: unknown, quoted: unknown): unknown => {
  const root = [quoted];
  const stack: [source: object, target: object][] = [[[parsed], root]];
  while (stack.length > 0) {
    const [source, target] = stack.pop()!;
    const t = target as Record<string, unknown>;
    for (const [k, v] of Object.entries(source)) {
      if (typeof v === 'number' && typeof t[k] === 'string') t[k] = BigInt(t[k]);
      else if (v !== null && typeof v === 'object') stack.push([v, t[k] as object]);
    }
  }
  return root[0];
};

/**
 * `JSON.parse`, but integers outside the safe range of `number` are parsed as `bigint`s. (The
 * reviver's `context.source` isn't available in all runtimes.)
 */
export const parseJsonWithBigInts = (json: string): unknown => {
  const parsed: unknown = JSON.parse(json);
  const quoted = json.replaceAll(jsonStringOrNumber, m =>
    /^-?\d+$/.test(m) && !Number.isSafeInteger(Number(m)) ? `"${m}"` : m
  );
  return restoreBigInts(parsed, JSON.parse(quoted));
};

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

/** Field comparisons of a two-clause `$and`/`$or`, w/ or w/o `$expr` */
export const mergeExprClauses = (clauses: Record<string, unknown>[]): Record<string, unknown> => ({
  ...(clauses[0].$expr ?? clauses[0]),
  ...(clauses[1].$expr ?? clauses[1]),
});

export const isSingleKeyPair = (clauses: Record<string, unknown>[]): boolean =>
  clauses.length === 2 && clauses.every(c => objectKeys(c).length === 1);

/** Reads a `$gte`/`$lte` comparison of a field in `$expr` form */
export function getComparisonBound(
  op: string,
  operands: unknown
): { field: string; op: '$gte' | '$lte'; other: unknown } | null {
  if ((op !== '$gte' && op !== '$lte') || !Array.isArray(operands) || operands.length !== 2) {
    return null;
  }
  // Expression on the left
  const flip = isPojo(operands[0]);
  const [ref, other] = flip ? [operands[1], operands[0]] : operands;
  if (!isMongoDbFieldPath(ref)) return null;
  const boundOp: '$gte' | '$lte' = flip ? (op === '$gte' ? '$lte' : '$gte') : op;
  return { field: ref.slice(1), op: boundOp, other };
}
