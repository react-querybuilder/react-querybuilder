import type { DefaultCombinatorName, DefaultOperatorName } from '../../types';
import type {
  JSONataAnd,
  JSONataBinaryNode,
  JSONataBlock,
  JSONataBoolean,
  JSONataContains,
  JSONataEqual,
  JSONataExprNode,
  JSONataGreaterThan,
  JSONataGreaterThanOrEqual,
  JSONataIdentifier,
  JSONataIn,
  JSONataLessThan,
  JSONataLessThanOrEqual,
  JSONataList,
  JSONataName,
  JSONataNot,
  JSONataNotEqual,
  JSONataNull,
  JSONataNegative,
  JSONataNumber,
  JSONataOr,
  JSONataPath,
  JSONataRegex,
  JSONataString,
  JSONataToMillis,
} from './types';

// oxlint-disable-next-line typescript/no-explicit-any
type Any = any;

export const isJSONataExprNode = (expr: Any): expr is JSONataExprNode => {
  return expr && typeof expr === 'object' && typeof expr.type === 'string';
};
const isJSONataBinaryNode = (expr: Any): expr is JSONataBinaryNode =>
  isJSONataExprNode(expr) && expr.type === 'binary';

// Identifiers
export const isJSONataPath = (expr: Any): expr is JSONataPath =>
  isJSONataExprNode(expr) &&
  expr.type === 'path' &&
  Array.isArray(expr.steps) &&
  expr.steps.length > 0 &&
  isJSONataExprNode(expr.steps[0]);
export const isJSONataName = (expr: Any): expr is JSONataName =>
  isJSONataExprNode(expr) &&
  expr.type === 'name' &&
  typeof expr.value === 'string' &&
  expr.value.length > 0;
export const isJSONataIdentifier = (expr: Any): expr is JSONataIdentifier =>
  isJSONataPath(expr) && expr.steps.every(v => isJSONataName(v));

// Groups
export const isJSONataBlock = (expr: Any): expr is JSONataBlock =>
  isJSONataExprNode(expr) &&
  expr.type === 'block' &&
  Array.isArray(expr.expressions) &&
  expr.expressions.length > 0 &&
  isJSONataExprNode(expr.expressions[0]);

// Values
export const isJSONataString = (expr: Any): expr is JSONataString =>
  isJSONataExprNode(expr) && expr.type === 'string' && typeof expr.value === 'string';
export const isJSONataNegative = (expr: Any): expr is JSONataNegative =>
  isJSONataExprNode(expr) &&
  expr.type === 'unary' &&
  (expr.value as unknown) === '-' &&
  Object.keys(expr).every(k => ['type', 'value', 'position', 'expression'].includes(k));
export const isJSONataNumber = (expr: Any): expr is JSONataNumber =>
  isJSONataExprNode(expr) &&
  expr.type === 'number' &&
  (typeof expr.value === 'number' || typeof expr.value === 'bigint');

/** Replaces unsafe integers (already rounded by `jsonata`) with `bigint`s from the source. */
export const restoreJSONataBigInts = (expr: Any, source: string): void => {
  if (Array.isArray(expr)) {
    for (const e of expr) restoreJSONataBigInts(e, source);
  } else if (isJSONataNumber(expr)) {
    const num = expr.value as number;
    if (!Number.isInteger(num) || Number.isSafeInteger(num)) return;
    // `position` is the end of the literal; sign is a separate token
    let start = expr.position!;
    while (/\d/.test(source.charAt(start - 1))) start--;
    const digits = source.slice(start, expr.position);
    // Decimal places can match the rounded value
    if (/\d\./.test(source.slice(Math.max(start - 2, 0), start))) return;
    // Exponents can't
    if (Number(digits) === Math.abs(num)) expr.value = num < 0 ? -BigInt(digits) : BigInt(digits);
  } else if (isJSONataExprNode(expr)) {
    // All children, e.g. unary `-` uses `expression`
    for (const child of Object.values(expr)) restoreJSONataBigInts(child, source);
  }
};
export const isJSONataBoolean = (expr: Any): expr is JSONataBoolean =>
  isJSONataExprNode(expr) && expr.type === 'value' && typeof expr.value === 'boolean';
export const isJSONataNull = (expr: Any): expr is JSONataNull =>
  isJSONataExprNode(expr) && expr.type === 'value' && expr.value === null;
export const isJSONataRegex = (expr: Any): expr is JSONataRegex =>
  isJSONataExprNode(expr) && expr.type === 'regex' && expr.value instanceof RegExp;

// Combinators
export const isJSONataAnd = (expr: Any): expr is JSONataAnd =>
  isJSONataBinaryNode(expr) && expr.value === 'and';
export const isJSONataOr = (expr: Any): expr is JSONataOr =>
  isJSONataBinaryNode(expr) && expr.value === 'or';

// Operators
export const isJSONataEqual = (expr: Any): expr is JSONataEqual =>
  isJSONataBinaryNode(expr) && expr.value === '=';
export const isJSONataNotEqual = (expr: Any): expr is JSONataNotEqual =>
  isJSONataBinaryNode(expr) && expr.value === '!=';
export const isJSONataGreaterThan = (expr: Any): expr is JSONataGreaterThan =>
  isJSONataBinaryNode(expr) && expr.value === '>';
export const isJSONataGreaterThanOrEqual = (expr: Any): expr is JSONataGreaterThanOrEqual =>
  isJSONataBinaryNode(expr) && expr.value === '>=';
export const isJSONataLessThan = (expr: Any): expr is JSONataLessThan =>
  isJSONataBinaryNode(expr) && expr.value === '<';
export const isJSONataLessThanOrEqual = (expr: Any): expr is JSONataLessThanOrEqual =>
  isJSONataBinaryNode(expr) && expr.value === '<=';
export const isJSONataIn = (expr: Any): expr is JSONataIn =>
  isJSONataBinaryNode(expr) &&
  expr.value === 'in' &&
  isJSONataPath(expr.lhs) &&
  isJSONataList(expr.rhs);

// Functions
export const isJSONataNot = (expr: Any): expr is JSONataNot =>
  isJSONataExprNode(expr) &&
  expr.type === 'function' &&
  expr.value === '(' &&
  Array.isArray(expr.arguments) &&
  isJSONataExprNode(expr.arguments[0]) &&
  isJSONataExprNode(expr.procedure) &&
  expr.procedure.value === 'not' &&
  expr.procedure.type === 'variable';
export const isJSONataContains = (expr: Any): expr is JSONataContains =>
  isJSONataExprNode(expr) &&
  expr.type === 'function' &&
  expr.value === '(' &&
  Array.isArray(expr.arguments) &&
  expr.arguments.length >= 2 &&
  isJSONataExprNode(expr.arguments[0]) &&
  isJSONataExprNode(expr.procedure) &&
  expr.procedure.value === 'contains' &&
  expr.procedure.type === 'variable';
export const isJSONataToMillis = (expr: Any): expr is JSONataToMillis =>
  isJSONataExprNode(expr) &&
  expr.type === 'function' &&
  expr.value === '(' &&
  Array.isArray(expr.arguments) &&
  expr.arguments.length > 0 &&
  isJSONataString(expr.arguments[0]) &&
  isJSONataExprNode(expr.procedure) &&
  expr.procedure.value === 'toMillis' &&
  expr.procedure.type === 'variable';

// Miscellaneous
export const isJSONataList = (expr: Any): expr is JSONataList =>
  isJSONataExprNode(expr) &&
  expr.type === 'unary' &&
  expr.value === '[' &&
  Array.isArray(expr.expressions);
export const isJSONataPrimitive = (expr: Any): boolean => {
  return (
    isJSONataString(expr) ||
    isJSONataNumber(expr) ||
    isJSONataBoolean(expr) ||
    isJSONataNull(expr) ||
    isJSONataToMillis(expr)
  );
};
export const isJSONataPrimitiveList = (expr: Any): boolean =>
  isJSONataList(expr) && expr.expressions.every(v => isJSONataPrimitive(v));
export const isJSONataIdentifierList = (expr: Any): boolean =>
  isJSONataList(expr) &&
  expr.expressions.length > 0 &&
  expr.expressions.every(v => isJSONataIdentifier(v));
export const isJSONataValidValue = (expr: Any): boolean =>
  isJSONataPrimitive(expr) ||
  isJSONataRegex(expr) ||
  isJSONataIdentifier(expr) ||
  isJSONataPrimitiveList(expr) ||
  isJSONataIdentifierList(expr) ||
  isJSONataToMillis(expr);
export const isJSONataComparison = (
  expr: Any
): expr is
  | JSONataEqual
  | JSONataNotEqual
  | JSONataGreaterThan
  | JSONataGreaterThanOrEqual
  | JSONataLessThan
  | JSONataLessThanOrEqual =>
  isJSONataEqual(expr) ||
  isJSONataNotEqual(expr) ||
  isJSONataGreaterThan(expr) ||
  isJSONataGreaterThanOrEqual(expr) ||
  isJSONataLessThan(expr) ||
  isJSONataLessThanOrEqual(expr);

// Arithmetic infix operators eligible as expression operands
const jsonataArithmeticOperators = new Set(['+', '-', '*', '/', '%']);

/**
 * A JSONata comparison operand that is a candidate expression subtree: an arithmetic infix node
 * (`+ - * / %`) or a function-call node (excluding the `not`/`contains` predicates handled
 * elsewhere). The expr-supplied `getExpression` handler decides whether it maps to a known
 * function.
 */
export const isJSONataExpressionOperand = (expr: Any): expr is JSONataExprNode => {
  if (!isJSONataExprNode(expr)) return false;
  // Unwrap parenthesized single-expression blocks (e.g. `(cost * 2)`)
  if (isJSONataBlock(expr) && expr.expressions.length === 1 && isPlainNode(expr))
    return isJSONataExpressionOperand(expr.expressions[0]);
  if (isJSONataBinaryNode(expr) && jsonataArithmeticOperators.has(expr.value)) return true;
  return (
    expr.type === 'function' &&
    expr.value === '(' &&
    isJSONataExprNode(expr.procedure) &&
    expr.procedure.type === 'variable' &&
    typeof expr.procedure.value === 'string' &&
    expr.procedure.value !== 'not' &&
    expr.procedure.value !== 'contains'
  );
};

const plainNodeKeys = new Set(['type', 'value', 'position', 'expressions', 'lhs', 'rhs']);

/** Node has no predicate, grouping, or other modifiers */
export const isPlainNode = (expr: Any): boolean =>
  Object.keys(expr).every(k => plainNodeKeys.has(k));

/** `(1/0)` etc. (as emitted by `formatQuery`) → non-finite number node; else unchanged */
export const foldJSONataNonFinite = (expr: Any): Any => {
  if (isJSONataBlock(expr) && expr.expressions.length === 1 && isPlainNode(expr)) {
    const inner = foldJSONataNonFinite(expr.expressions[0]);
    return isJSONataNumber(inner) &&
      typeof inner.value === 'number' &&
      !Number.isFinite(inner.value)
      ? inner
      : expr;
  }
  if (isJSONataBinaryNode(expr) && (expr.value as string) === '/') {
    const { lhs, rhs } = expr as Any;
    if (
      isJSONataNumber(lhs) &&
      isJSONataNumber(rhs) &&
      isPlainNode(lhs) &&
      isPlainNode(rhs) &&
      rhs.value === 0 &&
      [-1, 0, 1].includes(lhs.value as number)
    ) {
      return { ...lhs, value: (lhs.value as number) / rhs.value };
    }
  }
  return expr;
};

export const getValidValue = (expr: Any): Any => {
  if (isJSONataToMillis(expr)) {
    return getValidValue(expr.arguments[0]);
  } else if (isJSONataIdentifier(expr)) {
    return getFieldFromPath(expr);
  } else if (isJSONataPrimitiveList(expr)) {
    return expr.expressions.map((v: Any) => getValidValue(v));
  } else if (isJSONataIdentifierList(expr)) {
    return expr.expressions.map((v: Any) => getFieldFromPath(v));
  } else if (isJSONataRegex(expr)) {
    // Pattern only; flags dropped (consistent w/ other parsers, keeps query serializable)
    return expr.value.source;
  }
  return expr.value;
};

export const getFieldFromPath = (path: JSONataPath): string =>
  isJSONataIdentifier(path)
    ? path.steps.map(s => s.value).join('.')
    : /* v8 ignore next -- @preserve */ '';

const substringNodeKeys = new Set([
  'type',
  'value',
  'position',
  'lhs',
  'rhs',
  'arguments',
  'procedure',
  'steps',
  'id',
  'lbp',
]);
const isUnmodifiedSubstringNode = (node: Any): node is JSONataExprNode =>
  isJSONataExprNode(node) &&
  Object.entries(node).every(([k, v]) => substringNodeKeys.has(k) || v === undefined);
const isSubstringField = (node: Any): node is JSONataIdentifier =>
  isJSONataIdentifier(node) &&
  isUnmodifiedSubstringNode(node) &&
  node.steps.every(isUnmodifiedSubstringNode);

const getSubstringCallArgs = (node: Any, name: string): JSONataExprNode[] =>
  isUnmodifiedSubstringNode(node) &&
  node.type === 'function' &&
  node.value === '(' &&
  Array.isArray(node.arguments) &&
  isUnmodifiedSubstringNode(node.procedure) &&
  node.procedure.type === 'variable' &&
  node.procedure.value === name
    ? node.arguments
    : [];

const isLengthOfField = (node: Any, field: string): boolean => {
  const args = getSubstringCallArgs(node, 'length');
  return args.length === 1 && isSubstringField(args[0]) && getFieldFromPath(args[0]) === field;
};

/** Reverses the field-to-field `beginsWith`/`endsWith` patterns generated by `formatQuery`. */
export const getJSONataFieldSubstring = (
  lhs: JSONataExprNode,
  rhs: JSONataExprNode
): {
  field: string;
  operator: 'beginsWith' | 'endsWith';
  value: string;
  valueSource: 'field';
} | null => {
  const args = getSubstringCallArgs(lhs, 'substring');
  const [source, start, length] = args;
  if (!isSubstringField(source) || !isSubstringField(rhs)) return null;

  const field = getFieldFromPath(source);
  const value = getFieldFromPath(rhs);
  if (
    args.length === 3 &&
    isJSONataNumber(start) &&
    isUnmodifiedSubstringNode(start) &&
    start.value === 0 &&
    isLengthOfField(length, value)
  ) {
    return { field, operator: 'beginsWith', value, valueSource: 'field' };
  }
  if (
    args.length === 2 &&
    isJSONataBinaryNode(start) &&
    (start.value as string) === '-' &&
    isUnmodifiedSubstringNode(start) &&
    isLengthOfField(start.lhs, field) &&
    isLengthOfField(start.rhs, value)
  ) {
    return { field, operator: 'endsWith', value, valueSource: 'field' };
  }
  return null;
};

export const normalizeOperator = (
  opType: DefaultOperatorName,
  flip?: boolean
): DefaultOperatorName => {
  if (flip) {
    if (opType === '<') return '>';
    if (opType === '<=') return '>=';
    if (opType === '>') return '<';
    if (opType === '>=') return '<=';
  }
  return opType;
};

export const negatedLikeOperators: Record<
  Extract<DefaultOperatorName, 'beginsWith' | 'contains' | 'endsWith'>,
  DefaultOperatorName
> = {
  contains: 'doesNotContain',
  beginsWith: 'doesNotBeginWith',
  endsWith: 'doesNotEndWith',
} satisfies Record<
  Extract<DefaultOperatorName, 'beginsWith' | 'contains' | 'endsWith'>,
  DefaultOperatorName
>;

export const generateFlatAndOrList = (
  expr: JSONataExprNode
): (DefaultCombinatorName | JSONataExprNode)[] => {
  // v8 ignore else
  if (isJSONataAnd(expr) || isJSONataOr(expr)) {
    const { lhs, rhs, value: combinator } = expr;
    if (isJSONataAnd(lhs) || isJSONataOr(lhs)) {
      return [...generateFlatAndOrList(lhs), combinator, rhs];
    }
    return [lhs, combinator, rhs];
  }
  // v8 ignore next
  return [];
};

export const generateMixedAndOrList = (
  expr: JSONataAnd | JSONataOr
): (JSONataExprNode | DefaultCombinatorName | (JSONataExprNode | 'and')[])[] => {
  const arr = generateFlatAndOrList(expr);
  const returnArray: (DefaultCombinatorName | JSONataExprNode | ('and' | JSONataExprNode)[])[] = [];
  let startIndex = 0;
  for (let i = 0; i < arr.length; i += 2) {
    if (arr[i + 1] === 'and') {
      startIndex = i;
      let j = 1;
      while (arr[startIndex + j] === 'and') {
        i += 2;
        j += 2;
      }
      const tempAndArray = arr.slice(startIndex, i + 1) as ('and' | JSONataExprNode)[];
      returnArray.push(tempAndArray);
      i -= 2;
    } else if (arr[i + 1] === 'or') {
      if (i === 0 || i === arr.length - 3) {
        if (i === 0 || arr[i - 1] === 'or') {
          returnArray.push(arr[i]);
        }
        returnArray.push(arr[i + 1]);
        if (i === arr.length - 3) {
          returnArray.push(arr[i + 2]);
        }
      } else {
        if (arr[i - 1] === 'and') {
          returnArray.push(arr[i + 1]);
        } else {
          returnArray.push(arr[i], arr[i + 1]);
        }
      }
    }
  }
  if (returnArray.length === 1 && Array.isArray(returnArray[0])) {
    // If length is 1, then the only element is an AND array so just return that
    return returnArray[0];
  }
  return returnArray;
};
