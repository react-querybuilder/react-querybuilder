import { defaultOperatorNegationMap } from '../../defaults';
import type {
  DefaultOperatorName,
  DefaultRuleGroupType,
  DefaultRuleGroupTypeAny,
  DefaultRuleGroupTypeIC,
  DefaultRuleType,
  ExpressionNode,
  MatchConfig,
  RQBJsonLogic,
  RQBJsonLogicVar,
  RuleGroupTypeAny,
  RuleType,
  ValueSource,
} from '../../types';
import type { ParserCommonOptions } from '../../types/import';
import type { Except } from '../../types/typeUtils';
import { joinWith } from '../arrayUtils';
import { convertFromIC, convertToIC } from '../convertQuery';
import { isRuleGroup, isRuleGroupType } from '../isRuleGroup';
import { isPojo } from '../misc';
import { objectKeys } from '../objectUtils';
import {
  combineConstants,
  createOmissionTracker,
  isMergeableRange,
  fieldIsValidUtil,
  getFieldsArray,
  negateConstant,
  shouldParseRegex,
} from '../parserUtils';
import { prepareRuleGroup } from '../prepareQueryObjects';
import type { JsonLogicExpressionOperand, ParseJsonLogicExpressionContext } from './types';
import {
  areJsonLogicLiteralBounds,
  isJsonLogicAll,
  isJsonLogicAnd,
  isJsonLogicBetweenExclusive,
  isJsonLogicBetweenInclusive,
  isJsonLogicDoubleNegation,
  isJsonLogicEqual,
  isJsonLogicExpressionOperand,
  isJsonLogicGreaterThan,
  isJsonLogicGreaterThanOrEqual,
  isJsonLogicInArray,
  isJsonLogicInString,
  isJsonLogicLessThan,
  isJsonLogicLessThanOrEqual,
  isJsonLogicListLiteral,
  isJsonLogicNegation,
  isJsonLogicNone,
  isJsonLogicNotEqual,
  isJsonLogicOr,
  isJsonLogicSome,
  isJsonLogicStrictEqual,
  isJsonLogicStrictNotEqual,
  isRQBJsonLogicEndsWith,
  isRQBJsonLogicStartsWith,
  isRQBJsonLogicVar,
} from './utils';

/**
 * Options object for {@link parseJsonLogic}.
 */
export interface ParseJsonLogicOptions extends ParserCommonOptions {
  // oxlint-disable-next-line typescript/no-explicit-any
  jsonLogicOperations?: Record<string, (value: any) => RuleType | RuleGroupTypeAny | false>;
  /**
   * Handler that converts a JsonLogic arithmetic/function operation object into an
   * {@link ExpressionNode}. Return `null` to reject (the rule is dropped). Supplied by
   * `@react-querybuilder/expr` (`expressionParserJsonLogic`). When omitted, expression
   * operands are ignored (rule dropped).
   */
  getExpression?: (
    node: JsonLogicExpressionOperand,
    ctx: ParseJsonLogicExpressionContext
  ) => ExpressionNode | null;
}

const emptyRuleGroup: DefaultRuleGroupType = { combinator: 'and', rules: [] };

/** Strings that don't survive splitting a comma-separated list, which trims and drops blanks */
const isLossy = (v: unknown) => typeof v === 'string' && (v === '' || v !== v.trim());

// Unary operands may be wrapped in an array; `json-logic-js` only evaluates the first item
const unwrapOperand = (operand: unknown) =>
  (Array.isArray(operand) ? operand[0] : operand) as RQBJsonLogic;

/**
 * Converts a JsonLogic object into a query suitable for the
 * {@link react-querybuilder!QueryBuilder QueryBuilder} component's `query` or `defaultQuery` props
 * ({@link index!DefaultRuleGroupType DefaultRuleGroupType}).
 */
function parseJsonLogic(rqbJsonLogic: string | RQBJsonLogic): DefaultRuleGroupType;
/**
 * Converts a JsonLogic object into a query suitable for the
 * {@link react-querybuilder!QueryBuilder QueryBuilder} component's `query` or `defaultQuery` props
 * ({@link index!DefaultRuleGroupType DefaultRuleGroupType}).
 */
function parseJsonLogic(
  rqbJsonLogic: string | RQBJsonLogic,
  options: Except<ParseJsonLogicOptions, 'independentCombinators'> & {
    independentCombinators?: false;
  }
): DefaultRuleGroupType;
/**
 * Converts a JsonLogic object into a query suitable for the
 * {@link react-querybuilder!QueryBuilder QueryBuilder} component's `query` or `defaultQuery` props
 * ({@link index!DefaultRuleGroupTypeIC DefaultRuleGroupTypeIC}).
 */
function parseJsonLogic(
  rqbJsonLogic: string | RQBJsonLogic,
  options: Except<ParseJsonLogicOptions, 'independentCombinators'> & {
    independentCombinators: true;
  }
): DefaultRuleGroupTypeIC;
function parseJsonLogic(
  rqbJsonLogic: string | RQBJsonLogic,
  options: ParseJsonLogicOptions = {}
): DefaultRuleGroupTypeAny {
  const fieldsFlat = getFieldsArray(options.fields);
  const { getValueSources, listsAsArrays, jsonLogicOperations, getExpression } = options;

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

  const isCustomOperation = (op: string) =>
    !!jsonLogicOperations && objectKeys(jsonLogicOperations).includes(op);

  const exprCtx: ParseJsonLogicExpressionContext = {
    fieldExists: fieldName => fieldsFlat.length === 0 || fieldsFlat.some(f => f.name === fieldName),
  };

  // Subquery fields are relative to the matched field, so `fields` doesn't apply
  const subqueryExprCtx: ParseJsonLogicExpressionContext = { fieldExists: () => true };

  const { members, whole } = createOmissionTracker();

  /** Evaluates `false`, `{ '!': true }`, `{ or: [false, false] }`, etc. */
  const getConstant = (logic: RQBJsonLogic): boolean | undefined => {
    if (typeof logic === 'boolean') return logic;
    if (isJsonLogicAnd(logic) && !isCustomOperation('and')) {
      return combineConstants(
        'and',
        logic.and.map(l => getConstant(l))
      );
    }
    if (isJsonLogicOr(logic) && !isCustomOperation('or')) {
      return combineConstants(
        'or',
        logic.or.map(l => getConstant(l))
      );
    }
    if (isJsonLogicNegation(logic) && !isCustomOperation('!')) {
      return negateConstant(getConstant(unwrapOperand(logic['!'])));
    }
    return isJsonLogicDoubleNegation(logic) && !isCustomOperation('!!')
      ? getConstant(unwrapOperand(logic['!!']))
      : undefined;
  };

  /**
   * Imports the bounds of a three-argument comparison separately. Drops both if either is rejected;
   * a partial range could change the query's meaning. Custom `and` results are kept as is.
   */
  function processBounds(logic: { and: RQBJsonLogic[] }, inSubquery?: boolean) {
    const range = processLogic(logic, false, inSubquery);
    return range && isRuleGroup(range) && !isCustomOperation('and') && range.rules.length < 2
      ? false
      : range;
  }

  function processLogic(
    logic: RQBJsonLogic,
    outermost?: boolean,
    inSubquery?: boolean
  ): DefaultRuleGroupType | DefaultRuleType | false {
    // Bail if the outermost logic is not a plain object
    if (outermost && !isPojo(logic)) {
      return false;
    }
    const [key, keyValue] = Object.entries(logic || {})?.[0] ?? [];

    // Custom operations process logic
    if (jsonLogicOperations && isCustomOperation(key)) {
      const result = jsonLogicOperations[key](keyValue) as DefaultRuleType | false;
      // Standard groups can't contain groups with independent combinators
      const rule =
        result && !options.independentCombinators && isRuleGroup(result)
          ? (convertFromIC(result) as DefaultRuleGroupType)
          : result;
      return rule
        ? outermost && !isRuleGroup(rule)
          ? { combinator: 'and', rules: [rule] }
          : rule
        : false;
    }

    // Rule groups
    if (isJsonLogicAnd(logic) || isJsonLogicOr(logic)) {
      const [combinator, operands] = isJsonLogicAnd(logic)
        ? (['and', logic.and] as const)
        : (['or', logic.or] as const);
      const rules = members(
        combinator,
        operands,
        l => processLogic(l, false, inSubquery),
        getConstant
      );
      return rules.length > 0 || operands.length === 0 ? { combinator, rules } : false;
    } else if (isJsonLogicNegation(logic)) {
      const rule = whole(() => processLogic(unwrapOperand(logic['!']), false, inSubquery));
      if (rule) {
        if (
          !isRuleGroupType(rule) &&
          (rule.operator === 'between' ||
            rule.operator === 'in' ||
            rule.operator === 'contains' ||
            rule.operator === 'beginsWith' ||
            rule.operator === 'endsWith' ||
            rule.operator === 'matches')
        ) {
          const newRule = { ...rule, operator: defaultOperatorNegationMap[rule.operator] };
          if (outermost) {
            return { combinator: 'and', rules: [newRule] };
          }
          return newRule;
        } else if (isRuleGroup(rule) && !rule.not) {
          return { ...rule, not: true };
        }
        // Wrap rules and already-negated groups
        return { combinator: 'and', rules: [rule], not: true };
      }
      return false;
    } else if (isJsonLogicDoubleNegation(logic)) {
      const rule = processLogic(unwrapOperand(logic['!!']), false, inSubquery);
      return rule || false;
    }

    // All other keys represent rules
    let rule: DefaultRuleType | false = false;
    let field = '';
    let operator: DefaultOperatorName = '=';
    // oxlint-disable-next-line typescript/no-explicit-any
    let value: any = '';
    let valueSource: ValueSource | undefined = undefined;

    if (
      // Basic boolean operations
      isJsonLogicEqual(logic) ||
      isJsonLogicStrictEqual(logic) ||
      isJsonLogicNotEqual(logic) ||
      isJsonLogicStrictNotEqual(logic) ||
      isJsonLogicGreaterThan(logic) ||
      isJsonLogicGreaterThanOrEqual(logic) ||
      isJsonLogicLessThan(logic) ||
      isJsonLogicLessThanOrEqual(logic) ||
      isJsonLogicInString(logic) ||
      isRQBJsonLogicStartsWith(logic) ||
      isRQBJsonLogicEndsWith(logic)
    ) {
      const [first, second] = keyValue;
      // Scalar comparisons (not string-match) may carry arithmetic/function expression operands
      const scalarComparison =
        isJsonLogicEqual(logic) ||
        isJsonLogicStrictEqual(logic) ||
        isJsonLogicNotEqual(logic) ||
        isJsonLogicStrictNotEqual(logic) ||
        isJsonLogicGreaterThan(logic) ||
        isJsonLogicGreaterThanOrEqual(logic) ||
        isJsonLogicLessThan(logic) ||
        isJsonLogicLessThanOrEqual(logic);
      const ctx = inSubquery ? subqueryExprCtx : exprCtx;
      const firstIsExpr = isJsonLogicExpressionOperand(first);
      const secondIsExpr = isJsonLogicExpressionOperand(second);

      if (getExpression && scalarComparison && (firstIsExpr || secondIsExpr)) {
        // Operator is lhs-first (export never flips), '=='/'===' → '=', '!='/'!==' → '!='
        const exprOperator: DefaultOperatorName =
          isJsonLogicEqual(logic) || isJsonLogicStrictEqual(logic)
            ? '='
            : isJsonLogicNotEqual(logic) || isJsonLogicStrictNotEqual(logic)
              ? '!='
              : (key as DefaultOperatorName);

        if (firstIsExpr && secondIsExpr) {
          // expression <op> expression → both sides on lhs/value
          const lhs = getExpression(first, ctx);
          const rhs = getExpression(second, ctx);
          if (lhs && rhs) {
            rule = {
              field: '',
              operator: exprOperator,
              lhs,
              value: rhs,
              valueSource: 'expression',
            };
          }
        } else if (firstIsExpr && !isPojo(second)) {
          // expression <op> literal → lhs = expression
          const lhs = getExpression(first, ctx);
          if (lhs) {
            rule = { field: '', operator: exprOperator, lhs, value: second };
          }
        } else if (isRQBJsonLogicVar(first) && secondIsExpr) {
          // field <op> expression → rhs expression
          const node = getExpression(second, ctx);
          if (node && (inSubquery || fieldIsValid(first.var, exprOperator))) {
            rule = {
              field: first.var,
              operator: exprOperator,
              value: node,
              valueSource: 'expression',
            };
          }
        }
        return rule ? (outermost ? { combinator: 'and', rules: [rule] } : rule) : false;
      }

      if (isRQBJsonLogicVar(first) && !isPojo(second)) {
        field = first.var;
        value = second;
      } else if (!isPojo(first) && isRQBJsonLogicVar(second)) {
        field = second.var;
        value = first;
      } else if (isRQBJsonLogicVar(first) && isRQBJsonLogicVar(second)) {
        // `in` operands are reversed: [needle, haystack]
        [field, value] = isJsonLogicInString(logic)
          ? [second.var, first.var]
          : [first.var, second.var];
        valueSource = 'field';
      } else {
        return false;
      }

      // Translate operator if necessary
      if (isJsonLogicEqual(logic) || isJsonLogicStrictEqual(logic)) {
        operator = value === null ? 'null' : '=';
      } else if (isJsonLogicNotEqual(logic) || isJsonLogicStrictNotEqual(logic)) {
        operator = value === null ? 'notNull' : '!=';
      } else if (isJsonLogicInString(logic)) {
        operator = 'contains';
      } else if (isRQBJsonLogicStartsWith(logic)) {
        operator = 'beginsWith';
      } else if (isRQBJsonLogicEndsWith(logic)) {
        operator = 'endsWith';
      } else {
        operator = key as DefaultOperatorName;
      }

      if (
        inSubquery ||
        fieldIsValid(field, operator, valueSource === 'field' ? value : undefined)
      ) {
        rule = { field, operator, value, valueSource };
      }
    } else if (
      (isJsonLogicAll(logic) && isRQBJsonLogicVar(logic['all'][0])) ||
      (isJsonLogicNone(logic) && isRQBJsonLogicVar(logic['none'][0])) ||
      (isJsonLogicSome(logic) && isRQBJsonLogicVar(logic['some'][0]))
    ) {
      // The array coverage functions must have a field as their first element.
      // Otherwise we'd be comparing values to values, which is not supported.
      const match: MatchConfig = {
        mode: isJsonLogicNone(logic) ? 'none' : isJsonLogicSome(logic) ? 'some' : 'all',
      };

      // oxlint-disable-next-line typescript/no-explicit-any
      const [{ var: fld }, operation] = (logic as any)[match.mode];
      const processMatcher = () => processLogic(operation, false, true);
      // "none" is a negation
      const matcher = match.mode === 'none' ? whole(processMatcher) : processMatcher();

      if (!matcher) return false;

      rule = {
        field: fld,
        operator: '=',
        match,
        value: isRuleGroup(matcher) ? matcher : { combinator: 'and', rules: [matcher] },
      };
    } else if (isJsonLogicBetweenExclusive(logic) && isRQBJsonLogicVar(logic['<'][1])) {
      field = logic['<'][1].var;
      const values = [logic['<'][0], logic['<'][2]];
      // v8 ignore else
      if (values.every(v => isRQBJsonLogicVar(v)) || areJsonLogicLiteralBounds(values)) {
        return processBounds(
          { and: [{ '>': [{ var: field }, values[0]] }, { '<': [{ var: field }, values[1]] }] },
          inSubquery
        );
      }
    } else if (isJsonLogicBetweenInclusive(logic) && isRQBJsonLogicVar(logic['<='][1])) {
      field = logic['<='][1].var;
      operator = 'between';
      const values = [logic['<='][0], logic['<='][2]];
      if (
        getExpression &&
        (isJsonLogicExpressionOperand(values[0]) || isJsonLogicExpressionOperand(values[1]))
      ) {
        // field between expression and expression → expression-sourced bounds
        const ctx = inSubquery ? subqueryExprCtx : exprCtx;
        const from = getExpression(values[0], ctx);
        const to = getExpression(values[1], ctx);
        if (from && to && (inSubquery || fieldIsValid(field, operator))) {
          rule = { field, operator, value: [from, to], valueSource: 'expression' };
        }
        return rule ? (outermost ? { combinator: 'and', rules: [rule] } : rule) : false;
      }
      if (values.every(isJsonLogicListLiteral) && !isMergeableRange(values[0], values[1])) {
        return processBounds(
          { and: [{ '>=': [{ var: field }, values[0]] }, { '<=': [{ var: field }, values[1]] }] },
          inSubquery
        );
      }
      if (logic['<='].every(v => isRQBJsonLogicVar(v))) {
        const fieldList = (values as RQBJsonLogicVar[]).map(el => el.var);
        valueSource = 'field';
        // Drop if either bound is invalid
        if (inSubquery || fieldList.every(sf => fieldIsValid(field, operator, sf))) {
          value = listsAsArrays ? fieldList : joinWith(fieldList, ',');
        }
      } else {
        if (areJsonLogicLiteralBounds(values)) {
          value =
            listsAsArrays || values.some(v => isLossy(v))
              ? values
              : joinWith(
                  values.map(el => `${el}`),
                  ','
                );
        }
      }

      // Field bounds are already validated
      if (
        (inSubquery || valueSource === 'field' || fieldIsValid(field, operator)) &&
        value.length > 0
      ) {
        rule = { field, operator, value, valueSource };
      }
    } else if (
      key === 'regex' &&
      Array.isArray(keyValue) &&
      isRQBJsonLogicVar(keyValue[0]) &&
      typeof keyValue[1] === 'string'
    ) {
      field = keyValue[0].var;
      const regexFlags = typeof keyValue[2] === 'string' ? keyValue[2].replaceAll('g', '') : '';
      if (shouldParseRegex(options, field) && (inSubquery || fieldIsValid(field, 'matches'))) {
        rule = {
          field,
          operator: 'matches',
          value: keyValue[1],
          ...(regexFlags ? { regexFlags } : {}),
        };
      }
    } else if (isJsonLogicInArray(logic) && isRQBJsonLogicVar(keyValue[0])) {
      field = keyValue[0].var;
      operator = 'in';
      let isValid = false;
      if (logic.in[1].length > 0 && logic.in[1].every(v => isRQBJsonLogicVar(v))) {
        valueSource = 'field';
        const fieldList = logic.in[1].map(el => el.var);
        // Drop if any field is invalid; a partial list could change the query's meaning
        isValid = inSubquery || fieldList.every(sf => fieldIsValid(field, operator, sf));
        value = listsAsArrays ? fieldList : joinWith(fieldList, ',');
      } else {
        if (
          (inSubquery || fieldIsValid(field, operator)) &&
          logic.in[1].every(el => isJsonLogicListLiteral(el))
        ) {
          isValid = true;
          // Keep lists as arrays if a comma-separated string would alter any item
          value =
            listsAsArrays || logic.in[1].some(v => isLossy(v))
              ? logic.in[1]
              : joinWith(
                  logic.in[1].map(el => `${el}`),
                  ','
                );
        }
      }

      if (isValid) {
        rule = { field, operator, value, valueSource };
      }
    }

    return rule ? (outermost ? { combinator: 'and', rules: [rule] } : rule) : false;
  }

  const prepare = options.generateIDs ? prepareRuleGroup : <T>(g: T) => g;

  let logicRoot = rqbJsonLogic;
  if (typeof rqbJsonLogic === 'string') {
    try {
      logicRoot = JSON.parse(rqbJsonLogic);
    } catch {
      return prepare(emptyRuleGroup);
    }
  }

  const result = processLogic(logicRoot, true);
  // `!!` and custom operations can produce a rule at the root
  const finalQuery: DefaultRuleGroupType = !result
    ? emptyRuleGroup
    : isRuleGroup(result)
      ? result
      : { combinator: 'and', rules: [result] };
  return prepare(options.independentCombinators ? convertToIC(finalQuery) : finalQuery);
}

export { parseJsonLogic };
