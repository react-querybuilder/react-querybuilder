import jsonata from 'jsonata';
import type {
  DefaultCombinatorName,
  DefaultOperatorName,
  DefaultRuleGroupArray,
  DefaultRuleGroupICArray,
  DefaultRuleGroupType,
  DefaultRuleGroupTypeAny,
  DefaultRuleGroupTypeIC,
  DefaultRuleType,
  ExpressionNode,
  ValueSource,
} from '../../types';
import type { ParserCommonOptions } from '../../types/import';
import type { Except } from '../../types/typeUtils';
import { isRuleGroup } from '../isRuleGroup';
import {
  combineConstants,
  createOmissionTracker,
  emptyGroup,
  evalNumberComparison,
  fieldIsValidUtil,
  getFieldsArray,
  isEmptyGroup,
  negateConstant,
  shouldParseRegex,
} from '../parserUtils';
import { prepareRuleGroup } from '../prepareQueryObjects';
import type { RegexStringMatchOperator } from '../regexLiteral';
import { regexToStringMatch } from '../regexLiteral';
import type {
  JSONataExprNode,
  JSONataExpressionOperand,
  ParseJSONataExpressionContext,
} from './types';
import {
  foldJSONataNonFinite,
  generateFlatAndOrList,
  generateMixedAndOrList,
  getFieldFromPath,
  getJSONataFieldSubstring,
  getValidValue,
  isJSONataAnd,
  isJSONataBlock,
  isJSONataBoolean,
  isJSONataComparison,
  isJSONataContains,
  isJSONataExpressionOperand,
  isJSONataIdentifier,
  isJSONataIdentifierList,
  isJSONataIn,
  isJSONataNegative,
  isJSONataNot,
  isJSONataNumber,
  isJSONataOr,
  isJSONataRegex,
  isJSONataString,
  isPlainNode,
  isJSONataValidValue,
  negatedLikeOperators,
  normalizeOperator,
  restoreJSONataBigInts,
} from './utils';

/** Removes parentheses, and applies unary `-` to numbers (`jsonata` only folds `-1`) */
const unwrapNumber = (expr: JSONataExprNode): JSONataExprNode => {
  if (isJSONataBlock(expr) && expr.expressions.length === 1 && isPlainNode(expr)) {
    return unwrapNumber(expr.expressions[0]);
  }
  if (isJSONataNegative(expr)) {
    const n = unwrapNumber(expr.expression);
    if (isJSONataNumber(n) && isPlainNode(n)) {
      return { ...n, value: -n.value };
    }
  }
  return expr;
};

/** Evaluates `false`, `1 = 0`, etc., w/ or w/o parentheses and `$not()` */
const getConstant = (expr: JSONataExprNode | JSONataExprNode[]): boolean | undefined => {
  // Arrays are "and" sequences
  if (Array.isArray(expr))
    return combineConstants(
      'and',
      expr.map(e => getConstant(e))
    );
  if (isJSONataAnd(expr) || isJSONataOr(expr)) {
    return combineConstants(expr.value, [getConstant(expr.lhs), getConstant(expr.rhs)]);
  }
  if (isJSONataBlock(expr)) {
    return expr.expressions.length === 1 && isPlainNode(expr)
      ? getConstant(expr.expressions[0])
      : undefined;
  }
  if (isJSONataNot(expr)) return negateConstant(getConstant(expr.arguments[0]));
  if (isJSONataBoolean(expr)) return isPlainNode(expr) ? expr.value : undefined;
  if (!isJSONataComparison(expr)) return undefined;
  const lhs = unwrapNumber(expr.lhs);
  const rhs = unwrapNumber(expr.rhs);
  return isJSONataNumber(lhs) && isPlainNode(lhs) && isJSONataNumber(rhs) && isPlainNode(rhs)
    ? evalNumberComparison(normalizeOperator(expr.value), lhs.value, rhs.value)
    : undefined;
};

/**
 * Options object for {@link parseJSONata}.
 *
 * Note: `listsAsArrays` is ignored by `parseJSONata`; lists are _always_ arrays.
 */
export interface ParseJSONataOptions extends ParserCommonOptions {
  /**
   * Handler that converts a JSONata arithmetic/function operand subtree into an
   * {@link ExpressionNode}. Return `null` to reject (the rule is dropped). Supplied by
   * `@react-querybuilder/expr` (`expressionParserJSONata`). When omitted, expression
   * operands are ignored (rule dropped).
   */
  getExpression?: (
    node: JSONataExpressionOperand,
    ctx: ParseJSONataExpressionContext
  ) => ExpressionNode | null;
}

/**
 * Converts a JSONata string expression into a query suitable for the
 * {@link react-querybuilder!QueryBuilder QueryBuilder} component's `query` or `defaultQuery` props
 * ({@link index!DefaultRuleGroupType DefaultRuleGroupType}).
 */
function parseJSONata(jsonataInput: string): DefaultRuleGroupType;
/**
 * Converts a JSONata string expression into a query suitable for the
 * {@link react-querybuilder!QueryBuilder QueryBuilder} component's `query` or `defaultQuery` props
 * ({@link index!DefaultRuleGroupType DefaultRuleGroupType}).
 */
function parseJSONata(
  jsonataInput: string,
  options: Except<ParseJSONataOptions, 'independentCombinators'> & {
    independentCombinators?: false;
  }
): DefaultRuleGroupType;
/**
 * Converts a JSONata string expression into a query suitable for the
 * {@link react-querybuilder!QueryBuilder QueryBuilder} component's `query` or `defaultQuery` props
 * ({@link index!DefaultRuleGroupTypeIC DefaultRuleGroupTypeIC}).
 */
function parseJSONata(
  jsonataInput: string,
  options: Except<ParseJSONataOptions, 'independentCombinators'> & {
    independentCombinators: true;
  }
): DefaultRuleGroupTypeIC;
function parseJSONata(
  jsonataInput: string,
  options: ParseJSONataOptions = {}
): DefaultRuleGroupTypeAny {
  const { fields, independentCombinators, listsAsArrays: _laa, getExpression } = options;
  const ic = !!independentCombinators;
  const fieldsFlat = getFieldsArray(fields);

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
      getValueSources: options?.getValueSources,
    });

  const emptyQuery: DefaultRuleGroupTypeAny = {
    rules: [],
    ...(ic ? {} : { combinator: 'and' }),
  };

  const exprCtx: ParseJSONataExpressionContext = {
    fieldExists: fieldName => fieldsFlat.length === 0 || fieldsFlat.some(f => f.name === fieldName),
  };

  const { members, whole } = createOmissionTracker();

  const parseJSONataAST = (
    expr: JSONataExprNode,
    processOpts: {
      groupOnlyIfNecessary?: boolean;
      forwardNegation?: boolean;
    } = {}
  ): DefaultRuleType | DefaultRuleGroupTypeAny | null => {
    const { forwardNegation: _forwardedNegation, groupOnlyIfNecessary: _g } = processOpts;
    if (isJSONataBlock(expr)) {
      // Only the last of multiple expressions is the result, and modifiers can change it
      if (expr.expressions.length > 1 || !isPlainNode(expr)) return null;
      if (
        isJSONataAnd(expr.expressions[0]) ||
        isJSONataOr(expr.expressions[0]) ||
        isJSONataBlock(expr.expressions[0])
      ) {
        return parseJSONataAST(expr.expressions[0]);
      }
      const blockOfExpr = parseJSONataAST(expr.expressions[0]);
      // v8 ignore else
      if (blockOfExpr) {
        // Parenthesized match-all needs no wrapper
        if (isEmptyGroup(blockOfExpr)) return blockOfExpr;
        return ic
          ? ({ rules: [blockOfExpr] } as DefaultRuleGroupTypeIC)
          : ({
              combinator: 'and',
              rules: [blockOfExpr],
            } as DefaultRuleGroupType);
      }
    } else if (isJSONataAnd(expr) || isJSONataOr(expr)) {
      if (ic) {
        const andOrList = generateFlatAndOrList(expr);
        const rules = andOrList.map(v => {
          if (typeof v === 'string') {
            return v;
          }
          return parseJSONataAST(v);
        });
        // Bail out completely if any rules in the list were invalid
        // so as not to return an incorrect and/or sequence
        if (!rules.every(Boolean)) {
          return null;
        }

        // Reduce this group to a single between/notBetween rule if possible
        if (
          ((rs: unknown[]): rs is [DefaultRuleType, DefaultCombinatorName, DefaultRuleType] =>
            rs.length === 3 &&
            (rs[1] === 'and' || rs[1] === 'or') &&
            !isRuleGroup(rs[0]) &&
            !isRuleGroup(rs[2]))(rules) &&
          rules[0].field === rules[2].field &&
          (rules[0].valueSource ?? 'value') === (rules[2].valueSource ?? 'value') &&
          ((rules[1] === 'and' &&
            ((rules[0].operator === '>=' && rules[2].operator === '<=') ||
              (rules[0].operator === '<=' && rules[2].operator === '>='))) ||
            (rules[1] === 'or' &&
              ((rules[0].operator === '>' && rules[2].operator === '<') ||
                (rules[0].operator === '<' && rules[2].operator === '>'))))
        ) {
          return {
            field: rules[0].field,
            operator: rules[1] === 'and' ? 'between' : 'notBetween',
            value:
              (rules[1] === 'and' && rules[0].operator === '<=') ||
              (rules[1] === 'or' && rules[0].operator === '>')
                ? [rules[2].value, rules[0].value]
                : [rules[0].value, rules[2].value],
            ...(rules[0].valueSource ? { valueSource: rules[0].valueSource } : null),
          };
        }

        return {
          rules: rules as DefaultRuleGroupICArray,
        };
      }
      const andOrList = generateMixedAndOrList(expr);
      const combinator = andOrList[1] as DefaultCombinatorName;
      const filteredList = andOrList
        .filter(v => Array.isArray(v) || (!!v && typeof v !== 'string' && 'type' in v))
        .map(v =>
          Array.isArray(v) ? v.filter(vf => !!v && typeof vf !== 'string' && 'type' in vf) : v
        ) as (JSONataExprNode | JSONataExprNode[])[];
      const rules = members(
        combinator,
        filteredList,
        (exp): DefaultRuleGroupType | DefaultRuleType | null =>
          Array.isArray(exp)
            ? {
                combinator: 'and',
                rules: members(
                  'and',
                  exp,
                  e => parseJSONataAST(e),
                  getConstant
                ) as DefaultRuleGroupArray,
              }
            : (parseJSONataAST(exp) as DefaultRuleType | DefaultRuleGroupType | null),
        getConstant
      ) as DefaultRuleGroupArray;

      // Reduce this group to a single between/notBetween rule if possible
      if (
        ((rs: unknown[]): rs is [DefaultRuleType, DefaultRuleType] =>
          rs.length === 2 && !isRuleGroup(rs[0]) && !isRuleGroup(rs[1]))(rules) &&
        rules[0].field === rules[1].field &&
        (rules[0].valueSource ?? 'value') === (rules[1].valueSource ?? 'value') &&
        ((combinator === 'and' &&
          ((rules[0].operator === '>=' && rules[1].operator === '<=') ||
            (rules[0].operator === '<=' && rules[1].operator === '>='))) ||
          (combinator === 'or' &&
            ((rules[0].operator === '>' && rules[1].operator === '<') ||
              (rules[0].operator === '<' && rules[1].operator === '>'))))
      ) {
        return {
          field: rules[0].field,
          operator: combinator === 'and' ? 'between' : 'notBetween',
          value:
            (combinator === 'and' && rules[0].operator === '<=') ||
            (combinator === 'or' && rules[0].operator === '>')
              ? [rules[1].value, rules[0].value]
              : [rules[0].value, rules[1].value],
          ...(rules[0].valueSource ? { valueSource: rules[0].valueSource } : null),
        };
      }

      if (rules.length > 0) {
        return { combinator, rules };
      }
    } else if (isJSONataNot(expr)) {
      const negatedExpr = whole(() => parseJSONataAST(expr.arguments[0]));
      if (negatedExpr) {
        if (
          !isRuleGroup(negatedExpr) &&
          (negatedExpr.operator === 'contains' ||
            negatedExpr.operator === 'beginsWith' ||
            negatedExpr.operator === 'endsWith')
        ) {
          return {
            ...negatedExpr,
            operator: negatedLikeOperators[negatedExpr.operator],
          };
        }
        if (!isRuleGroup(negatedExpr) && negatedExpr.operator === 'matches') {
          return { ...negatedExpr, operator: 'doesNotMatch' };
        }
        if (
          !isRuleGroup(negatedExpr) &&
          negatedExpr.operator === '=' &&
          isJSONataContains(expr.arguments[0])
        ) {
          return { ...negatedExpr, operator: '!=' };
        }
        return ic
          ? ({ rules: [negatedExpr], not: true } as DefaultRuleGroupTypeIC)
          : ({
              combinator: 'and',
              rules: [negatedExpr],
              not: true,
            } as DefaultRuleGroupType);
      }
    } else if (isJSONataContains(expr)) {
      const [arg1, arg2] = expr.arguments;
      let field: string = '';
      let regex: string | undefined;
      let operator: RegexStringMatchOperator = 'contains';
      let valueSource: ValueSource | undefined = undefined;
      // v8 ignore else
      if (isJSONataIdentifier(arg1)) {
        field = getFieldFromPath(arg1);
        if (isJSONataIdentifier(arg2)) {
          regex = getFieldFromPath(arg2);
          valueSource = 'field';
        } else {
          // v8 ignore else
          if (isJSONataString(arg2)) {
            regex = getValidValue(arg2);
          } else if (isJSONataRegex(arg2) && shouldParseRegex(options, field)) {
            const regexFlags = arg2.value.flags.replaceAll('g', '');
            if (fieldIsValid(field, 'matches')) {
              return {
                field,
                operator: 'matches',
                value: arg2.value.source.replaceAll(/\\(\\|\/)/g, (m, c) => (c === '/' ? c : m)),
                ...(regexFlags ? { regexFlags } : {}),
              };
            }
          } else if (isJSONataRegex(arg2)) {
            // Reverse `formatQuery` templates (`/^x/` → beginsWith, etc.)
            ({ operator, value: regex } = regexToStringMatch(getValidValue(arg2), 'find'));
          }
        }
      }

      // v8 ignore else
      if (
        valueSource === 'field'
          ? fieldIsValid(field, 'contains', regex)
          : regex !== undefined && fieldIsValid(field, operator)
      ) {
        return {
          field,
          operator,
          value: regex,
          ...(valueSource ? { valueSource } : {}),
        };
      }
    } else if (isJSONataIn(expr)) {
      const field = getFieldFromPath(expr.lhs);
      let valueSource: ValueSource | undefined = undefined;
      const rhs = {
        ...expr.rhs,
        expressions: expr.rhs.expressions.map(e => foldJSONataNonFinite(e)),
      };
      if (isJSONataIdentifierList(rhs)) {
        valueSource = 'field';
      }
      if (isJSONataValidValue(rhs)) {
        // oxlint-disable-next-line typescript/no-explicit-any
        const value: any[] = getValidValue(rhs);
        // v8 ignore else
        if (
          field &&
          (valueSource === 'field'
            ? value.every(v => fieldIsValid(field, 'in', v))
            : fieldIsValid(field, 'in'))
        ) {
          return { field, operator: 'in', value, ...(valueSource ? { valueSource } : {}) };
        }
      }
    } else if (isJSONataComparison(expr)) {
      // `1 = 1`
      if (
        expr.value === '=' &&
        [expr.lhs, expr.rhs]
          .map(e => unwrapNumber(e))
          .every(e => isJSONataNumber(e) && isPlainNode(e) && e.value === 1)
      ) {
        return emptyGroup(ic);
      }

      let field: string | null = null;
      // oxlint-disable-next-line typescript/no-explicit-any
      let value: any = undefined;
      let valueSource: ValueSource | undefined = undefined;
      let flip = false;
      const lhs = foldJSONataNonFinite(expr.lhs);
      const rhs = foldJSONataNonFinite(expr.rhs);

      const parseFieldSubstring = (): DefaultRuleType | null => {
        if (expr.value !== '=') return null;
        const rule = getJSONataFieldSubstring(lhs, rhs);
        return rule && fieldIsValid(rule.field, rule.operator, rule.value) ? rule : null;
      };
      if (!getExpression) {
        const rule = parseFieldSubstring();
        if (rule) return rule;
      }

      // Arithmetic/function expression operands (from `@react-querybuilder/expr`)
      if (getExpression) {
        const lhsIsExpr = isJSONataExpressionOperand(lhs);
        const rhsIsExpr = isJSONataExpressionOperand(rhs);
        if (lhsIsExpr && rhsIsExpr) {
          // expression <op> expression → both sides on lhs/value
          const l = getExpression(lhs, exprCtx);
          const r = getExpression(rhs, exprCtx);
          if (l && r) {
            return {
              field: '',
              operator: normalizeOperator(expr.value),
              lhs: l,
              value: r,
              valueSource: 'expression',
            };
          }
          return null;
        } else if (isJSONataIdentifier(lhs) && rhsIsExpr) {
          // field <op> expression → rhs expression
          const node = getExpression(rhs, exprCtx);
          const f = getFieldFromPath(lhs);
          const op = normalizeOperator(expr.value);
          if (node && fieldIsValid(f, op)) {
            return { field: f, operator: op, value: node, valueSource: 'expression' };
          }
          return null;
        } else if (lhsIsExpr && isJSONataIdentifier(rhs)) {
          // expression <op> field → flip to field <op> expression
          const node = getExpression(lhs, exprCtx);
          const f = getFieldFromPath(rhs);
          const op = normalizeOperator(expr.value, true);
          if (node && fieldIsValid(f, op)) {
            return { field: f, operator: op, value: node, valueSource: 'expression' };
          }
          return node ? null : parseFieldSubstring();
        } else if (lhsIsExpr && isJSONataValidValue(rhs)) {
          // expression <op> literal → lhs = expression, literal value
          const l = getExpression(lhs, exprCtx);
          if (l) {
            return {
              field: '',
              operator: normalizeOperator(expr.value),
              lhs: l,
              value: getValidValue(rhs),
            };
          }
          return null;
        } else if (isJSONataValidValue(lhs) && rhsIsExpr) {
          // literal <op> expression → lhs = expression, flip operator
          const l = getExpression(rhs, exprCtx);
          if (l) {
            return {
              field: '',
              operator: normalizeOperator(expr.value, true),
              lhs: l,
              value: getValidValue(lhs),
            };
          }
          return null;
        }
      }

      if (isJSONataIdentifier(lhs) && isJSONataValidValue(rhs)) {
        field = getFieldFromPath(lhs);
        value = getValidValue(rhs);
        if (isJSONataIdentifier(rhs)) {
          valueSource = 'field';
        }
      } else {
        // v8 ignore else
        if (isJSONataIdentifier(rhs) && isJSONataValidValue(lhs)) {
          flip = true;
          field = getFieldFromPath(rhs);
          value = getValidValue(lhs);
        }
      }
      let operator = normalizeOperator(expr.value, flip);
      if (value === null && (operator === '=' || operator === '!=')) {
        operator = operator === '=' ? 'null' : 'notNull';
      }
      if (
        field &&
        fieldIsValid(field, operator, valueSource === 'field' ? value : undefined) &&
        value !== undefined
      ) {
        return valueSource ? { field, operator, value, valueSource } : { field, operator, value };
      }
    }
    return null;
  };

  const prepare = options.generateIDs ? prepareRuleGroup : <T>(g: T) => g;

  let jsonataExpr: jsonata.Expression;
  try {
    jsonataExpr = jsonata(jsonataInput);
  } catch {
    return prepare(emptyQuery);
  }
  const jsonataAST = jsonataExpr.ast() as JSONataExprNode;
  if (options.bigIntOnOverflow) restoreJSONataBigInts(jsonataAST, jsonataInput);

  const result = parseJSONataAST(jsonataAST);
  if (result) {
    if (isRuleGroup(result)) {
      return prepare(result);
    }
    return prepare({ rules: [result], ...(ic ? {} : { combinator: 'and' }) });
  }

  return prepare(emptyQuery);
}

export { parseJSONata };
