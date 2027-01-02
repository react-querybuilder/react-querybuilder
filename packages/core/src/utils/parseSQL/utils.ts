import type { DefaultCombinatorNameExtended, DefaultOperatorName } from '../../types';
import { lc } from '../misc';
import { parseNumber } from '../parseNumber';
import { applyBigIntOnOverflow } from '../parserUtils';
import type { ParseSQLOptions } from './parseSQL';
import type {
  AndOperator,
  ComparisonOperator,
  MixedAndXorOrList,
  OrOperator,
  SQLAndExpression,
  SQLExpression,
  SQLIdentifier,
  SQLLiteralValue,
  SQLOrExpression,
  SQLSignedNumberValue,
  SQLBitExpression,
  SQLFunctionCall,
  SQLPlaceHolder,
  SQLWhereObjectAny,
  SQLXorExpression,
  XorOperator,
} from './types';

export const isSQLLiteralValue = (v?: SQLWhereObjectAny): v is SQLLiteralValue =>
  v?.type === 'String' || v?.type === 'Number' || v?.type === 'Boolean';

export const isSQLSignedNumber = (v?: SQLWhereObjectAny): v is SQLSignedNumberValue =>
  v?.type === 'Prefix' && (v.prefix === '+' || v.prefix === '-') && v.value.type === 'Number';

export const isSQLLiteralOrSignedNumberValue = (
  v?: SQLWhereObjectAny
): v is SQLLiteralValue | SQLSignedNumberValue => isSQLLiteralValue(v) || isSQLSignedNumber(v);

export const isSQLIdentifier = (v?: SQLWhereObjectAny): v is SQLIdentifier =>
  v?.type === 'Identifier';

export const isSQLBitExpression = (v?: SQLWhereObjectAny): v is SQLBitExpression =>
  v?.type === 'BitExpression';

export const isSQLFunctionCall = (v?: SQLWhereObjectAny): v is SQLFunctionCall =>
  v?.type === 'FunctionCall';

export const isSQLPlaceHolder = (v?: SQLWhereObjectAny): v is SQLPlaceHolder =>
  v?.type === 'PlaceHolder';

/** An operand that is neither a bare identifier nor a (signed) literal nor a placeholder. */
export const isSQLExpressionOperand = (v?: SQLWhereObjectAny): boolean => {
  if (isSQLBitExpression(v) || isSQLFunctionCall(v)) return true;
  // Unwrap parentheses: `(a + b)` is an expression operand; `(price)` is not.
  if (v?.type === 'SimpleExprParentheses') {
    return isSQLExpressionOperand(v.value?.value?.[0]);
  }
  return false;
};

export const isWildcardsOnly = (sqlExpr: SQLExpression): boolean =>
  isSQLLiteralValue(sqlExpr) && sqlExpr.type === 'String' && /^["']?%+["']?$/.test(sqlExpr.value);

/**
 * Splits a `LIKE` pattern into its value and unescaped leading/trailing `%` wildcards.
 * Characters preceded by `escapeChar` (from an `ESCAPE` clause) are kept as literals
 * and the escape characters are removed. A trailing `escapeChar` w/ nothing to escape is
 * kept as a literal. `interiorWildcard` flags any other unescaped `%` or `_`.
 */
export const splitLikePattern = (
  pattern: string,
  escapeChar: string
): { value: string; leading: boolean; trailing: boolean; interiorWildcard: boolean } => {
  let value = '';
  let leading = false;
  let trailing = false;
  let interiorWildcard = false;
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === escapeChar) {
      value += i + 1 < pattern.length ? pattern[++i] : c;
    } else if (c === '%' && i === 0) {
      leading = true;
    } else if (c === '%' && i === pattern.length - 1) {
      trailing = true;
    } else {
      if (c === '%' || c === '_') interiorWildcard = true;
      value += c;
    }
  }
  return { value, leading, trailing, interiorWildcard };
};

const mysqlEscapeSequences: Record<string, string> = {
  '0': '\0',
  b: '\b',
  n: '\n',
  r: '\r',
  t: '\t',
  Z: '\x1A',
};

/**
 * Unescapes MySQL backslash sequences in a string literal (default `sql_mode`). `\%` and `\_`
 * keep the backslash, as in MySQL, so they still escape `LIKE` wildcards.
 *
 * @see https://dev.mysql.com/doc/refman/8.4/en/string-literals.html
 */
export const unescapeMySQLString = (s: string): string =>
  s.replaceAll(/\\(.)/gs, (m, c: string) =>
    c === '%' || c === '_' ? m : (mysqlEscapeSequences[c] ?? c)
  );

// oxlint-disable-next-line typescript/no-explicit-any
export const getParamString = (param: any, { preset }: ParseSQLOptions = {}): string => {
  switch (typeof param) {
    case 'number':
      return `${param}`;
    case 'boolean':
      return param ? 'TRUE' : 'FALSE';
    default:
      // Keep backslashes literal after MySQL string unescaping
      return `'${preset === 'mysql' ? `${param}`.replaceAll('\\', '\\\\') : param}'`;
  }
};

export const getFieldName = (f: string | SQLIdentifier): string => {
  const fieldName = typeof f === 'string' ? f : f.value;

  if (fieldName.startsWith('`') && fieldName.endsWith('`')) {
    return fieldName.replaceAll(/(^`|`$)/g, '').replaceAll('``', '`');
  } else if (fieldName.startsWith('"') && fieldName.endsWith('"')) {
    return fieldName.replaceAll(/(^"|"$)/g, '').replaceAll('""', '"');
  } else if (fieldName.startsWith('[') && fieldName.endsWith(']')) {
    return fieldName.replaceAll(/(^\[|]$)/g, '').replaceAll(']]', ']');
  }

  return fieldName;
};

const normalizeCombinator = (c: AndOperator | OrOperator | XorOperator) =>
  lc(c.replace('&&', 'and').replace('||', 'or')) as DefaultCombinatorNameExtended;

export const normalizeOperator = (op: ComparisonOperator, flip?: boolean): DefaultOperatorName => {
  if (flip) {
    if (op === '<') return '>';
    if (op === '<=') return '>=';
    if (op === '>') return '<';
    if (op === '>=') return '<=';
  }
  if (op === '<>') return '!=';
  return op;
};

export const evalSQLLiteralValue = (
  valueObj: SQLLiteralValue | SQLSignedNumberValue,
  { bigIntOnOverflow, preset }: ParseSQLOptions = {}
  // oxlint-disable-next-line typescript/no-explicit-any
): any => {
  if (valueObj.type === 'String') {
    const valueString: string = valueObj.value;
    if (
      (valueString.startsWith(`'`) && valueString.endsWith(`'`)) ||
      (valueString.startsWith(`"`) && valueString.endsWith(`"`))
    ) {
      const innerString = valueString.slice(1, -1).replaceAll(/''/gm, "'");
      return preset === 'mysql' ? unescapeMySQLString(innerString) : innerString;
    }
    // Theoretically we should never get here since all strings will be wrapped in
    // single or double quotes, but if we do get here we return the string as is.
    return valueString;
  } else if (valueObj.type === 'Boolean') {
    return lc(valueObj.value) === 'true';
  }
  const signed = isSQLSignedNumber(valueObj);
  const sign = signed ? valueObj.prefix : '';
  const text: string = signed ? valueObj.value.value : valueObj.value;
  // `numericQuantity` doesn't parse hex
  if (/^0x/i.test(text)) {
    const n = applyBigIntOnOverflow(Number(text), text, bigIntOnOverflow);
    return sign === '-' ? -n : n;
  }
  return parseNumber(`${sign}${text}`, { parseNumbers: true, bigIntOnOverflow });
};

export const generateFlatAndOrList = (
  expr: SQLAndExpression | SQLOrExpression | SQLXorExpression
): (DefaultCombinatorNameExtended | SQLExpression)[] => {
  const combinator = normalizeCombinator(expr.operator);
  if (
    expr.left.type === 'AndExpression' ||
    expr.left.type === 'OrExpression' ||
    expr.left.type === 'XorExpression'
  ) {
    return [...generateFlatAndOrList(expr.left), combinator, expr.right];
  }
  return [expr.left, combinator, expr.right];
};

export const generateMixedAndXorOrList = (
  expr: SQLAndExpression | SQLOrExpression | SQLXorExpression
): MixedAndXorOrList => {
  const arr = generateFlatAndOrList(expr);
  let currentLevel = 0;
  const orArray: MixedAndXorOrList = { combinator: 'or', expressions: [] };
  let xorArray: MixedAndXorOrList = { combinator: 'xor', expressions: [] };
  let andArray: MixedAndXorOrList = { combinator: 'and', expressions: [] };

  for (let i = 0; i < arr.length - 2; i += 2) {
    let levelDelta = 0;

    // v8 ignore else
    if (arr[i + 1] === 'and') {
      levelDelta = 2 - currentLevel;
    } else if (arr[i + 1] === 'xor') {
      levelDelta = 1 - currentLevel;
    } else if (arr[i + 1] === 'or') {
      levelDelta = 0 - currentLevel;
    }

    if (levelDelta > 0) {
      for (let d = 0; d < levelDelta; d++) {
        currentLevel += 1;
        // v8 ignore else
        if (currentLevel === 1) {
          xorArray = { combinator: 'xor', expressions: [] };
          if (levelDelta === 1) {
            xorArray.expressions.push(arr[i] as SQLExpression);
            if (i >= arr.length - 3 || arr[i + 3] === 'xor') {
              xorArray.expressions.push(arr[i + 2] as SQLExpression);
            }
          }
        } else if (currentLevel === 2) {
          andArray = { combinator: 'and', expressions: [] };
          andArray.expressions.push(arr[i] as SQLExpression, arr[i + 2] as SQLExpression);
        }
      }
    } else if (levelDelta < 0) {
      for (let d = 0; d > levelDelta; d--) {
        currentLevel -= 1;
        // v8 ignore else
        if (currentLevel === 1) {
          xorArray.expressions.push(andArray);
          if (levelDelta === -1) {
            xorArray.expressions.push(arr[i + 2] as SQLExpression);
          }
        } else if (currentLevel === 0) {
          orArray.expressions.push(xorArray);
          if (i >= arr.length - 3) {
            orArray.expressions.push(arr[i + 2] as SQLExpression);
          }
        }
      }
    } else {
      // If here, then levelDelta === 0
      switch (currentLevel) {
        case 0: {
          if (i === 0 || (i > 3 && arr[i - 3] !== 'or')) {
            orArray.expressions.push(arr[i] as SQLExpression);
          }
          if (i >= arr.length - 3 || arr[i + 3] === 'or') {
            orArray.expressions.push(arr[i + 2] as SQLExpression);
          }
          break;
        }
        case 1: {
          xorArray.expressions.push(arr[i + 2] as SQLExpression);
          break;
        }
        case 2: {
          andArray.expressions.push(arr[i + 2] as SQLExpression);
          break;
        }
      }
    }
  }

  // Close up shop
  if (currentLevel === 2) {
    xorArray.expressions.push(andArray);
    currentLevel -= 1;
  }
  if (currentLevel === 1) {
    orArray.expressions.push(xorArray);
    currentLevel -= 1;
  }

  // Collapse single-element arrays, in case there are only AND, only XOR, or only XOR/AND combinators
  if (orArray.expressions.length === 1 && 'combinator' in orArray.expressions[0]) {
    return orArray.expressions[0].expressions.length === 1 &&
      'combinator' in orArray.expressions[0].expressions[0]
      ? (orArray.expressions[0].expressions[0] as MixedAndXorOrList)
      : (orArray.expressions[0] as MixedAndXorOrList);
  }

  const returnArray: MixedAndXorOrList = { combinator: 'or', expressions: [] };

  // Collapse multi-element arrays, in case XOR level is unnecessary
  for (const o of orArray.expressions) {
    if ('combinator' in o) {
      // If here, then o is an XOR structure
      if ('combinator' in o.expressions[0] && o.expressions.length === 1) {
        // If here, then o.expressions[0] is an AND structure
        // that should supplant its parent XOR structure
        returnArray.expressions.push(o.expressions[0]);
      } else {
        returnArray.expressions.push(o);
      }
    } else {
      returnArray.expressions.push(o);
    }
  }

  return returnArray;
};
