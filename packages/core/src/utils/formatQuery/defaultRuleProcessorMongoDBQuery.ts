import type { RuleProcessor } from '../../types';
import { toArray } from '../arrayUtils';
import { lc } from '../misc';
import { escapeRegexLiteral } from '../regexLiteral';
import { defaultRuleGroupProcessorMongoDBQuery } from './defaultRuleGroupProcessorMongoDBQuery';
import { scopeSubquery } from './internalUtils';
import {
  getJSPropertyAccessor,
  isValidValue,
  mongoOperators,
  processMatchMode,
  regexFallbackRule,
  sanitizeRegexFlags,
  shouldRenderAsNumber,
  parseNumberForFormat,
} from './utils';

// `$where` is server-side JS; non-identifier path segments → bracket access
const jsRef = (f: unknown) => getJSPropertyAccessor(`${f}`);

/**
 * Whether a value is a `bigint` outside the safe range of `number` that fits in an `int64`. Those
 * stay `bigint`s in MongoDB queries; BSON drivers wrap anything larger.
 *
 * @group Export
 */
export const isInt64Only = (value: unknown): value is bigint =>
  typeof value === 'bigint' &&
  !Number.isSafeInteger(Number(value)) &&
  BigInt.asIntN(64, value) === value;

const processNumber = <T>(
  value: unknown,
  fallback: T,
  parseNumbers = false,
  bigIntOnOverflow?: boolean
) => {
  if (!shouldRenderAsNumber(value, parseNumbers || typeof value === 'bigint')) return fallback;
  const n = parseNumberForFormat(value, { parseNumbers: 'strict', bigIntOnOverflow });
  return isInt64Only(n) ? n : Number(n);
};

// `$regexMatch` errors on non-string (non-null) input; non-strings never match
const regexMatch = (field: string, regex: unknown, neg: boolean, options?: string) => {
  const m = { $regexMatch: { input: `$${field}`, regex, ...(options ? { options } : {}) } };
  return { $cond: [{ $eq: [{ $type: `$${field}` }, 'string'] }, neg ? { $not: m } : m, neg] };
};

/**
 * Default rule processor used by {@link formatQuery} for "mongodb_query" format.
 *
 * @group Export
 */
export const defaultRuleProcessorMongoDBQuery: RuleProcessor = (
  rule,
  // v8 ignore next
  options = {}
) => {
  const { field, operator, value, valueSource } = rule;
  const { bigIntOnOverflow, parseNumbers, preserveValueOrder, context } = options;
  const valueIsField = valueSource === 'field';

  const { avoidFieldsAsKeys } = (context ?? {}) as { avoidFieldsAsKeys?: boolean };

  const matchEval = processMatchMode(rule);

  if (matchEval === false) {
    return undefined;
  } else if (matchEval) {
    const { mode, threshold } = matchEval;

    const totalCount = { $size: { $ifNull: [`$${field}`, []] } };
    const processSubquery = (elementRef: string, subqueryContext: Record<string, unknown>) =>
      defaultRuleGroupProcessorMongoDBQuery(
        ...scopeSubquery(
          rule,
          {
            ...options,
            // We have to override `ruleProcessor` in case original `format` is "mongodb"
            ruleProcessor: defaultRuleProcessorMongoDBQuery,
            context: { ...options.context, ...subqueryContext },
          },
          {},
          r => ({ ...r, field: r.field ? `${elementRef}.${r.field}` : elementRef })
        )
      );
    const subQueryNoAggCtx = processSubquery(field, { avoidFieldsAsKeys: false });
    const subQueryWithAggCtx = processSubquery('$item', {
      avoidFieldsAsKeys: true,
      inExpressionContext: true,
    });

    // Every subquery rule was omitted
    if (!subQueryNoAggCtx) return undefined;

    const filteredCount = {
      $size: {
        $ifNull: [
          { $filter: { input: `$${field}`, as: 'item', cond: { $and: [subQueryWithAggCtx] } } },
          [],
        ],
      },
    };

    switch (mode) {
      case 'all':
        return { $expr: { $eq: [filteredCount, totalCount] } };

      case 'none':
        return { $nor: [subQueryNoAggCtx] };

      case 'some':
        return subQueryNoAggCtx;

      case 'atleast':
      case 'atmost':
      case 'exactly': {
        const op =
          mode === 'atleast'
            ? mongoOperators['>=']
            : mode === 'atmost'
              ? mongoOperators['<=']
              : mongoOperators['='];

        if (threshold > 0 && threshold < 1) {
          return { $expr: { [op]: [filteredCount, { $multiply: [totalCount, threshold] }] } };
        }
        return { $expr: { [op]: [filteredCount, threshold] } };
      }
    }
  }

  if (operator === '=' && !valueIsField) {
    return avoidFieldsAsKeys
      ? { $eq: [`$${field}`, processNumber(value, value, parseNumbers, bigIntOnOverflow)] }
      : { [field]: processNumber(value, value, parseNumbers, bigIntOnOverflow) };
  }

  const operatorLC = lc(operator);

  if (operatorLC === 'matches' || operatorLC === 'doesnotmatch') {
    if (valueIsField) {
      return defaultRuleProcessorMongoDBQuery(regexFallbackRule(rule), options);
    }
    const $options = sanitizeRegexFlags(rule.regexFlags, 'imsx');
    const neg = operatorLC === 'doesnotmatch';
    if (avoidFieldsAsKeys) {
      // `$literal` so a leading `$` isn't read as a field path
      return regexMatch(field, { $literal: `${value}` }, neg, $options);
    }
    const m = { $regex: `${value}`, ...($options ? { $options } : {}) };
    return { [field]: neg ? { $not: m } : m };
  }

  // String-match values are literals, not patterns
  const rx = escapeRegexLiteral(`${value}`);
  switch (operatorLC) {
    case '<':
    case '<=':
    case '=':
    case '!=':
    case '>':
    case '>=': {
      const mongoOperator = mongoOperators[operatorLC];
      return valueIsField
        ? { [mongoOperator]: [`$${field}`, `$${value}`] }
        : avoidFieldsAsKeys
          ? {
              $and: [
                { $ne: [`$${field}`, null] },
                {
                  [mongoOperator]: [
                    `$${field}`,
                    processNumber(value, value, parseNumbers, bigIntOnOverflow),
                  ],
                },
              ],
            }
          : {
              [field]: {
                [mongoOperator]: processNumber(value, value, parseNumbers, bigIntOnOverflow),
              },
            };
    }

    case 'contains':
      return valueIsField
        ? { $where: `${jsRef(field)}.includes(${jsRef(value)})` }
        : avoidFieldsAsKeys
          ? regexMatch(field, rx, false)
          : { [field]: { $regex: rx } };

    case 'beginswith':
      return valueIsField
        ? { $where: `${jsRef(field)}.startsWith(${jsRef(value)})` }
        : avoidFieldsAsKeys
          ? regexMatch(field, `^${rx}`, false)
          : { [field]: { $regex: `^${rx}` } };

    case 'endswith':
      return valueIsField
        ? { $where: `${jsRef(field)}.endsWith(${jsRef(value)})` }
        : avoidFieldsAsKeys
          ? regexMatch(field, `${rx}$`, false)
          : { [field]: { $regex: `${rx}$` } };

    case 'doesnotcontain':
      return valueIsField
        ? { $where: `!${jsRef(field)}.includes(${jsRef(value)})` }
        : avoidFieldsAsKeys
          ? regexMatch(field, rx, true)
          : { [field]: { $not: { $regex: rx } } };

    case 'doesnotbeginwith':
      return valueIsField
        ? { $where: `!${jsRef(field)}.startsWith(${jsRef(value)})` }
        : avoidFieldsAsKeys
          ? regexMatch(field, `^${rx}`, true)
          : { [field]: { $not: { $regex: `^${rx}` } } };

    case 'doesnotendwith':
      return valueIsField
        ? { $where: `!${jsRef(field)}.endsWith(${jsRef(value)})` }
        : avoidFieldsAsKeys
          ? regexMatch(field, `${rx}$`, true)
          : { [field]: { $not: { $regex: `${rx}$` } } };

    case 'null':
      return avoidFieldsAsKeys ? { $eq: [`$${field}`, null] } : { [field]: null };

    case 'notnull':
      return avoidFieldsAsKeys ? { $ne: [`$${field}`, null] } : { [field]: { $ne: null } };

    case 'in':
    case 'notin': {
      const valueAsArray = toArray(value);
      return valueIsField
        ? {
            $where: `${operatorLC === 'notin' ? '!' : ''}[${valueAsArray
              .map(val => jsRef(val))
              .join(',')}].includes(${jsRef(field)})`,
          }
        : avoidFieldsAsKeys
          ? operatorLC === 'notin'
            ? {
                $not: {
                  [mongoOperators.in]: [
                    `$${field}`,
                    valueAsArray.map(val =>
                      processNumber(val, val, parseNumbers, bigIntOnOverflow)
                    ),
                  ],
                },
              }
            : {
                [mongoOperators[operatorLC]]: [
                  `$${field}`,
                  valueAsArray.map(val => processNumber(val, val, parseNumbers, bigIntOnOverflow)),
                ],
              }
          : {
              [field]: {
                [mongoOperators[operatorLC]]: valueAsArray.map(val =>
                  processNumber(val, val, parseNumbers, bigIntOnOverflow)
                ),
              },
            };
    }

    case 'between':
    case 'notbetween': {
      const valueAsArray = toArray(value);
      if (
        valueAsArray.length >= 2 &&
        isValidValue(valueAsArray[0]) &&
        isValidValue(valueAsArray[1])
      ) {
        const [first, second] = valueAsArray;
        const firstNum = processNumber(first, Number.NaN, true, bigIntOnOverflow);
        const secondNum = processNumber(second, Number.NaN, true, bigIntOnOverflow);
        let firstValue = valueIsField ? first : Number.isNaN(firstNum) ? first : firstNum;
        let secondValue = valueIsField ? second : Number.isNaN(secondNum) ? second : secondNum;
        if (
          !preserveValueOrder &&
          firstValue === firstNum &&
          secondValue === secondNum &&
          secondNum < firstNum
        ) {
          const tempNum = secondNum;
          secondValue = firstNum;
          firstValue = tempNum;
        }

        if (operatorLC === 'between') {
          return valueIsField
            ? { $gte: [`$${field}`, `$${firstValue}`], $lte: [`$${field}`, `$${secondValue}`] }
            : avoidFieldsAsKeys
              ? {
                  $and: [{ $gte: [`$${field}`, firstValue] }, { $lte: [`$${field}`, secondValue] }],
                }
              : { [field]: { $gte: firstValue, $lte: secondValue } };
        } else {
          return valueIsField
            ? {
                $or: [
                  { $lt: [`$${field}`, `$${firstValue}`] },
                  { $gt: [`$${field}`, `$${secondValue}`] },
                ],
              }
            : avoidFieldsAsKeys
              ? {
                  $or: [{ $lt: [`$${field}`, firstValue] }, { $gt: [`$${field}`, secondValue] }],
                }
              : { $or: [{ [field]: { $lt: firstValue } }, { [field]: { $gt: secondValue } }] };
        }
      } else {
        return '';
      }
    }
  }
  return '';
};
