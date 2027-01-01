import { defaultOperatorNegationMap } from '../../defaults';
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
  MatchMode,
  RuleGroupType,
  RuleGroupTypeAny,
  RuleGroupTypeIC,
  RuleType,
  ValueSource,
} from '../../types';
import type { ParserCommonOptions } from '../../types/import';
import type { Except } from '../../types/typeUtils';
import { joinWith } from '../arrayUtils';
import { isRuleGroup } from '../isRuleGroup';
import {
  applyBigIntOnOverflow,
  combineConstants,
  createOmissionTracker,
  emptyGroup,
  evalNumberComparison,
  fieldIsValidUtil,
  getFieldsArray,
  negateConstant,
  negateGroup,
  shouldParseRegex,
} from '../parserUtils';
import { prepareRuleGroup } from '../prepareQueryObjects';
import { CELParser } from './celParser';
import type {
  CELExpression,
  CELExpressionOperand,
  CELLikeExpression,
  ParseCELExpressionContext,
  ParsedCEL,
} from './types';
import {
  celGenerateFlatAndOrList,
  celGenerateMixedAndOrList,
  celNormalizeOperator,
  evalCELLiteralValue,
  extractSubqueryComponents,
  foldCELNonFinite,
  getCELIdentifierFromChain,
  getCELIdentifierFromNegatedChain,
  hasUnsupportedAliasReference,
  isCELBooleanLiteral,
  isCELConditionalAnd,
  isCELConditionalOr,
  isCELExpressionGroup,
  isCELExpressionOperand,
  isCELIdentifier,
  isCELIdentifierOrChain,
  isCELIntegerLiteral,
  isCELLikeExpression,
  isCELList,
  isCELLiteral,
  isCELMap,
  isCELNegatedLikeExpression,
  isCELNegatedSubqueryExpression,
  isCELNegation,
  isCELNumericLiteral,
  isCELRelation,
  isCELStringLiteral,
  isCELSubqueryExpression,
  transformAliasInExpression,
} from './utils';

export interface ParseCELOptionsStandard extends Except<
  ParserCommonOptions,
  'independentCombinators'
> {
  independentCombinators?: false;
  /**
   * Handler for custom CEL expressions.
   */
  customExpressionHandler?: (expr: CELExpression) => RuleType | RuleGroupType | null;
  /**
   * Handler that converts a CEL arithmetic/function operand subtree into an
   * {@link ExpressionNode}. Return `null` to reject (the rule is dropped). Supplied by
   * `@react-querybuilder/expr` (`expressionParserCEL`). When omitted, expression operands
   * are ignored (rule dropped).
   */
  getExpression?: (
    node: CELExpressionOperand,
    ctx: ParseCELExpressionContext
  ) => ExpressionNode | null;
}
export interface ParseCELOptionsIC extends Except<ParserCommonOptions, 'independentCombinators'> {
  independentCombinators: true;
  /**
   * Handler for custom CEL expressions.
   */
  customExpressionHandler?: (expr: CELExpression) => RuleType | RuleGroupTypeIC | null;
  /**
   * Handler that converts a CEL arithmetic/function operand subtree into an
   * {@link ExpressionNode}. Return `null` to reject (the rule is dropped). Supplied by
   * `@react-querybuilder/expr` (`expressionParserCEL`). When omitted, expression operands
   * are ignored (rule dropped).
   */
  getExpression?: (
    node: CELExpressionOperand,
    ctx: ParseCELExpressionContext
  ) => ExpressionNode | null;
}

/**
 * Options object for {@link parseCEL}.
 */
export type ParseCELOptions = ParseCELOptionsStandard | ParseCELOptionsIC;

/**
 * Converts a CEL string expression into a query suitable for the
 * {@link react-querybuilder!QueryBuilder QueryBuilder} component's `query` or `defaultQuery` props
 * ({@link index!DefaultRuleGroupType DefaultRuleGroupType}).
 */
function parseCEL(cel: string): DefaultRuleGroupType;
/**
 * Converts a CEL string expression into a query suitable for the
 * {@link react-querybuilder!QueryBuilder QueryBuilder} component's `query` or `defaultQuery` props
 * ({@link index!RuleGroupType RuleGroupType}).
 */
function parseCEL(
  cel: string,
  options: ParseCELOptionsStandard & {
    customExpressionHandler: (expr: CELExpression) => RuleType | RuleGroupType | null;
  }
): RuleGroupType;
/**
 * Converts a CEL string expression into a query suitable for the
 * {@link react-querybuilder!QueryBuilder QueryBuilder} component's `query` or `defaultQuery` props
 * ({@link index!RuleGroupTypeIC RuleGroupTypeIC}).
 */
function parseCEL(
  cel: string,
  options: ParseCELOptionsIC & {
    customExpressionHandler: (expr: CELExpression) => RuleType | RuleGroupTypeIC | null;
  }
): RuleGroupTypeIC;
/**
 * Converts a CEL string expression into a query suitable for the
 * {@link react-querybuilder!QueryBuilder QueryBuilder} component's `query` or `defaultQuery` props
 * ({@link index!DefaultRuleGroupType DefaultRuleGroupType}).
 */
function parseCEL(cel: string, options?: ParseCELOptionsStandard): DefaultRuleGroupType;
/**
 * Converts a CEL string expression into a query suitable for the
 * {@link react-querybuilder!QueryBuilder QueryBuilder} component's `query` or `defaultQuery` props
 * ({@link index!DefaultRuleGroupTypeIC DefaultRuleGroupTypeIC}).
 */
function parseCEL(cel: string, options: ParseCELOptionsIC): DefaultRuleGroupTypeIC;
function parseCEL(cel: string, options: ParseCELOptions = {}): RuleGroupTypeAny {
  const { fields, independentCombinators, listsAsArrays, customExpressionHandler, getExpression } =
    options;
  const ic = !!independentCombinators;
  const fieldsFlat = getFieldsArray(fields);

  // Subquery fields are relative to the matched field, so `fields` doesn't apply
  let subqueryDepth = 0;

  const fieldIsValid = (
    fieldName: string,
    operator: DefaultOperatorName,
    subordinateFieldName?: string
  ) =>
    subqueryDepth > 0 ||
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

  const exprCtx: ParseCELExpressionContext = {
    fieldExists: fieldName =>
      subqueryDepth > 0 || fieldsFlat.length === 0 || fieldsFlat.some(f => f.name === fieldName),
  };

  const { members, whole } = createOmissionTracker();

  // Handlers don't see an enclosing `!`, so their results must be negated here
  const handled = new WeakSet<object>();
  const handleCustom = (expr: CELExpression) => {
    const result = customExpressionHandler?.(expr) ?? null;
    if (result) handled.add(result);
    return result as DefaultRuleType | DefaultRuleGroupTypeAny | null;
  };

  const unwrapGroups = (expr: CELExpression): CELExpression =>
    isCELExpressionGroup(expr) ? unwrapGroups(expr.value) : expr;

  /** Evaluates `false`, `1 == 0`, etc., w/ or w/o parentheses and `!` */
  const getConstant = (expr: CELExpression | CELExpression[]): boolean | undefined => {
    // Arrays are "and" sequences
    if (Array.isArray(expr))
      return combineConstants(
        'and',
        expr.map(e => getConstant(e))
      );
    if (isCELConditionalAnd(expr) || isCELConditionalOr(expr)) {
      const combinator = isCELConditionalAnd(expr) ? 'and' : 'or';
      return combineConstants(combinator, [getConstant(expr.left), getConstant(expr.right)]);
    }
    if (isCELExpressionGroup(expr)) return getConstant(expr.value);
    if (isCELNegation(expr)) {
      const constant = getConstant(expr.value);
      return expr.negations % 2 === 1 ? negateConstant(constant) : constant;
    }
    // Literals are passed to `customExpressionHandler`
    if (isCELBooleanLiteral(expr)) return customExpressionHandler ? undefined : expr.value;
    if (!isCELRelation(expr)) return undefined;
    const left = unwrapGroups(expr.left);
    const right = unwrapGroups(expr.right);
    return isCELNumericLiteral(left) && isCELNumericLiteral(right)
      ? evalNumberComparison(celNormalizeOperator(expr.operator), left.value, right.value)
      : undefined;
  };

  const processCELExpression = (
    expr: CELExpression,
    processOpts: {
      groupOnlyIfNecessary?: boolean;
      forwardNegation?: boolean;
    } = {}
  ): DefaultRuleType | DefaultRuleGroupTypeAny | null => {
    const { forwardNegation: forwardedNegation, groupOnlyIfNecessary } = processOpts;
    /* v8 ignore if -- @preserve */
    if (isCELNegation(expr) || isCELNegatedLikeExpression(expr)) {
      const negate = isCELNegation(expr)
        ? expr.negations % 2 === 1
        : (getCELIdentifierFromNegatedChain(expr.left).match(/^!+/)?.[0].length ?? 0) % 2 === 1;
      const processNegated = () =>
        isCELNegation(expr) &&
        isCELExpressionGroup(expr.value) &&
        isCELLikeExpression(expr.value.value)
          ? processCELExpression(expr.value.value, { forwardNegation: negate })
          : isCELNegatedLikeExpression(expr)
            ? processCELExpression(
                {
                  ...expr,
                  left: {
                    type: 'Identifier',
                    value: getCELIdentifierFromNegatedChain(expr.left).replace(/^!+/, ''),
                  },
                } as CELLikeExpression,
                { forwardNegation: negate }
              )
            : isCELNegation(expr) &&
                isCELExpressionGroup(expr.value) &&
                isCELRelation(expr.value.value)
              ? processCELExpression(expr.value.value, { forwardNegation: negate })
              : processCELExpression(expr.value, {
                  groupOnlyIfNecessary: true,
                  forwardNegation: negate,
                });
      const negatedExpr = negate ? whole(processNegated) : processNegated();
      if (negatedExpr) {
        if (negate && handled.has(negatedExpr)) {
          return ic
            ? ({ rules: [negatedExpr], not: true } as DefaultRuleGroupTypeIC)
            : ({ combinator: 'and', rules: [negatedExpr], not: true } as DefaultRuleGroupType);
        } else if (
          isCELNegatedLikeExpression(expr) ||
          (isCELNegation(expr) &&
            isCELExpressionGroup(expr.value) &&
            isCELRelation(expr.value.value))
        ) {
          return negatedExpr;
        } else if (
          !negate ||
          (negate && !isRuleGroup(negatedExpr) && negatedExpr.operator.startsWith('doesNot'))
        ) {
          return ic
            ? ({ rules: [negatedExpr] } as DefaultRuleGroupTypeIC)
            : ({
                combinator: 'and',
                rules: [negatedExpr],
              } as DefaultRuleGroupType);
        }
        return ic
          ? ({ rules: [negatedExpr], not: true } as DefaultRuleGroupTypeIC)
          : ({
              combinator: 'and',
              rules: [negatedExpr],
              not: true,
            } as DefaultRuleGroupType);
      }
    } else if (isCELExpressionGroup(expr)) {
      const rule = processCELExpression(expr.value, {
        groupOnlyIfNecessary: true,
      });
      if (rule) {
        if (isRuleGroup(rule) || (groupOnlyIfNecessary && isCELExpressionGroup(expr.value))) {
          return rule;
        }
        return ic ? { rules: [rule] } : { combinator: 'and', rules: [rule] };
      }
    } else if (isCELConditionalAnd(expr) || isCELConditionalOr(expr)) {
      if (ic) {
        const andOrList = celGenerateFlatAndOrList(expr);
        const rules = andOrList.map(v => {
          if (typeof v === 'string') {
            return v;
          }
          return processCELExpression(v);
        });
        // Bail out completely if any rules in the list were invalid
        // so as not to return an incorrect and/or sequence
        if (!rules.every(Boolean)) {
          return null;
        }
        return {
          rules: rules as DefaultRuleGroupICArray,
        };
      }
      const andOrList = celGenerateMixedAndOrList(expr);
      const combinator = andOrList[1] as DefaultCombinatorName;
      const filteredList = andOrList
        .filter(v => Array.isArray(v) || (!!v && typeof v !== 'string' && 'type' in v))
        .map(v =>
          Array.isArray(v) ? v.filter(vf => !!v && typeof vf !== 'string' && 'type' in vf) : v
        ) as (CELExpression | CELExpression[])[];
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
                  e => processCELExpression(e),
                  getConstant
                ) as DefaultRuleGroupArray,
              }
            : (processCELExpression(exp) as DefaultRuleType | DefaultRuleGroupType | null),
        getConstant
      ) as DefaultRuleGroupArray;
      if (rules.length > 0) {
        return { combinator, rules };
      }
    } else if (isCELLikeExpression(expr)) {
      const field = getCELIdentifierFromChain(expr.left);
      const func = expr.right.value;
      if (func === 'matches') {
        const valueObj = expr.list.value[0];
        const regexOptions = subqueryDepth > 0 ? { parseRegex: options.parseRegex } : options;
        if (!shouldParseRegex(regexOptions, field)) {
          return handleCustom(expr);
        }
        const operator = forwardedNegation ? 'doesNotMatch' : 'matches';
        if (!isCELStringLiteral(valueObj)) {
          return fieldIsValid(field, operator, valueObj.value)
            ? { field, operator, value: valueObj.value, valueSource: 'field' }
            : null;
        }
        const [, regexFlags, value] = /^(?:\(\?([a-z]+)\))?(.*)$/s.exec(
          evalCELLiteralValue(valueObj)
        )!;
        if (!fieldIsValid(field, operator)) return null;
        return regexFlags ? { field, operator, value, regexFlags } : { field, operator, value };
      }
      const operatorPre: DefaultOperatorName = func === 'startsWith' ? 'beginsWith' : func;
      const operator = forwardedNegation
        ? (`doesNot${operatorPre[0].toUpperCase()}${operatorPre
            .slice(1)
            .replace('s', '')}` as DefaultOperatorName)
        : operatorPre;
      const valueObj = expr.list.value[0];
      const value = isCELStringLiteral(valueObj) ? evalCELLiteralValue(valueObj) : valueObj.value;
      const valueSource: ValueSource | undefined =
        expr.list.value[0].type === 'Identifier' ? 'field' : undefined;
      if (fieldIsValid(field, operator, valueSource === 'field' ? value : undefined)) {
        return valueSource ? { field, operator, value, valueSource } : { field, operator, value };
      }
    } else if (isCELSubqueryExpression(expr)) {
      const components = extractSubqueryComponents(expr);
      // v8 ignore else
      if (components) {
        const { field, method, alias, condition } = components;

        const matchMode: MatchMode = method === 'all' ? 'all' : 'some';

        // Parse the condition expression recursively
        // Replace alias references in the condition with appropriate field paths
        const subqueryValue = processSubquery(condition, alias);

        if (subqueryValue && fieldIsValid(field, '=')) {
          // Wrap single rules in a rule group
          const ruleGroupValue = isRuleGroup(subqueryValue)
            ? subqueryValue
            : ic
              ? { rules: [subqueryValue] }
              : { combinator: 'and' as DefaultCombinatorName, rules: [subqueryValue] };

          return {
            field,
            operator: '=',
            match: { mode: matchMode },
            value: ruleGroupValue,
          };
        }
      }
    } else if (isCELNegatedSubqueryExpression(expr)) {
      const field = getCELIdentifierFromNegatedChain(expr.left).replace(/^!+/, '');
      const method = expr.right.value;
      const [aliasExpr, conditionExpr] = expr.list.value;
      const alias = isCELIdentifier(aliasExpr)
        ? aliasExpr.value
        : /* v8 ignore next -- @preserve */ null;

      // For negated subqueries, we want to create a NOT rule group with the subquery inside
      // An even number of negations cancels out
      const negations = getCELIdentifierFromNegatedChain(expr.left).match(/^!+/)![0].length;
      const negate = negations % 2 === 1;
      const processCondition = () => processSubquery(conditionExpr, alias);
      const subqueryValue = negate ? whole(processCondition) : processCondition();

      // v8 ignore else
      if (subqueryValue && fieldIsValid(field, '=')) {
        const ruleGroupValue = isRuleGroup(subqueryValue)
          ? subqueryValue
          : ic
            ? { rules: [subqueryValue] }
            : { combinator: 'and' as DefaultCombinatorName, rules: [subqueryValue] };

        // Determine match mode based on method (no forwarded negation since we handle it differently)
        const matchMode = method === 'all' ? 'all' : 'some';

        const subqueryRule: DefaultRuleType = {
          field,
          operator: '=',
          match: { mode: matchMode },
          value: ruleGroupValue,
        };

        if (!negate) return subqueryRule;

        // Return a negated rule group containing the subquery
        return ic
          ? { not: true, rules: [subqueryRule] }
          : { combinator: 'and' as DefaultCombinatorName, not: true, rules: [subqueryRule] };
      }
    } else if (isCELRelation(expr)) {
      // `1 == 1`
      if (
        expr.operator === '==' &&
        [expr.left, expr.right]
          .map(e => unwrapGroups(e))
          .every(e => isCELIntegerLiteral(e) && e.value === 1)
      ) {
        return forwardedNegation ? negateGroup(emptyGroup(ic)) : emptyGroup(ic);
      }

      let field: string | null = null;
      // oxlint-disable-next-line typescript/no-explicit-any
      let value: any = undefined;
      let valueSource: ValueSource | undefined = undefined;
      let flip = false;
      // Fields in a list, before joining
      let fieldList: string[] | undefined;
      const left = foldCELNonFinite(expr.left);
      const right = foldCELNonFinite(expr.right);

      // Arithmetic/function expression operands (from `@react-querybuilder/expr`)
      if (getExpression) {
        const leftIsExpr = isCELExpressionOperand(left);
        const rightIsExpr = isCELExpressionOperand(right);
        const normOp = (flipOp: boolean): DefaultOperatorName => {
          const o = celNormalizeOperator(expr.operator, flipOp);
          return forwardedNegation ? defaultOperatorNegationMap[o] : o;
        };
        if (leftIsExpr && rightIsExpr) {
          // expression <op> expression → both sides on lhs/value
          const l = getExpression(left, exprCtx);
          const r = getExpression(right, exprCtx);
          if (l && r) {
            return {
              field: '',
              operator: normOp(false),
              lhs: l,
              value: r,
              valueSource: 'expression',
            };
          }
          return null;
        } else if (isCELIdentifierOrChain(left) && rightIsExpr) {
          // field <op> expression → rhs expression
          const node = getExpression(right, exprCtx);
          const f = getCELIdentifierFromChain(left);
          const op = normOp(false);
          if (node && fieldIsValid(f, op)) {
            return { field: f, operator: op, value: node, valueSource: 'expression' };
          }
          return null;
        } else if (leftIsExpr && isCELIdentifierOrChain(right)) {
          // expression <op> field → flip to field <op> expression
          const node = getExpression(left, exprCtx);
          const f = getCELIdentifierFromChain(right);
          const op = normOp(true);
          if (node && fieldIsValid(f, op)) {
            return { field: f, operator: op, value: node, valueSource: 'expression' };
          }
          return null;
        } else if (leftIsExpr && isCELLiteral(right)) {
          // expression <op> literal → lhs = expression, literal value
          const l = getExpression(left, exprCtx);
          if (l) {
            return {
              field: '',
              operator: normOp(false),
              lhs: l,
              value: evalCELLiteralValue(right),
            };
          }
          return null;
        } else if (
          leftIsExpr &&
          expr.operator === 'in' &&
          isCELList(right) &&
          right.value.value.every(v => isCELLiteral(v))
        ) {
          // expression in [literals] → lhs = expression, literal list value
          const l = getExpression(left, exprCtx);
          if (l) {
            const vals = right.value.value.map(v => evalCELLiteralValue(v));
            return {
              field: '',
              operator: normOp(false),
              lhs: l,
              value: listsAsArrays
                ? vals
                : joinWith(
                    vals.map(v => `${v}`),
                    ','
                  ),
            };
          }
          return null;
        } else if (isCELLiteral(left) && rightIsExpr) {
          // literal <op> expression → lhs = expression, flip operator
          const r = getExpression(right, exprCtx);
          if (r) {
            return { field: '', operator: normOp(true), lhs: r, value: evalCELLiteralValue(left) };
          }
          return null;
        }
      }

      if (isCELIdentifierOrChain(left)) {
        field = getCELIdentifierFromChain(left);
        if (isCELIdentifierOrChain(right)) {
          value = getCELIdentifierFromChain(right);
          valueSource = 'field';
        } else if (isCELLiteral(right)) {
          value = evalCELLiteralValue(right);
        }
      } else {
        /* v8 ignore else -- @preserve */
        if (isCELIdentifierOrChain(right) && isCELLiteral(left) && expr.operator !== 'in') {
          flip = true;
          field = getCELIdentifierFromChain(right);
          value = evalCELLiteralValue(left);
        }
      }
      let operator = celNormalizeOperator(expr.operator, flip);
      if (forwardedNegation) {
        operator = defaultOperatorNegationMap[operator];
      }
      if (value === null && (operator === '=' || operator === '!=')) {
        operator = operator === '=' ? 'null' : 'notNull';
      } else if (
        (operator === 'in' || operator === 'notIn') &&
        (isCELList(right) || isCELMap(right))
      ) {
        // `in` tests a map's keys
        const items = isCELList(right)
          ? right.value.value
          : right.value.value.map(v => foldCELNonFinite(v.left));
        if (items.every(v => isCELLiteral(v))) {
          value = items.map(v => evalCELLiteralValue(v));
        } else if (items.every(v => isCELIdentifierOrChain(v))) {
          valueSource = 'field';
          fieldList = items.map(id => getCELIdentifierFromChain(id));
          value = fieldList;
        }
        if (value && !listsAsArrays) {
          value = joinWith(
            value.map((v: string | boolean | number) => `${v}`),
            ','
          );
        }
      }
      const subordinateFields = fieldList ?? [valueSource === 'field' ? value : undefined];
      if (
        field !== null &&
        subordinateFields.every(sf => fieldIsValid(field, operator, sf)) &&
        value !== undefined
      ) {
        return valueSource ? { field, operator, value, valueSource } : { field, operator, value };
      }
    } else if (customExpressionHandler) {
      return handleCustom(expr);
    }
    return null;
  };

  const aliases: string[] = [];
  const processSubquery = (condition: CELExpression, alias: string | null) => {
    const outerAliases = aliases.filter(a => a !== alias);
    if (hasUnsupportedAliasReference(condition, outerAliases, alias)) return null;
    subqueryDepth++;
    /* v8 ignore next -- @preserve */
    aliases.push(alias ?? '');
    const result = processCELExpression(transformAliasInExpression(condition, alias));
    aliases.pop();
    subqueryDepth--;
    return result;
  };

  const prepare = options.generateIDs ? prepareRuleGroup : <T>(g: T) => g;

  const celParser = new CELParser(
    options.bigIntOnOverflow
      ? { parseInteger: (s: string) => applyBigIntOnOverflow(Number.parseInt(s), s, true) }
      : {}
  );
  let processedCEL: CELExpression;
  try {
    processedCEL = (celParser.parse(cel) as ParsedCEL).value;
  } catch {
    return prepare(emptyQuery);
  }
  const result = processCELExpression(processedCEL);
  if (result) {
    if (isRuleGroup(result)) {
      return prepare(result);
    }
    return prepare({ rules: [result], ...(ic ? {} : { combinator: 'and' }) });
  }

  return prepare(emptyQuery);
}

export { parseCEL };
