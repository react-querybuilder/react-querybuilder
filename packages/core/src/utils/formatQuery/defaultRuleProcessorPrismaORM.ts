import type { RuleProcessor } from '../../types';
import { toArray } from '../arrayUtils';
import { lc } from '../misc';
import type { PrismaORMFunctionsLike } from './defaultRuleGroupProcessorPrismaORM';
import {
  isValidValue,
  processMatchMode,
  regexFallbackRule,
  shouldRenderAsNumber,
  parseNumberForFormat,
} from './utils';

type PrismaORMFieldLike = Record<string, (value?: unknown) => PrismaORMFieldLike>;

/**
 * Default rule processor used by {@link formatQuery} for the "prisma_orm" format (Prisma ORM 8+).
 *
 * @group Export
 */
export const defaultRuleProcessorPrismaORM: RuleProcessor = (
  ruleParam,
  // v8 ignore next
  options = {}
) => {
  const {
    bigIntOnOverflow,
    parseNumbers,
    preserveValueOrder,
    escapeLikeWildcards,
    context = {},
  } = options;
  const { prismaModel, prismaFns } = context as {
    prismaModel?: Record<string, PrismaORMFieldLike>;
    prismaFns?: PrismaORMFunctionsLike;
  };

  // Match modes are not supported in this format
  if (!prismaModel || !prismaFns || processMatchMode(ruleParam) !== null) return undefined;

  const { field, operator, value, valueSource } = regexFallbackRule(ruleParam);
  const operatorLC = lc(operator);
  const valueIsField = valueSource === 'field';

  // Prisma throws if the field doesn't exist, so don't access it until necessary
  const column = () => prismaModel[field];

  const fieldOrValue = (v: unknown) =>
    valueIsField
      ? prismaModel[v as string]
      : parseNumbers && shouldRenderAsNumber(v, true)
        ? parseNumberForFormat(v, { parseNumbers: true, bigIntOnOverflow })
        : v;

  const like = (prefix: string, suffix: string, negate = false) => {
    // Patterns can't be concatenated with fields
    if (valueIsField) return undefined;
    const pattern = escapeLikeWildcards ? `${value}`.replaceAll(/[\\%_]/g, String.raw`\$&`) : value;
    const condition = column().like(`${prefix}${pattern}${suffix}`);
    return negate ? condition.eq(false) : condition;
  };

  switch (operatorLC) {
    case '=':
      return column().eq(fieldOrValue(value));
    case '!=':
      return column().neq(fieldOrValue(value));
    case '<':
      return column().lt(fieldOrValue(value));
    case '<=':
      return column().lte(fieldOrValue(value));
    case '>':
      return column().gt(fieldOrValue(value));
    case '>=':
      return column().gte(fieldOrValue(value));

    case 'contains':
      return like('%', '%');
    case 'beginswith':
      return like('', '%');
    case 'endswith':
      return like('%', '');
    case 'doesnotcontain':
      return like('%', '%', true);
    case 'doesnotbeginwith':
      return like('', '%', true);
    case 'doesnotendwith':
      return like('%', '', true);

    case 'null':
      return column().isNull();
    case 'notnull':
      return column().isNotNull();

    case 'in':
      return column().in(toArray(value).map(v => fieldOrValue(v)));
    case 'notin':
      return column().notIn(toArray(value).map(v => fieldOrValue(v)));

    case 'between':
    case 'notbetween': {
      const valueAsArray = toArray(value);
      const [first, second] = valueAsArray;
      if (valueAsArray.length < 2 || !isValidValue(first) || !isValidValue(second)) {
        return undefined;
      }

      let from: unknown = first;
      let to: unknown = second;
      // For backwards compatibility, default to parsing numbers for between operators
      // unless parseNumbers is explicitly set to false
      const shouldParseNumbers = parseNumbers !== false;
      if (valueIsField) {
        from = prismaModel[first];
        to = prismaModel[second];
      } else if (
        shouldRenderAsNumber(first, shouldParseNumbers) &&
        shouldRenderAsNumber(second, shouldParseNumbers)
      ) {
        const firstNum = parseNumberForFormat(first, {
          parseNumbers: shouldParseNumbers,
          bigIntOnOverflow,
        });
        const secondNum = parseNumberForFormat(second, {
          parseNumbers: shouldParseNumbers,
          bigIntOnOverflow,
        });
        const swap = !preserveValueOrder && secondNum < firstNum;
        from = swap ? secondNum : firstNum;
        to = swap ? firstNum : secondNum;
      }

      return operatorLC === 'between'
        ? prismaFns.and(column().gte(from), column().lte(to))
        : prismaFns.or(column().lt(from), column().gt(to));
    }
  }

  return undefined;
};
