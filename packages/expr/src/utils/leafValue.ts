import type { RuleType } from '@react-querybuilder/core';
import { isInt64Only, shouldRenderAsNumber, parseNumberForFormat } from '@react-querybuilder/core';
import type { ExpressionNode } from '../types';

type ValueNode = Extract<ExpressionNode, { kind: 'value' }>;

/**
 * Whether a `value` leaf should be rendered as a number: either explicitly typed
 * `'number'` or already a numeric JS type. Used to force number rendering even when
 * the format options don't enable `parseNumbers` (expressions are usually numeric).
 */
export const isNumericLeaf = (node: ValueNode): boolean =>
  node.valueType === 'number' || typeof node.value === 'number' || typeof node.value === 'bigint';

/**
 * Coerces a `value` leaf to the value that should be bound/emitted: a `number` when
 * appropriate (numeric-typed leaf or `parseNumbers` enabled), otherwise the raw value.
 */
export const coerceLeafValue = (
  node: ValueNode,
  parseNumbers?: boolean,
  bigIntOnOverflow?: boolean
): unknown => {
  const pn = isNumericLeaf(node) ? true : parseNumbers;
  return shouldRenderAsNumber(node.value, pn)
    ? parseNumberForFormat(node.value, { parseNumbers: pn, bigIntOnOverflow })
    : node.value;
};

/**
 * Literal right-hand side of a string operator (plain value or `value` node) as a string,
 * ignoring `valueType`. Serialize w/ `parseNumbers: false`. `undefined` for other operand types,
 * incl. nullish and object values (left as is).
 */
export const getStringLiteral = (
  rhs: ExpressionNode | undefined,
  rule: RuleType
): ValueNode | undefined => {
  const isLiteral = rhs ? rhs.kind === 'value' : (rule.valueSource ?? 'value') === 'value';
  if (!isLiteral) return undefined;
  const raw: unknown = rhs ? (rhs as ValueNode).value : rule.value;
  return (Array.isArray(raw) ? raw : [raw]).every(v =>
    /^(?:string|number|boolean|bigint)$/.test(typeof v)
  )
    ? { kind: 'value', value: `${raw}` }
    : undefined;
};

/** Converts `bigint`s to `number`s like the core "mongodb_query" processor, incl. in arrays */
export const toMongoNumber = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(v => toMongoNumber(v))
    : typeof value === 'bigint' && !isInt64Only(value)
      ? Number(value)
      : value;
