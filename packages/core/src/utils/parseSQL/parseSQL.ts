import type {
  DefaultOperatorName,
  DefaultRuleGroupArray,
  DefaultRuleGroupICArray,
  DefaultRuleGroupType,
  DefaultRuleGroupTypeAny,
  DefaultRuleGroupTypeIC,
  DefaultRuleType,
  ExpressionNode,
  SQLPreset,
} from '../../types';
import type { ParserCommonOptions } from '../../types/import';
import type { Except } from '../../types/typeUtils';
import { joinWith } from '../arrayUtils';
import { convertToIC } from '../convertQuery';
import { isRuleGroup } from '../isRuleGroup';
import {
  canonicalNumber,
  combineConstants,
  createOmissionTracker,
  isMergeableRange,
  splitRange,
  emptyGroup,
  evalNumberComparison,
  fieldIsValidUtil,
  getFieldsArray,
  isOneLiteral,
  negateConstant,
  negateGroup,
  shouldParseRegex,
} from '../parserUtils';
import { prepareRuleGroup } from '../prepareQueryObjects';
import { SQLParser } from './sqlParser';
import type {
  MixedAndXorOrList,
  ParsedSQL,
  ParseSQLExpressionContext,
  SQLExpression,
  SQLExpressionOperand,
  SQLFunctionCall,
  SQLIdentifier,
  SQLStringValue,
  SQLWhereObjectAny,
} from './types';
import {
  evalSQLLiteralValue,
  generateFlatAndOrList,
  generateMixedAndXorOrList,
  getFieldName,
  getParamString,
  isSQLExpressionOperand,
  isSQLIdentifier,
  isSQLLiteralOrSignedNumberValue,
  isSQLPlaceHolder,
  normalizeOperator,
  splitLikePattern,
} from './utils';

/**
 * Rewrites named (`:name`, or any configured prefix) and positional (`?`) parameter
 * placeholders into the grammar's native `${name}` form so they surface as `PlaceHolder`
 * nodes. Positional placeholders are named by 1-based ordinal. Skips string/quoted-identifier
 * literals so placeholder-like text inside them is preserved.
 */
// v8 ignore next -- @preserve
const normalizeParameterPlaceholders = (
  str: string,
  prefixes: string[],
  positional: boolean
): string => {
  let out = '';
  let quote = '';
  let ordinal = 0;
  for (let i = 0; i < str.length;) {
    const c = str[i];
    if (quote) {
      out += c;
      if (c === quote) {
        if (str[i + 1] === quote) {
          out += str[i + 1];
          i += 2;
          continue;
        }
        quote = '';
      }
      i++;
      continue;
    }
    if (c === `'` || c === `"` || c === '`') {
      quote = c;
      out += c;
      i++;
      continue;
    }
    if (positional && c === '?') {
      ordinal++;
      out += `\${${ordinal}}`;
      i++;
      continue;
    }
    let matched = false;
    for (const p of prefixes) {
      if (p.length > 0 && str.startsWith(p, i)) {
        const m = /^([A-Za-z_$][\w$]*)/.exec(str.slice(i + p.length));
        if (m) {
          out += `\${${m[1]}}`;
          i += p.length + m[1].length;
          matched = true;
          break;
        }
      }
    }
    if (matched) continue;
    out += c;
    i++;
  }
  return out;
};

/** Number literal and its sign, w/ or w/o parentheses and unary `+`/`-` */
const getNumberLiteral = (
  expr: SQLExpression | SQLExpressionOperand
): { text: string; negative: boolean } | undefined => {
  if (expr.type === 'Number') return { text: expr.value, negative: false };
  if (expr.type === 'SimpleExprParentheses') {
    const [inner, ...rest] = expr.value.value;
    return rest.length === 0 ? getNumberLiteral(inner) : undefined;
  }
  if (expr.type !== 'Prefix' || (expr.prefix !== '+' && expr.prefix !== '-')) return undefined;
  const literal = getNumberLiteral(expr.value);
  return literal && { ...literal, negative: literal.negative !== (expr.prefix === '-') };
};

const isOne = (expr: SQLExpression | SQLExpressionOperand) => {
  const literal = getNumberLiteral(expr);
  return !!literal && !literal.negative && isOneLiteral(literal.text);
};

// `1 = 1`, w/ or w/o parentheses
const isMatchAll = (expr: SQLExpression): boolean =>
  expr.type === 'SimpleExprParentheses'
    ? expr.value.value.length === 1 && isMatchAll(expr.value.value[0])
    : expr.type === 'ComparisonBooleanPrimary' &&
      expr.operator === '=' &&
      isOne(expr.left) &&
      isOne(expr.right);

/** Canonical form of a number literal (see {@link getNumberLiteral}) */
const getNumber = (expr: SQLExpression): string | undefined => {
  const literal = getNumberLiteral(expr);
  if (!literal) return undefined;
  const n = canonicalNumber(literal.text);
  // `NUMERIC` tokens are never signed; `-` lexes first
  return literal.negative && n !== '0' ? `-${n}` : n;
};

/** Evaluates `false`, `1 = 0`, etc., w/ or w/o parentheses and `NOT` */
const getConstant = (expr: SQLExpression | MixedAndXorOrList): boolean | undefined => {
  if ('combinator' in expr) {
    const { combinator, expressions } = expr as MixedAndXorOrList;
    return combineConstants(
      combinator,
      expressions.map(x => getConstant(x))
    );
  }
  switch (expr.type) {
    case 'AndExpression':
    case 'OrExpression':
    case 'XorExpression':
      return getConstant(generateMixedAndXorOrList(expr));
    case 'Boolean':
      return /^true$/i.test(`${expr.value}`);
    case 'NotExpression':
      return negateConstant(getConstant(expr.value));
    case 'SimpleExprParentheses':
      return expr.value.value.length === 1 ? getConstant(expr.value.value[0]) : undefined;
    case 'ComparisonBooleanPrimary': {
      const left = getNumber(expr.left);
      const right = getNumber(expr.right);
      return left === undefined || right === undefined
        ? undefined
        : evalNumberComparison(normalizeOperator(expr.operator), left, right);
    }
    default:
      return undefined;
  }
};

// `IN (..., NULL)` may be unknown instead of false, which matters under `NOT` and `XOR`
const hasNullInList = (root: unknown): boolean => {
  // Iterative since long arithmetic chains nest deeply
  const stack = [root];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node || typeof node !== 'object') continue;
    const { type, right } = node as SQLWhereObjectAny;
    if (
      type === 'InExpressionListPredicate' &&
      (right.value as SQLWhereObjectAny[]).some(v => v.type === 'Null')
    ) {
      return true;
    }
    for (const child of Object.values(node)) stack.push(child);
  }
  return false;
};

/**
 * Options object for {@link parseSQL}.
 */
export interface ParseSQLOptions extends ParserCommonOptions {
  paramPrefix?: string;
  // oxlint-disable-next-line typescript/no-explicit-any
  params?: any[] | Record<string, any>;
  /**
   * Handler that converts a non-identifier/non-literal SQL operand subtree (arithmetic
   * {@link SQLExpressionOperand BitExpression} / FunctionCall / parenthesized) into an
   * {@link ExpressionNode}. Return `null` to reject (the rule is dropped). Supplied by
   * `@react-querybuilder/expr` (`expressionParserSQL`). When omitted, expression operands
   * are ignored (current behavior — rule dropped).
   */
  getExpression?: (
    node: SQLExpressionOperand,
    ctx: ParseSQLExpressionContext
  ) => ExpressionNode | null;
  /**
   * When set, parameter placeholders are retained as `valueSource: 'parameter'` rules
   * (value = placeholder name) instead of being dropped. Placeholders whose name is
   * supplied via {@link ParseSQLOptions.params} are still substituted to literals first.
   *
   * - `true` — accept the default named prefix `':'` and positional `'?'`.
   * - `{ prefix }` — one or more named prefixes to accept (e.g. `':'`, `'@'`, `'$'`).
   * - `{ positional }` — enable/disable positional `?` (default enabled).
   */
  parseParameters?: boolean | { prefix?: string | string[]; positional?: boolean };
  /**
   * SQL dialect of the input, matching `formatQuery`'s `preset` option. Only "mysql" currently
   * changes parsing: backslash escape sequences in string literals are unescaped (default
   * `sql_mode`, not `NO_BACKSLASH_ESCAPES`), and `\` is the default `LIKE` escape character.
   *
   * @default undefined
   */
  preset?: SQLPreset;
}
/**
 * Converts a SQL `SELECT` statement into a query suitable for the
 * {@link react-querybuilder!QueryBuilder QueryBuilder} component's `query` or `defaultQuery` props
 * ({@link index!DefaultRuleGroupType DefaultRuleGroupType}).
 */
function parseSQL(sql: string): DefaultRuleGroupType;
/**
 * Converts a SQL `SELECT` statement into a query suitable for the
 * {@link react-querybuilder!QueryBuilder QueryBuilder} component's `query` or `defaultQuery` props
 * ({@link index!DefaultRuleGroupType DefaultRuleGroupType}).
 */
function parseSQL(
  sql: string,
  options: Except<ParseSQLOptions, 'independentCombinators'> & {
    independentCombinators?: false;
  }
): DefaultRuleGroupType;
/**
 * Converts a SQL `SELECT` statement into a query suitable for the
 * {@link react-querybuilder!QueryBuilder QueryBuilder} component's `query` or `defaultQuery` props
 * ({@link index!DefaultRuleGroupType DefaultRuleGroupType}).
 */
function parseSQL(
  sql: string,
  options: Except<ParseSQLOptions, 'independentCombinators'> & {
    independentCombinators: true;
  }
): DefaultRuleGroupTypeIC;
function parseSQL(sql: string, options: ParseSQLOptions = {}): DefaultRuleGroupTypeAny {
  const {
    params,
    paramPrefix,
    independentCombinators,
    fields,
    getValueSources,
    bigIntOnOverflow,
    getExpression,
    parseParameters,
    preset,
  } = options;

  let sqlString = /^\s*select\b/i.test(sql)
    ? sql
    : /^\s*where\b/i.test(sql)
      ? `SELECT * FROM t ${sql}`
      : `SELECT * FROM t WHERE ${sql}`;
  let ic = false;
  const fieldsFlat = getFieldsArray(fields);

  ic = !!independentCombinators;
  /* v8 ignore else -- @preserve */
  if (params) {
    if (Array.isArray(params)) {
      let i = 0;
      sqlString = sqlString.replaceAll('?', () => {
        const paramString = getParamString(params[i], { preset });
        i++;
        return paramString;
      });
    } else {
      const keys = Object.keys(params);
      const prefix = paramPrefix ?? ':';
      for (const p of keys) {
        sqlString = sqlString.replaceAll(
          new RegExp(`\\${prefix}${p}\\b`, 'ig'),
          getParamString(params[p], { preset })
        );
      }
    }
  }

  if (parseParameters) {
    const cfg = parseParameters === true ? {} : parseParameters;
    const pre = cfg.prefix ?? ':';
    const prefixes = Array.isArray(pre) ? pre : [pre];
    const positional = cfg.positional ?? true;
    sqlString = normalizeParameterPlaceholders(sqlString, prefixes, positional);
  }

  const fieldIsValid = (
    fieldName: string,
    operator: DefaultOperatorName,
    subordinateFieldName?: string
  ) =>
    fieldIsValidUtil({
      fieldName,
      fieldsFlat,
      operator,
      subordinateFieldName,
      getValueSources,
    });

  const exprCtx: ParseSQLExpressionContext = {
    bigIntOnOverflow,
    preset,
    fieldExists: fieldName => fieldsFlat.length === 0 || fieldsFlat.some(f => f.name === fieldName),
  };

  const { members, whole } = createOmissionTracker();

  const makeRegexRule = (
    left: SQLWhereObjectAny | undefined,
    right: SQLWhereObjectAny | undefined,
    negate: boolean,
    flags: string,
    tilde = false
  ): DefaultRuleType | null => {
    if (!isSQLIdentifier(left) || right?.type !== 'String') return null;
    const f = getFieldName(left);
    const operator = negate ? 'doesNotMatch' : 'matches';
    if (!shouldParseRegex(options, f) || !fieldIsValid(f, operator)) return null;
    let value = evalSQLLiteralValue(right as SQLStringValue, { preset }) as string;
    if (tilde) {
      // PostgreSQL ARE embedded options (last wins); default newline mode `s` → JS `s`
      let i = flags.includes('i');
      let nl = 's';
      const pg = /^\(\?([cimnpsw]+)\)/.exec(value);
      if (pg) {
        value = value.slice(pg[0].length);
        for (const c of pg[1]) {
          if (c === 'i' || c === 'c') i = c === 'i';
          else nl = c === 'p' ? '' : c === 'w' ? 'ms' : c === 's' ? 's' : 'm';
        }
      }
      flags = [...'ims'].filter(c => (c === 'i' ? i : nl.includes(c))).join('');
    } else {
      // Strip ARE newline-mode prefix (`p`: none, `n`: m, `w`: ms)
      const pg = /^\(\?([pnw])\)/.exec(value);
      if (pg) {
        value = value.slice(pg[0].length);
        const extra = pg[1] === 'n' ? 'm' : pg[1] === 'w' ? 'ms' : '';
        flags = [...'ims'].filter(c => flags.includes(c) || extra.includes(c)).join('');
      }
    }
    return { field: f, operator, value, ...(flags && { regexFlags: flags }) };
  };

  // `REGEXP_LIKE(field, 'pattern'[, 'flags'])` (MySQL/Oracle match params)
  const processRegexpLike = (fc: SQLFunctionCall, negate: boolean): DefaultRuleType | null => {
    if (!/^regexp_like$/i.test(fc.name)) return null;
    const [left, right, flagsNode] = fc.params;
    let flags = '';
    if (flagsNode) {
      if (flagsNode.type !== 'String') return null;
      for (const c of evalSQLLiteralValue(flagsNode, { preset }) as string) {
        if (c === 'i' || c === 'm') flags = `${flags.replace(c, '')}${c}`;
        else if (c === 'n') flags = `${flags.replace('s', '')}s`;
        else if (c === 'c') flags = flags.replace('i', '');
      }
    }
    return makeRegexRule(left, right, negate, [...'ims'].filter(c => flags.includes(c)).join(''));
  };

  const processMixedList = (list: MixedAndXorOrList): DefaultRuleGroupType | null => {
    const { combinator } = list;
    if (combinator === 'xor' && hasNullInList(list)) return null;
    const rules = members(
      combinator,
      list.expressions,
      e =>
        'combinator' in e
          ? processMixedList(e as MixedAndXorOrList)
          : (processSQLExpression(e) as DefaultRuleType | DefaultRuleGroupType | null),
      getConstant
    ) as DefaultRuleGroupArray;
    return rules.length > 0 ? { combinator, rules } : null;
  };

  const processSQLExpression = (
    expr: SQLExpression
  ): DefaultRuleType | DefaultRuleGroupTypeAny | null => {
    if (isMatchAll(expr)) return emptyGroup(ic);
    switch (expr.type) {
      case 'NotExpression': {
        if (hasNullInList(expr)) return null;
        const val =
          expr.value.type === 'SimpleExprParentheses' ? expr.value.value.value[0] : expr.value;
        if (val.type === 'FunctionCall') return processRegexpLike(val, true);
        const rule = whole(() => processSQLExpression(val));
        /* instanbul ignore else */
        if (rule) {
          if (isRuleGroup(rule)) {
            return negateGroup(rule);
          }
          return {
            rules: [rule],
            not: true,
            ...(!ic && { combinator: 'and' }),
          };
        }
        break;
      }
      case 'SimpleExprParentheses': {
        const ex = expr.value.value[0];
        if (
          ex.type === 'AndExpression' ||
          ex.type === 'OrExpression' ||
          ex.type === 'XorExpression'
        ) {
          return processSQLExpression(ex);
        }
        const rule = processSQLExpression(ex) as DefaultRuleType;
        return rule ? { rules: [rule], ...(ic ? {} : { combinator: 'and' }) } : null;
      }
      case 'AndExpression':
      case 'OrExpression':
      case 'XorExpression': {
        if (ic) {
          const andOrList = generateFlatAndOrList(expr);
          if (andOrList.some(v => typeof v === 'string' && v === 'xor') && hasNullInList(expr))
            return null;
          const rules = andOrList.map(v => {
            if (typeof v === 'string') {
              return v;
            }
            return processSQLExpression(v);
          });
          // Bail out completely if any rules in the list were invalid
          // so as not to return an incorrect and/or sequence
          if (rules.includes(null)) {
            return null;
          }
          return {
            rules: rules as DefaultRuleGroupICArray,
          };
        }
        return processMixedList(generateMixedAndXorOrList(expr));
      }
      case 'IsNullBooleanPrimary': {
        /* v8 ignore else -- @preserve */
        if (isSQLIdentifier(expr.value)) {
          const f = getFieldName(expr.value);
          const operator = expr.hasNot ? 'notNull' : 'null';
          if (fieldIsValid(f, operator)) {
            return {
              field: f,
              operator,
              value: null,
            };
          }
        }
        break;
      }
      case 'ComparisonBooleanPrimary': {
        if (
          (isSQLIdentifier(expr.left) && !isSQLIdentifier(expr.right)) ||
          (!isSQLIdentifier(expr.left) && isSQLIdentifier(expr.right))
        ) {
          const identifier = isSQLIdentifier(expr.left)
            ? expr.left.value
            : (expr.right as SQLIdentifier).value;
          const valueObj = [expr.left, expr.right].find(t => !isSQLIdentifier(t));
          if (isSQLLiteralOrSignedNumberValue(valueObj)) {
            const f = getFieldName(identifier);
            // flip the operator if the identifier was on the right,
            // since it's now on the left as `field`
            const operator = normalizeOperator(expr.operator, isSQLIdentifier(expr.right));
            if (fieldIsValid(f, operator)) {
              return {
                field: f,
                operator,
                value: evalSQLLiteralValue(valueObj, { bigIntOnOverflow, preset }),
              };
            }
          } else if (parseParameters && isSQLPlaceHolder(valueObj)) {
            const f = getFieldName(identifier);
            const operator = normalizeOperator(expr.operator, isSQLIdentifier(expr.right));
            if (fieldIsValid(f, operator)) {
              return { field: f, operator, value: valueObj.param, valueSource: 'parameter' };
            }
          } else if (getExpression && isSQLExpressionOperand(valueObj)) {
            const node = getExpression(valueObj as SQLExpressionOperand, exprCtx);
            if (!node) return null;
            const f = getFieldName(identifier);
            const operator = normalizeOperator(expr.operator, isSQLIdentifier(expr.right));
            if (fieldIsValid(f, operator)) {
              return { field: f, operator, value: node, valueSource: 'expression' };
            }
          }
        } else if (isSQLIdentifier(expr.left) && isSQLIdentifier(expr.right)) {
          const f = getFieldName(expr.left);
          const sf = getFieldName(expr.right);
          const operator = normalizeOperator(expr.operator);
          if (fieldIsValid(f, operator, sf)) {
            return {
              field: f,
              operator,
              value: sf,
              valueSource: 'field',
            };
          }
        } else if (
          getExpression &&
          isSQLExpressionOperand(expr.left) &&
          isSQLExpressionOperand(expr.right)
        ) {
          // expression <op> expression → both sides on lhs/value
          const lhs = getExpression(expr.left as SQLExpressionOperand, exprCtx);
          const rhs = getExpression(expr.right as SQLExpressionOperand, exprCtx);
          if (!lhs || !rhs) return null;
          return {
            field: '',
            operator: normalizeOperator(expr.operator),
            lhs,
            value: rhs,
            valueSource: 'expression',
          };
        } else if (
          getExpression &&
          (isSQLExpressionOperand(expr.left) || isSQLExpressionOperand(expr.right))
        ) {
          // expression <op> literal (or literal <op> expression) → lhs = expression
          const exprOnLeft = isSQLExpressionOperand(expr.left);
          const exprSide = exprOnLeft ? expr.left : expr.right;
          const otherSide = exprOnLeft ? expr.right : expr.left;
          const lhs = getExpression(exprSide as SQLExpressionOperand, exprCtx);
          if (!lhs) return null;
          if (isSQLLiteralOrSignedNumberValue(otherSide)) {
            const operator = normalizeOperator(expr.operator, !exprOnLeft);
            return {
              field: '',
              operator,
              lhs,
              value: evalSQLLiteralValue(otherSide, { bigIntOnOverflow, preset }),
            };
          }
          return null;
        }
        break;
      }
      case 'InExpressionListPredicate': {
        /* v8 ignore else -- @preserve */
        if (isSQLIdentifier(expr.left)) {
          const f = getFieldName(expr.left);
          const operator = expr.hasNot ? 'notIn' : 'in';
          const items: SQLWhereObjectAny[] = expr.right.value;
          const list = items.filter(v => v.type !== 'Null');
          // `NULL` never matches w/ `IN`, but means `NOT IN` never matches
          if (list.length === 0 || (expr.hasNot && list.length < items.length)) return null;
          // A partial list could change the query's meaning
          if (list.every(v => isSQLLiteralOrSignedNumberValue(v))) {
            if (fieldIsValid(f, operator)) {
              const valueArray = list.map(v =>
                evalSQLLiteralValue(v, { bigIntOnOverflow, preset })
              );
              const value = options?.listsAsArrays ? valueArray : joinWith(valueArray, ', ');
              return { field: f, operator, value };
            }
          } else if (list.every(v => isSQLIdentifier(v))) {
            const fieldArray = list.map(v => getFieldName(v));
            if (fieldArray.every(sf => fieldIsValid(f, operator, sf))) {
              const value = options?.listsAsArrays ? fieldArray : joinWith(fieldArray, ', ');
              return { field: f, operator, value, valueSource: 'field' };
            }
          }
        }

        break;
      }
      case 'BetweenPredicate': {
        /* v8 ignore else -- @preserve */
        if (
          isSQLIdentifier(expr.left) &&
          isSQLLiteralOrSignedNumberValue(expr.right.left) &&
          isSQLLiteralOrSignedNumberValue(expr.right.right)
        ) {
          const valueArray = [expr.right.left, expr.right.right].map(v =>
            evalSQLLiteralValue(v, { bigIntOnOverflow, preset })
          );
          const value = options?.listsAsArrays ? valueArray : joinWith(valueArray, ', ');
          const operator = expr.hasNot ? 'notBetween' : 'between';
          const f = getFieldName(expr.left);
          if (!isMergeableRange(valueArray[0], valueArray[1])) {
            const group = splitRange(operator, f, valueArray, op => fieldIsValid(f, op));
            return group && ic ? convertToIC(group) : group;
          }
          if (fieldIsValid(f, operator)) return { field: f, operator, value };
        } else if (
          isSQLIdentifier(expr.left) &&
          isSQLIdentifier(expr.right.left) &&
          isSQLIdentifier(expr.right.right)
        ) {
          const f = getFieldName(expr.left);
          const valueArray = [expr.right.left, expr.right.right].map(v => getFieldName(v));
          const operator = expr.hasNot ? 'notBetween' : 'between';
          if (valueArray.every(sf => fieldIsValid(f, operator, sf))) {
            const value = options?.listsAsArrays ? valueArray : joinWith(valueArray, ', ');
            return { field: f, operator, value, valueSource: 'field' };
          }
        } else if (
          parseParameters &&
          isSQLIdentifier(expr.left) &&
          isSQLPlaceHolder(expr.right.left) &&
          isSQLPlaceHolder(expr.right.right)
        ) {
          const f = getFieldName(expr.left);
          const operator = expr.hasNot ? 'notBetween' : 'between';
          if (fieldIsValid(f, operator)) {
            const valueArray = [expr.right.left.param, expr.right.right.param];
            const value = options?.listsAsArrays ? valueArray : joinWith(valueArray, ', ');
            return { field: f, operator, value, valueSource: 'parameter' };
          }
        } else if (
          getExpression &&
          isSQLIdentifier(expr.left) &&
          (isSQLExpressionOperand(expr.right.left) || isSQLExpressionOperand(expr.right.right))
        ) {
          const rhs = getExpression(expr.right.left as SQLExpressionOperand, exprCtx);
          const rhs2 = getExpression(expr.right.right as SQLExpressionOperand, exprCtx);
          if (!rhs || !rhs2) return null;
          const f = getFieldName(expr.left);
          const operator = expr.hasNot ? 'notBetween' : 'between';
          if (fieldIsValid(f, operator)) {
            return { field: f, operator, value: [rhs, rhs2], valueSource: 'expression' };
          }
        }

        break;
      }
      case 'LikePredicate': {
        /* v8 ignore else -- @preserve */
        if (isSQLIdentifier(expr.left) && expr.right.type === 'String') {
          const valueWithWildcards = evalSQLLiteralValue(expr.right, { preset }) as string;
          const escapeValue =
            expr.escape?.type === 'String' ? evalSQLLiteralValue(expr.escape, { preset }) : null;
          // Non-literal or multi-char escapes are ignored. MySQL defaults to `\`.
          const escapeChar =
            typeof escapeValue === 'string' && escapeValue.length === 1
              ? escapeValue
              : !expr.escape && preset === 'mysql'
                ? '\\'
                : '';
          const {
            value: valueWithoutWildcards,
            leading,
            trailing,
            interiorWildcard,
          } = splitLikePattern(valueWithWildcards, escapeChar);
          // W/ an `ESCAPE` clause, an unescaped interior wildcard is a real pattern that no
          // string-match operator can represent
          if (expr.escape && escapeChar && interiorWildcard) return null;
          let operator: DefaultOperatorName = '=';
          /* v8 ignore else -- @preserve */
          if (leading && (trailing || valueWithWildcards === '%')) {
            operator = expr.hasNot ? 'doesNotContain' : 'contains';
          } else if (trailing) {
            operator = expr.hasNot ? 'doesNotBeginWith' : 'beginsWith';
          } else if (leading) {
            operator = expr.hasNot ? 'doesNotEndWith' : 'endsWith';
          } else if (expr.hasNot && operator === '=') {
            operator = '!=';
          }
          const f = getFieldName(expr.left);
          /* v8 ignore else -- @preserve */
          if (fieldIsValid(f, operator)) {
            return { field: f, operator, value: valueWithoutWildcards };
          }
        } else if (
          isSQLIdentifier(expr.left) &&
          (expr.right.type === 'StartsWithExpr' ||
            expr.right.type === 'EndsWithExpr' ||
            expr.right.type === 'ContainsExpr')
        ) {
          let subordinateFieldName = '';
          let operator: DefaultOperatorName = '=';

          if (isSQLIdentifier(expr.right.value)) {
            subordinateFieldName = getFieldName(expr.right.value);
          }

          switch (expr.right.type) {
            case 'EndsWithExpr': {
              operator = expr.hasNot ? 'doesNotEndWith' : 'endsWith';
              break;
            }
            case 'StartsWithExpr': {
              operator = expr.hasNot ? 'doesNotBeginWith' : 'beginsWith';
              break;
            }
            case 'ContainsExpr': {
              operator = expr.hasNot ? 'doesNotContain' : 'contains';
              break;
            }
            default:
          }

          const baseFieldName = getFieldName(expr.left);

          if (operator !== '=' && fieldIsValid(baseFieldName, operator, subordinateFieldName)) {
            return {
              field: baseFieldName,
              operator,
              value: subordinateFieldName,
              valueSource: 'field',
            };
          }
        } else if (isSQLIdentifier(expr.left) && isSQLIdentifier(expr.right)) {
          const baseFieldName = getFieldName(expr.left);
          const subordinateFieldName = getFieldName(expr.right);
          const operator: DefaultOperatorName = expr.hasNot ? '!=' : '=';
          if (fieldIsValid(baseFieldName, operator, subordinateFieldName)) {
            return {
              field: baseFieldName,
              operator,
              value: subordinateFieldName,
              valueSource: 'field',
            };
          }
        }

        break;
      }
      case 'RegexpPredicate':
        return makeRegexRule(
          expr.left,
          expr.right,
          !!expr.hasNot,
          expr.caseInsensitive ? 'i' : '',
          expr.tilde
        );
      case 'FunctionCall':
        return processRegexpLike(expr, false);
      // No default
    }
    return null;
  };

  const prepare = options.generateIDs ? prepareRuleGroup : <T>(g: T) => g;

  const sqlParser = new SQLParser();
  const { where } = (sqlParser.parse(sqlString) as ParsedSQL).value;
  if (where) {
    const result = processSQLExpression(where);
    if (result) {
      if (isRuleGroup(result)) {
        return prepare(result);
      }
      return prepare({ rules: [result], ...(ic ? {} : { combinator: 'and' }) });
    }
  }
  return prepare({ rules: [], ...(ic ? {} : { combinator: 'and' }) });
}

export { parseSQL };
