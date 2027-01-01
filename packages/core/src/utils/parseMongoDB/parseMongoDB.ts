import { defaultOperatorNegationMap } from '../../defaults';
import type {
  DefaultOperatorName,
  DefaultRuleGroupType,
  DefaultRuleGroupTypeAny,
  DefaultRuleGroupTypeIC,
  DefaultRuleType,
  ExpressionNode,
  RuleGroupType,
  RuleType,
} from '../../types';
import type { ParserCommonOptions } from '../../types/import';
import type { Except } from '../../types/typeUtils';
import { joinWith } from '../arrayUtils';
import { convertToIC } from '../convertQuery';
import { isRuleGroupType } from '../isRuleGroup';
import { isPojo } from '../misc';
import { objectKeys } from '../objectUtils';
import {
  emptyGroup,
  fieldIsValidUtil,
  getFieldsArray,
  negateGroup,
  shouldParseRegex,
} from '../parserUtils';
import { prepareRuleGroup } from '../prepareQueryObjects';
import { escapeRegexLiteral, regexToStringMatch } from '../regexLiteral';
import type {
  MongoDBExpressionOperand,
  MongoDbSupportedOperators,
  ParseMongoDBExpressionContext,
} from './types';
import {
  flipMongoDbOperator,
  getRegExStr,
  isMongoDBExpressionOperand,
  isMongoDbComparable,
  isMongoDbFieldPath,
  isPrimitive,
  mongoDbExprComparisonMap,
  mongoDbFieldPair,
  mongoDbFieldRef,
  mongoDbToRqbOperatorMap,
  parseJsonWithBigInts,
} from './utils';

/**
 * Options object for {@link parseMongoDB}.
 */
export interface ParseMongoDbOptions extends ParserCommonOptions {
  /**
   * When `true`, MongoDB rules in the form of `{ fieldName: { $not: { <...rule> } } }`
   * will be parsed into a rule group with the `not` attribute set to `true`. By default
   * (i.e., when this attribute is `false`), such "`$not`" rules will be parsed into a
   * rule with a negated operator.
   *
   * For example, with `preventOperatorNegation` set to `true`, a MongoDB rule like this...
   *
   * ```ts
   * { fieldName: { $not: { $eq: 1 } } }
   * ```
   *
   * ...would yield a rule group like this:
   *
   * ```ts
   * {
   *   combinator: 'and',
   *   not: true,
   *   rules: [{ field: 'fieldName', operator: '=', value: 1 }]
   * }
   * ```
   *
   * By default, the same MongoDB rule would yield a rule like this:
   *
   * ```ts
   * { field: 'fieldName', operator: '!=', value: 1 }
   * //              negated operator ^
   * ```
   *
   * @default false
   */
  preventOperatorNegation?: boolean;
  /**
   * Map of additional operators to their respective processing functions. Operators
   * must begin with `"$"`. Processing functions should return either a {@link index!RuleType RuleType}
   * or {@link index!RuleGroupType RuleGroupType}.
   *
   * (The functions should _not_ return {@link index!RuleGroupTypeIC RuleGroupTypeIC}, even if using independent
   * combinators. If the `independentCombinators` option is `true`, `parseMongoDB`
   * will convert the final query to {@link index!RuleGroupTypeIC RuleGroupTypeIC} before returning it.)
   *
   * @default {}
   */
  additionalOperators?: Record<
    `$${string}`,
    (
      field: string,
      operator: string,
      // oxlint-disable-next-line typescript/no-explicit-any
      value: any,
      options: ParserCommonOptions
    ) => RuleType | RuleGroupType
  >;
  /**
   * Handler that converts a MongoDB aggregation-expression operand (within `$expr`) into an
   * {@link ExpressionNode}. Return `null` to reject (the rule is dropped). Supplied by
   * `@react-querybuilder/expr` (`expressionParserMongoDB`). When omitted, expression
   * operands are ignored (rule dropped).
   */
  getExpression?: (
    node: MongoDBExpressionOperand,
    ctx: ParseMongoDBExpressionContext
  ) => ExpressionNode | null;
}

const emptyRuleGroup: DefaultRuleGroupType = { combinator: 'and', rules: [] };

// `{}`, `{$expr:true}` (formatter's empty-group output), or `$and` of only those, w/ or w/o
// `$comment`
const isMatchAll = (obj: Record<string, unknown>): boolean =>
  Object.entries(obj).every(
    ([k, v]) =>
      k === '$comment' ||
      (k === '$expr' && v === true) ||
      (k === '$and' && Array.isArray(v) && v.length > 0 && v.every(c => isPojo(c) && isMatchAll(c)))
  );

/**
 * Converts a MongoDB query object or parseable string into a query suitable
 * for the {@link react-querybuilder!QueryBuilder QueryBuilder} component's `query` or `defaultQuery` props
 * ({@link index!DefaultRuleGroupType DefaultRuleGroupType}).
 */
// oxlint-disable-next-line typescript/no-explicit-any
function parseMongoDB(mongoDbRules: string | Record<string, any>): DefaultRuleGroupType;
/**
 * Converts a MongoDB query object or parseable string into a query suitable
 * for the {@link react-querybuilder!QueryBuilder QueryBuilder} component's `query` or `defaultQuery` props
 * ({@link index!DefaultRuleGroupType DefaultRuleGroupType}).
 */
function parseMongoDB(
  // oxlint-disable-next-line typescript/no-explicit-any
  mongoDbRules: string | Record<string, any>,
  options: Except<ParseMongoDbOptions, 'independentCombinators'> & {
    independentCombinators?: false;
  }
): DefaultRuleGroupType;
/**
 * Converts a MongoDB query object or parseable string into a query suitable
 * for the {@link react-querybuilder!QueryBuilder QueryBuilder} component's `query` or `defaultQuery` props
 * ({@link index!DefaultRuleGroupTypeIC DefaultRuleGroupTypeIC}).
 */
function parseMongoDB(
  // oxlint-disable-next-line typescript/no-explicit-any
  mongoDbRules: string | Record<string, any>,
  options: Except<ParseMongoDbOptions, 'independentCombinators'> & {
    independentCombinators: true;
  }
): DefaultRuleGroupTypeIC;
function parseMongoDB(
  // oxlint-disable-next-line typescript/no-explicit-any
  mongoDbRules: string | Record<string, any>,
  options: ParseMongoDbOptions = {}
): DefaultRuleGroupTypeAny {
  const listsAsArrays = !!options.listsAsArrays;
  const fieldsFlat = getFieldsArray(options.fields);
  const getValueSources = options.getValueSources;
  const additionalOperators = options.additionalOperators ?? {};
  const preventOperatorNegation = !!options.preventOperatorNegation;
  const getExpression = options.getExpression;
  const { additionalOperators: _ao, ...otherOptions } = options;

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

  // Without `listsAsArrays`, list items and range bounds are converted to strings
  const isListItem = (v: unknown) => isPrimitive(v) || (listsAsArrays && isMongoDbComparable(v));

  const exprCtx: ParseMongoDBExpressionContext = {
    fieldExists: fieldName => fieldsFlat.length === 0 || fieldsFlat.some(f => f.name === fieldName),
  };

  // Number of unsupported conditions so far. `$or`, `$not`, and clauses of `$nor` are ignored if
  // parsing them increases it, since omitting part of one would change its meaning. Conditions
  // rejected per `fields`/`getValueSources` aren't counted.
  let unsupportedCount = 0;
  const unsupported = (): false => {
    unsupportedCount++;
    return false;
  };

  /**
   * Parses a `$expr` payload that carries arithmetic/function expression operands. Returns a
   * rule, `false` to drop, or `undefined` when the payload is not an expression form (so the
   * caller falls through to the stock `$expr` handling).
   */
  function processMongoDbExprExpression(
    op: string,
    // oxlint-disable-next-line typescript/no-explicit-any
    payload: any
  ): DefaultRuleType | false | undefined {
    // v8 ignore next -- guarded at call site
    if (!getExpression) return undefined;
    const parseOperand = (node: MongoDBExpressionOperand) => {
      let hasInvalidField = false;
      const fieldExists = (fieldName: string) => {
        const exists = exprCtx.fieldExists(fieldName);
        hasInvalidField ||= !exists;
        return exists;
      };
      return getExpression(node, { fieldExists }) || (!hasInvalidField && unsupported());
    };

    // Comparison: { $gt: [lhs, rhs] } with an expression operand
    if (op in mongoDbExprComparisonMap && Array.isArray(payload) && payload.length === 2) {
      const [l, r] = payload;
      const lIsExpr = isMongoDBExpressionOperand(l);
      const rIsExpr = isMongoDBExpressionOperand(r);
      if (!lIsExpr && !rIsExpr) return undefined;
      // Variables (`$$v`) can't be represented
      if (mongoDbFieldRef(lIsExpr ? r : l)?.startsWith('$')) return unsupported();
      const rqbOp = mongoDbExprComparisonMap[op];

      if (lIsExpr && rIsExpr) {
        // expression <op> expression → both sides on lhs/value
        const lhs = parseOperand(l);
        const rhs = parseOperand(r);
        if (lhs && rhs) {
          return { field: '', operator: rqbOp, lhs, value: rhs, valueSource: 'expression' };
        }
        return false;
      }

      if (rIsExpr) {
        const field = mongoDbFieldRef(l);
        if (field !== null) {
          // field <op> expression → rhs expression
          const node = parseOperand(r);
          if (node && fieldIsValid(field, rqbOp)) {
            return { field, operator: rqbOp, value: node, valueSource: 'expression' };
          }
          return false;
        }
        // literal <op> expression → lhs = expression, flip operator
        if (!isMongoDbComparable(l)) return unsupported();
        const node = parseOperand(r);
        if (node) {
          return { field: '', operator: flipMongoDbOperator(rqbOp), lhs: node, value: l };
        }
        return false;
      }

      // lIsExpr && !rIsExpr
      const field = mongoDbFieldRef(r);
      if (field !== null) {
        // expression <op> field → flip to field <op> expression
        const flipped = flipMongoDbOperator(rqbOp);
        const node = parseOperand(l);
        if (node && fieldIsValid(field, flipped)) {
          return { field, operator: flipped, value: node, valueSource: 'expression' };
        }
        return false;
      }
      // expression <op> literal → lhs = expression, plain value
      if (!isMongoDbComparable(r)) return unsupported();
      const node = parseOperand(l);
      if (node) {
        return { field: '', operator: rqbOp, lhs: node, value: r };
      }
      return false;
    }

    // Between: { $and: [{ $gte: [lhs, from] }, { $lte: [lhs, to] }] }
    // notBetween: { $or: [{ $lt: [lhs, from] }, { $gt: [lhs, to] }] }
    if ((op === '$and' || op === '$or') && Array.isArray(payload) && payload.length === 2) {
      const between = op === '$and';
      const [c1, c2] = payload;
      if (!isPojo(c1) || !isPojo(c2)) return undefined;
      const k1 = objectKeys(c1)[0];
      const k2 = objectKeys(c2)[0];
      const [expK1, expK2] = between ? ['$gte', '$lte'] : ['$lt', '$gt'];
      if (k1 !== expK1 || k2 !== expK2) return undefined;
      const a1 = c1[k1];
      const a2 = c2[k2];
      if (!Array.isArray(a1) || a1.length !== 2 || !Array.isArray(a2) || a2.length !== 2) {
        return undefined;
      }
      const field = mongoDbFieldRef(a1[0]);
      if (field === null || field !== mongoDbFieldRef(a2[0])) return undefined;
      const [from, to] = [a1[1], a2[1]];
      if (!isMongoDBExpressionOperand(from) && !isMongoDBExpressionOperand(to)) return undefined;
      if (
        field.startsWith('$') ||
        [from, to].some(v => !isMongoDBExpressionOperand(v) && !isMongoDbComparable(v))
      ) {
        return unsupported();
      }
      const fromNode = parseOperand(from);
      const toNode = parseOperand(to);
      const operator: DefaultOperatorName = between ? 'between' : 'notBetween';
      if (fromNode && toNode && fieldIsValid(field, operator)) {
        return { field, operator, value: [fromNode, toNode], valueSource: 'expression' };
      }
      return false;
    }

    return undefined;
  }

  /** Parses `{ $eq: ["$f1", "$f2"] }`, etc. Returns `undefined` if not a field comparison. */
  function processFieldComparison(op: string, operands: unknown) {
    const fieldPair = /^\$(eq|ne|gte?|lte?)$/.test(op) && mongoDbFieldPair(operands);
    if (!fieldPair) return undefined;
    const [field, value] = fieldPair;
    const operator = mongoDbExprComparisonMap[op];
    return (
      fieldIsValid(field, operator, value) &&
      ({ field, operator, value, valueSource: 'field' } satisfies DefaultRuleType)
    );
  }

  /**
   * Combines two comparisons of the same field to other fields into a "between"/"notBetween" rule,
   * or a group if only the individual comparisons are valid. Returns `false` if either bound is
   * invalid, `undefined` if not a range.
   */
  function processFieldRange(
    operator: 'between' | 'notBetween',
    lower: unknown,
    upper: unknown
  ): DefaultRuleType | DefaultRuleGroupType | false | undefined {
    const [field, from] = mongoDbFieldPair(lower) ?? [];
    const [upperField, to] = mongoDbFieldPair(upper) ?? [];
    if (!field || !from || !to || field !== upperField) return undefined;
    if (![from, to].every(f => fieldIsValid(field, operator, f))) {
      const between = operator === 'between';
      const lowerRule = processFieldComparison(between ? '$gte' : '$lt', lower);
      const upperRule = processFieldComparison(between ? '$lte' : '$gt', upper);
      if (!lowerRule || !upperRule) return false;
      return { combinator: between ? 'and' : 'or', rules: [lowerRule, upperRule] };
    }
    const value = listsAsArrays ? [from, to] : joinWith([from, to], ',');
    return { field, operator, value, valueSource: 'field' };
  }

  /** Whether either bound of a range is disallowed. Custom bound handlers do their own validation. */
  function hasRejectedBound(field: string, ...bounds: ('$gte' | '$lte' | '$gt' | '$lt')[]) {
    return (
      !bounds.some(op => typeof additionalOperators[op] === 'function') &&
      !bounds.every(op => fieldIsValid(field, mongoDbToRqbOperatorMap[op]!))
    );
  }

  /**
   * Whether two `$and`/`$or` clauses are a range of one field with an invalid bound. If not importable
   * as "between"/"notBetween", the whole range is dropped, since keeping half of it could change the
   * query's meaning.
   */
  function isInvalidRange(
    clauses: Record<string, unknown>[],
    lowerOp: '$gte' | '$lt',
    upperOp: '$lte' | '$gt'
  ) {
    const [[field, a], [otherField, b]] = clauses.map(c => Object.entries(c)[0]);
    if (field !== otherField || field.startsWith('$') || !isPojo(a) || !isPojo(b)) return false;
    const ops = [...objectKeys(a), ...objectKeys(b)];
    const bounds = [lowerOp, upperOp];
    return (
      ops.length === 2 &&
      bounds.every(op => ops.includes(op)) &&
      hasRejectedBound(field, lowerOp, upperOp)
    );
  }

  function processMongoDbQueryBooleanOperator(
    field: string,
    mdbOperator: MongoDbSupportedOperators,
    // oxlint-disable-next-line typescript/no-explicit-any
    keyValue: any,
    regexOptions?: unknown
  ): DefaultRuleType | false {
    let operator: DefaultOperatorName = '=';
    // oxlint-disable-next-line typescript/no-explicit-any
    let value: any = '';

    if (
      mdbOperator === '$eq' ||
      mdbOperator === '$ne' ||
      mdbOperator === '$gt' ||
      mdbOperator === '$gte' ||
      mdbOperator === '$lt' ||
      mdbOperator === '$lte'
    ) {
      if (mdbOperator === '$ne' && keyValue === null) {
        if (fieldIsValid(field, 'notNull')) {
          return { field, operator: 'notNull', value: null };
        }
      } else if (!(keyValue instanceof RegExp)) {
        operator = mongoDbToRqbOperatorMap[mdbOperator]!;
        if (fieldIsValid(field, operator)) {
          return { field, operator, value: keyValue };
        }
      } else {
        return unsupported();
      }
    } else if (mdbOperator === '$regex' && typeof (keyValue?.source ?? keyValue) === 'string') {
      // Reverse `formatQuery` templates (`^x` → beginsWith, etc.); unescape plain literals
      const src = getRegExStr(keyValue);
      const { operator: op, value: v } = regexToStringMatch(src, 'find');
      if (shouldParseRegex(options, field)) {
        const regexFlags = [
          ...new Set(
            `${keyValue instanceof RegExp ? keyValue.flags : ''}${typeof regexOptions === 'string' ? regexOptions : ''}`.replaceAll(
              'g',
              ''
            )
          ),
        ].join('');
        const esc = escapeRegexLiteral(v);
        const rebuilt =
          op === 'beginsWith'
            ? `^${esc}`
            : op === 'endsWith'
              ? `${esc}$`
              : op === '='
                ? `^${esc}$`
                : esc;
        if (regexFlags || rebuilt !== src) {
          return fieldIsValid(field, 'matches')
            ? { field, operator: 'matches', value: src, ...(regexFlags ? { regexFlags } : {}) }
            : false;
        }
      }
      if (fieldIsValid(field, op)) {
        return { field, operator: op, value: v };
      }
    } else if (mdbOperator === '$in' && Array.isArray(keyValue) && keyValue.every(isListItem)) {
      if (fieldIsValid(field, 'in')) {
        value = listsAsArrays
          ? keyValue
          : joinWith(
              keyValue.map(v => `${v}`),
              ','
            );
        return { field, operator: 'in', value };
      }
    } else if (mdbOperator === '$nin' && Array.isArray(keyValue) && keyValue.every(isListItem)) {
      if (fieldIsValid(field, 'notIn')) {
        value = listsAsArrays
          ? keyValue
          : joinWith(
              keyValue.map(v => `${v}`),
              ','
            );
        return { field, operator: 'notIn', value };
      }
    } else {
      return unsupported();
    }

    return false;
  }

  function processMongoDbQueryObjectKey(
    key: string,
    // oxlint-disable-next-line typescript/no-explicit-any
    keyValue: any
  ): DefaultRuleType | DefaultRuleGroupType | false {
    let field = '';
    const previouslyUnsupported = unsupportedCount;

    // v8 ignore else
    if (key === '$and') {
      if (!Array.isArray(keyValue) || keyValue.length === 0 || !keyValue.every(v => isPojo(v))) {
        return unsupported();
      }

      // Check if this should result in a "between" clause
      if (keyValue.length === 2 && keyValue.every(kv => objectKeys(kv).length === 1)) {
        const [rule1, rule2] = keyValue;
        const [ruleKey1, ruleKey2] = keyValue.map(kv => objectKeys(kv)[0]);
        const clauses = { ...(rule1.$expr ?? rule1), ...(rule2.$expr ?? rule2) };
        const fieldRange = processFieldRange('between', clauses.$gte, clauses.$lte);
        if (fieldRange !== undefined) return fieldRange;
        if (
          ruleKey1 === ruleKey2 &&
          !ruleKey1.startsWith('$') &&
          fieldIsValid(ruleKey1, 'between') &&
          isPojo(rule1[ruleKey1]) &&
          objectKeys(rule1[ruleKey1]).length === 1 &&
          isPojo(rule2[ruleKey2]) &&
          objectKeys(rule2[ruleKey2]).length === 1 &&
          [...Object.values(rule1[ruleKey1]), ...Object.values(rule2[ruleKey2])].every(
            isListItem
          ) &&
          (('$gte' in rule1[ruleKey1] &&
            '$lte' in rule2[ruleKey2] &&
            rule2[ruleKey2].$lte >= rule1[ruleKey1].$gte) ||
            ('$lte' in rule1[ruleKey1] &&
              '$gte' in rule2[ruleKey2] &&
              rule1[ruleKey1].$lte >= rule2[ruleKey2].$gte))
        ) {
          // `??` would discard `null` bounds
          const [val1, val2] = [
            '$gte' in rule1[ruleKey1] ? rule1[ruleKey1].$gte : rule1[ruleKey1].$lte,
            '$lte' in rule2[ruleKey2] ? rule2[ruleKey2].$lte : rule2[ruleKey2].$gte,
          ];
          let value = listsAsArrays ? [val1, val2] : joinWith([val1, val2], ',');
          if (val1 > val2) {
            value = listsAsArrays ? [val2, val1] : joinWith([val2, val1], ',');
          }
          return { field: ruleKey1, operator: 'between', value };
        }
        if (isInvalidRange(keyValue, '$gte', '$lte')) {
          // Still count unsupported values
          keyValue.forEach(c => processMongoDbQueryObject(c));
          return false;
        }
      }

      const rules = keyValue.map(l => processMongoDbQueryObject(l)).filter(Boolean) as (
        | DefaultRuleType
        | DefaultRuleGroupType
      )[];

      return rules.length > 0 ? { combinator: 'and', rules } : false;
    } else if (key === '$or') {
      if (!Array.isArray(keyValue) || keyValue.length === 0 || !keyValue.every(v => isPojo(v))) {
        return unsupported();
      }

      // Check if this should result in "notBetween"
      if (keyValue.length === 2 && keyValue.every(kv => objectKeys(kv).length === 1)) {
        const [rule1, rule2] = keyValue;
        const [ruleKey1, ruleKey2] = keyValue.map(kv => objectKeys(kv)[0]);
        const clauses = { ...(rule1.$expr ?? rule1), ...(rule2.$expr ?? rule2) };
        const fieldRange = processFieldRange('notBetween', clauses.$lt, clauses.$gt);
        if (fieldRange !== undefined) return fieldRange;
        if (
          ruleKey1 === ruleKey2 &&
          !ruleKey1.startsWith('$') &&
          fieldIsValid(ruleKey1, 'notBetween') &&
          isPojo(rule1[ruleKey1]) &&
          objectKeys(rule1[ruleKey1]).length === 1 &&
          isPojo(rule2[ruleKey2]) &&
          objectKeys(rule2[ruleKey2]).length === 1 &&
          [...Object.values(rule1[ruleKey1]), ...Object.values(rule2[ruleKey2])].every(
            isListItem
          ) &&
          (('$gt' in rule1[ruleKey1] &&
            '$lt' in rule2[ruleKey2] &&
            rule1[ruleKey1].$gt >= rule2[ruleKey2].$lt) ||
            ('$lt' in rule1[ruleKey1] &&
              '$gt' in rule2[ruleKey2] &&
              rule2[ruleKey2].$gt >= rule1[ruleKey1].$lt))
        ) {
          // `??` would discard `null` bounds
          const [val1, val2] = [
            '$gt' in rule1[ruleKey1] ? rule1[ruleKey1].$gt : rule1[ruleKey1].$lt,
            '$lt' in rule2[ruleKey2] ? rule2[ruleKey2].$lt : rule2[ruleKey2].$gt,
          ];
          let value = listsAsArrays ? [val1, val2] : joinWith([val1, val2], ',');
          if (val1 > val2) {
            value = listsAsArrays ? [val2, val1] : joinWith([val2, val1], ',');
          }
          return { field: ruleKey1, operator: 'notBetween', value };
        }
        if (isInvalidRange(keyValue, '$lt', '$gt')) {
          // Still count unsupported values
          keyValue.forEach(c => processMongoDbQueryObject(c));
          return false;
        }
      }

      // Match-all clauses are kept as empty groups since omitting them would narrow the `$or`
      const rules = keyValue
        .map(l => (isMatchAll(l) ? emptyGroup() : processMongoDbQueryObject(l)))
        .filter(Boolean) as (DefaultRuleType | DefaultRuleGroupType)[];

      if (unsupportedCount > previouslyUnsupported) return false;
      return rules.length > 0 ? { combinator: 'or', rules } : false;
    } else if (key === '$nor') {
      if (!Array.isArray(keyValue) || keyValue.length === 0 || !keyValue.every(v => isPojo(v))) {
        return unsupported();
      }
      // Match-all clause => `$nor` matches none: NOT(empty group)
      if (keyValue.some(v => isMatchAll(v))) {
        return negateGroup(emptyGroup());
      }
      const rules = keyValue
        .map(l => {
          // Clauses are negated individually, so only the unsupported ones are dropped
          const count = unsupportedCount;
          const rule = processMongoDbQueryObject(l);
          return unsupportedCount === count && rule;
        })
        .filter(Boolean) as (DefaultRuleType | DefaultRuleGroupType)[];
      if (rules.length === 0) return false;
      if (rules.length > 1) return { combinator: 'or', not: true, rules };
      const [only] = rules;
      return isRuleGroupType(only) && !only.not
        ? { ...only, not: true }
        : { combinator: 'and', not: true, rules: [only] };
    } else if (key === '$not' && isPojo(keyValue)) {
      // Negated match-all => matches none
      if (isMatchAll(keyValue)) return negateGroup(emptyGroup());
      const ruleOrGroup = processMongoDbQueryObject(keyValue);
      if (ruleOrGroup && unsupportedCount === previouslyUnsupported) {
        if (isRuleGroupType(ruleOrGroup)) return negateGroup(ruleOrGroup);
        return preventOperatorNegation
          ? { combinator: 'and', rules: [ruleOrGroup], not: true }
          : { ...ruleOrGroup, operator: defaultOperatorNegationMap[ruleOrGroup.operator] };
      }
      return false;
    } else if (key === '$expr') {
      if (!isPojo(keyValue)) return keyValue === true ? false : unsupported();
      const op = objectKeys(keyValue)[0] as MongoDbSupportedOperators;
      if (getExpression) {
        const exprRule = processMongoDbExprExpression(op, keyValue[op]);
        if (exprRule !== undefined) return exprRule;
      }
      const fieldRule = processFieldComparison(op, keyValue[op]);
      if (fieldRule !== undefined) return fieldRule;
      if (
        /^\$(eq|gte?|lte?|n?in)$/.test(op) &&
        Array.isArray(keyValue[op]) &&
        keyValue[op].length === 2 &&
        typeof keyValue[op][0] === 'string' &&
        keyValue[op][0].startsWith('$')
      ) {
        field = keyValue[op][0].slice(1);
        const val = keyValue[op][1];
        if (
          (op === '$in' || op === '$nin') &&
          Array.isArray(val) &&
          val.length > 0 &&
          val.every(isMongoDbFieldPath)
        ) {
          const operator = op === '$in' ? 'in' : 'notIn';
          const names = val.map(v => v.slice(1));
          return names.every(name => fieldIsValid(field, operator, name))
            ? {
                field,
                operator,
                value: listsAsArrays ? names : joinWith(names, ','),
                valueSource: 'field',
              }
            : false;
        }
        // Variables (`$$v`), lists with fields and values, and aggregation objects (without a
        // `getExpression` handler) can't be represented
        if (
          field.startsWith('$') ||
          isPojo(val) ||
          [val].flat().some(v => typeof v === 'string' && v.startsWith('$')) ||
          // Lists are checked item by item
          (op !== '$in' && op !== '$nin' && !isMongoDbComparable(val))
        ) {
          return unsupported();
        }
        return processMongoDbQueryBooleanOperator(field, op, val);
      }
      return unsupported();
    } else if (key.startsWith('$')) {
      // `formatQuery` omits `$expr` from comparisons between fields
      return processFieldComparison(key, keyValue) ?? (key === '$comment' ? false : unsupported());
    } else if (key) {
      field = key;

      if (isPrimitive(keyValue)) {
        if (fieldIsValid(field, '=')) {
          return { field, operator: '=', value: keyValue };
        }
      } else if (keyValue instanceof RegExp && shouldParseRegex(options, field)) {
        return processMongoDbQueryBooleanOperator(field, '$regex', keyValue);
      } else if (keyValue === null) {
        if (fieldIsValid(field, 'null')) {
          return { field, operator: 'null', value: keyValue };
        }
      } else if (isPojo(keyValue)) {
        let betweenRule: DefaultRuleType | false = false;
        let notRule: DefaultRuleType | DefaultRuleGroupType | false = false;
        const additionalOpKeys = objectKeys(additionalOperators).map(o => o.replace(/^\$/, ''));
        const allOps = ['eq', 'ne', 'gte?', 'lte?', 'n?in', 'regex', 'not', ...additionalOpKeys];
        const acceptedOpsRegExp = new RegExp(`^\\$(${allOps.join('|')})$`);

        const operators = objectKeys(keyValue)
          .filter(o => acceptedOpsRegExp.test(o))
          // oxlint-disable-next-line no-array-sort
          .sort() as MongoDbSupportedOperators[];

        if (operators.length === 0) {
          return unsupported();
        }

        if ('$not' in keyValue && isPojo(keyValue.$not)) {
          const invertedNotRule = processMongoDbQueryObject({ [field]: keyValue.$not });
          if (invertedNotRule && unsupportedCount === previouslyUnsupported) {
            if (isRuleGroupType(invertedNotRule)) {
              notRule = negateGroup(invertedNotRule);
            } else {
              notRule = preventOperatorNegation
                ? { combinator: 'and', rules: [invertedNotRule], not: true }
                : {
                    ...invertedNotRule,
                    operator: defaultOperatorNegationMap[invertedNotRule.operator],
                  };
            }
          }
        }

        // Custom `$not` handles conditions the built-in one can't
        if (typeof additionalOperators.$not === 'function') {
          unsupportedCount = previouslyUnsupported;
        }

        const hasUnsupportedOperator = objectKeys(keyValue).some(
          o =>
            !acceptedOpsRegExp.test(o) &&
            o !== '$comment' &&
            !(o === '$options' && '$regex' in keyValue)
        );
        if (hasUnsupportedOperator) unsupported();

        // If only "between" is disallowed, the bounds are imported separately
        if (
          '$gte' in keyValue &&
          '$lte' in keyValue &&
          [keyValue.$gte, keyValue.$lte].every(isListItem) &&
          fieldIsValid(field, 'between')
        ) {
          // This is (at least) a compact "between" clause
          betweenRule = {
            field,
            operator: 'between',
            value: listsAsArrays
              ? [keyValue.$gte, keyValue.$lte]
              : joinWith([keyValue.$gte, keyValue.$lte], ','),
          };
        }

        // As in `isInvalidRange`
        const dropBounds =
          '$gte' in keyValue && '$lte' in keyValue && hasRejectedBound(field, '$gte', '$lte');

        const rules = operators
          // filter out $not
          .filter(op => !(notRule && op === '$not'))
          // filter out $gte and $lte if they were both present
          .filter(op => !(betweenRule && (op === '$gte' || op === '$lte')))
          .map(op => {
            if (op in additionalOperators && typeof additionalOperators[op] === 'function') {
              return additionalOperators[op](field, op, keyValue[op], otherOptions);
            }
            // Rejected `$not` conditions have already been counted if unsupported
            if (op === '$not' && isPojo(keyValue.$not)) return false;
            const rule = processMongoDbQueryBooleanOperator(
              field,
              op,
              keyValue[op],
              keyValue.$options
            );
            return !(dropBounds && (op === '$gte' || op === '$lte')) && rule;
          })
          .filter(Boolean) as (DefaultRuleGroupType | DefaultRuleType)[];

        if (notRule) {
          rules.unshift(notRule);
        }

        if (betweenRule) {
          rules.unshift(betweenRule);
        }

        if (rules.length === 0) {
          return false;
        }
        if (rules.length === 1) {
          return rules[0];
        }
        return { combinator: 'and', rules };
      } else {
        return unsupported();
      }
    }

    return false;
  }

  function processMongoDbQueryObject(
    // oxlint-disable-next-line typescript/no-explicit-any
    mongoDbQueryObject: Record<string, any>
  ): DefaultRuleGroupType | DefaultRuleType | false {
    const { $gte, $lte } = mongoDbQueryObject;
    const fieldRange = processFieldRange('between', $gte, $lte);
    const rules = objectKeys(mongoDbQueryObject)
      .filter(k => fieldRange === undefined || k !== '$lte')
      .map(k =>
        fieldRange !== undefined && k === '$gte'
          ? fieldRange
          : processMongoDbQueryObjectKey(k, mongoDbQueryObject[k])
      )
      .filter(Boolean) as DefaultRuleGroupType[];
    return rules.length === 1 ? rules[0] : rules.length > 1 ? { combinator: 'and', rules } : false;
  }

  const prepare = options.generateIDs ? prepareRuleGroup : <T>(g: T) => g;

  let mongoDbPOJO = mongoDbRules;
  if (typeof mongoDbRules === 'string') {
    try {
      mongoDbPOJO = (
        options.bigIntOnOverflow ? parseJsonWithBigInts(mongoDbRules) : JSON.parse(mongoDbRules)
      ) as Record<string, unknown>;
    } catch {
      return prepare(emptyRuleGroup);
    }
  }

  // Bail if the mongoDbPOJO is not actually a POJO
  if (!isPojo(mongoDbPOJO)) {
    return prepare(emptyRuleGroup);
  }

  const result = processMongoDbQueryObject(mongoDbPOJO);
  const finalQuery: DefaultRuleGroupType = result
    ? isRuleGroupType(result)
      ? result
      : { combinator: 'and', rules: [result] }
    : emptyRuleGroup;
  return prepare(options.independentCombinators ? convertToIC(finalQuery) : finalQuery);
}

export { parseMongoDB };
