import type { ParseNumbersPropConfig, RuleProcessor } from '../../types';
import { toArray } from '../arrayUtils';
import { lc } from '../misc';
import { parseNumber } from '../parseNumber';
import { toStringOperand } from './internalUtils';
import {
  isValidValue,
  prismaOperators,
  processMatchMode,
  regexFallbackRule,
  shouldRenderAsNumber,
} from './utils';

// Prisma rejects `bigint`s for `Int` fields, but `number`s can't hold unsafe integers
const toSafeNumber = (value: unknown) =>
  typeof value === 'bigint' && Number.isSafeInteger(Number(value)) ? Number(value) : value;

const processNumber = <T>(value: unknown, fallback: T, parseNumbers?: ParseNumbersPropConfig) =>
  typeof value === 'bigint'
    ? toSafeNumber(value)
    : shouldRenderAsNumber(value, !!parseNumbers)
      ? Number(parseNumber(value, { parseNumbers: !!parseNumbers }))
      : fallback;

/**
 * Default rule processor used by {@link formatQuery} for "prisma" format.
 *
 * @group Export
 */
export const defaultRuleProcessorPrisma: RuleProcessor = (
  rule,
  // v8 ignore next
  options = {}
) => {
  const { field, operator, value, valueSource } = regexFallbackRule(rule);
  // v8 ignore next
  const { parseNumbers, preserveValueOrder } = options;

  // Neither field-to-field comparisons nor match modes are supported in this format
  if (valueSource === 'field' || processMatchMode(rule) !== null) return undefined;

  const operatorLC = lc(operator);
  switch (operatorLC) {
    case '=':
      return { [field]: processNumber(value, value, parseNumbers) };

    case '!=':
    case '<':
    case '<=':
    case '>':
    case '>=': {
      const prismaOperator = prismaOperators[operatorLC];
      return {
        [field]: {
          [prismaOperator]: processNumber(value, value, parseNumbers),
        },
      };
    }

    case 'contains':
      return { [field]: { contains: toStringOperand(value) } };

    case 'beginswith':
      return { [field]: { startsWith: toStringOperand(value) } };

    case 'endswith':
      return { [field]: { endsWith: toStringOperand(value) } };

    case 'doesnotcontain':
      return { NOT: { [field]: { contains: toStringOperand(value) } } };

    case 'doesnotbeginwith':
      return { NOT: { [field]: { startsWith: toStringOperand(value) } } };

    case 'doesnotendwith':
      return { NOT: { [field]: { endsWith: toStringOperand(value) } } };

    case 'null':
      return { [field]: null };

    case 'notnull':
      return { [field]: { not: null } };

    case 'in':
    case 'notin': {
      const valueAsArray = toArray(value);
      return {
        [field]: {
          [prismaOperators[operatorLC]]: valueAsArray.map(val =>
            processNumber(val, val, parseNumbers)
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
        const [first, second] = valueAsArray.map(v => toSafeNumber(v));
        // For backwards compatibility, default to parsing numbers for between operators
        // unless parseNumbers is explicitly set to false
        const shouldParseNumbers = !(parseNumbers === false);
        const firstNum = shouldRenderAsNumber(first, shouldParseNumbers)
          ? parseNumber(first, { parseNumbers })
          : Number.NaN;
        const secondNum = shouldRenderAsNumber(second, shouldParseNumbers)
          ? parseNumber(second, { parseNumbers })
          : Number.NaN;
        let firstValue = Number.isNaN(firstNum) ? first : firstNum;
        let secondValue = Number.isNaN(secondNum) ? second : secondNum;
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

        return operatorLC === 'between'
          ? { [field]: { gte: firstValue, lte: secondValue } }
          : { OR: [{ [field]: { lt: firstValue } }, { [field]: { gt: secondValue } }] };
      } else {
        return '';
      }
    }
  }
  return '';
};
