import type { Op as _OpTypes, col as _colType, fn as _fnType } from 'sequelize';
import type { RuleProcessor } from '../../types';
import type { Simplify } from '../../types/typeUtils';
import { toArray } from '../arrayUtils';
import { lc } from '../misc';
import { getSQLRegexPatternValue } from './sqlRegex';
import {
  isRegexOperator,
  isValidValue,
  processMatchMode,
  regexFallbackRule,
  sanitizeRegexFlags,
  shouldRenderAsNumber,
  toInlineFlagsRegex,
  parseNumberForFormat,
} from './utils';

// Presets w/o `Op.regexp` support in Sequelize
const nonRegexPresets = new Set(['ansi', 'mssql', 'oracle']);

type OpTypes = Simplify<typeof _OpTypes>;
type ColType = typeof _colType;
type FnType = typeof _fnType;

/**
 * Default rule processor used by {@link formatQuery} for the "sequelize" format.
 *
 * @group Export
 */
export const defaultRuleProcessorSequelize: RuleProcessor = (
  rule,
  // v8 ignore next
  opts = {}
): Record<string, unknown> | undefined => {
  const { bigIntOnOverflow, parseNumbers, preserveValueOrder, context = {} } = opts;
  const {
    sequelizeOperators: Op,
    sequelizeCol: col,
    sequelizeFn: fn,
  } = context as {
    sequelizeOperators: OpTypes;
    sequelizeCol?: ColType;
    sequelizeFn?: FnType;
  };

  // Match modes are not supported in this format
  if (processMatchMode(rule) !== null) return undefined;

  // Regex w/ field value source or non-regex preset not supported; fall back to `contains`-style
  if (
    isRegexOperator(rule.operator) &&
    (rule.valueSource === 'field' || nonRegexPresets.has(opts.preset ?? ''))
  ) {
    return defaultRuleProcessorSequelize(regexFallbackRule(rule), opts);
  }

  const { field, operator, value, valueSource } = rule;
  const valueIsField = valueSource === 'field';

  const operatorLC = lc(operator);

  if (
    // Bail out if we don't have the Op symbols
    !Op ||
    // ...or valueSource is 'field' and we don't have the `col` function,
    (valueIsField &&
      (!col ||
        // ...or valueSource is 'field' and we don't have the `fn` function
        // and the operator is a string-matching one
        (!fn &&
          [
            'contains',
            'doesnotcontain',
            'beginswith',
            'doesnotbeginwith',
            'endswith',
            'doesnotendwith',
          ].includes(operatorLC))))
  ) {
    return undefined;
  }

  switch (operatorLC) {
    case '=':
    case '!=':
    case '<':
    case '<=':
    case '>':
    case '>=': {
      const sequelizeOperator = {
        '=': Op.eq,
        '!=': Op.ne,
        '<': Op.lt,
        '<=': Op.lte,
        '>': Op.gt,
        '>=': Op.gte,
      }[operatorLC];
      return {
        [field]:
          valueIsField && operatorLC === '='
            ? { [Op.col]: value }
            : {
                [sequelizeOperator]: valueIsField
                  ? col!(value)
                  : shouldRenderAsNumber(value, parseNumbers)
                    ? parseNumberForFormat(value, { parseNumbers: 'strict', bigIntOnOverflow })
                    : value,
              },
      };
    }

    case 'contains':
      return {
        [field]: {
          [valueIsField ? Op.like : Op.substring]: valueIsField
            ? fn!('CONCAT', '%', col!(value), '%')
            : `${value}`,
        },
      };

    case 'beginswith':
      return {
        [field]: {
          [valueIsField ? Op.like : Op.startsWith]: valueIsField
            ? fn!('CONCAT', col!(value), '%')
            : `${value}`,
        },
      };

    case 'endswith':
      return {
        [field]: {
          [valueIsField ? Op.like : Op.endsWith]: valueIsField
            ? fn!('CONCAT', '%', col!(value))
            : `${value}`,
        },
      };

    case 'doesnotcontain':
      return {
        [field]: {
          [Op.notLike]: valueIsField ? fn!('CONCAT', '%', col!(value), '%') : `%${value}%`,
        },
      };

    case 'doesnotbeginwith':
      return {
        [field]: { [Op.notLike]: valueIsField ? fn!('CONCAT', col!(value), '%') : `${value}%` },
      };

    case 'doesnotendwith':
      return {
        [field]: { [Op.notLike]: valueIsField ? fn!('CONCAT', '%', col!(value)) : `%${value}` },
      };

    case 'matches':
    case 'doesnotmatch': {
      const not = operatorLC === 'doesnotmatch';
      // `Op.iRegexp`/`Op.notIRegexp` are PostgreSQL-only (`m`/`s` → `(?p|n|w)`);
      // inline `(?ims)` elsewhere (MySQL/MariaDB/SQLite)
      if (opts.preset !== 'postgresql') {
        return {
          [field]: {
            [not ? Op.notRegexp : Op.regexp]: toInlineFlagsRegex(`${value}`, rule.regexFlags),
          },
        };
      }
      const i = !!sanitizeRegexFlags(rule.regexFlags, 'i');
      return {
        [field]: {
          [not ? (i ? Op.notIRegexp : Op.notRegexp) : i ? Op.iRegexp : Op.regexp]:
            getSQLRegexPatternValue('postgresql', `${value}`, rule.regexFlags),
        },
      };
    }

    case 'null':
      return { [field]: { [Op.is]: null } };

    case 'notnull':
      return { [field]: { [Op.not]: null } };

    case 'in':
    case 'notin': {
      const valueAsArray = toArray(value);
      return {
        [field]: {
          [operatorLC === 'in' ? Op.in : Op.notIn]: valueAsArray.map(val =>
            valueIsField
              ? col!(val)
              : shouldRenderAsNumber(val, parseNumbers)
                ? parseNumberForFormat(val, { parseNumbers: 'strict', bigIntOnOverflow })
                : val
          ),
        },
      };
    }

    case 'between':
    case 'notbetween': {
      const valueAsArray = toArray(value, { retainEmptyStrings: true });
      if (
        valueAsArray.length < 2 ||
        !isValidValue(valueAsArray[0]) ||
        !isValidValue(valueAsArray[1])
      ) {
        return undefined;
      }

      const [first, second] = valueAsArray;

      const firstNum = shouldRenderAsNumber(first, parseNumbers)
        ? parseNumberForFormat(first, { parseNumbers: 'strict', bigIntOnOverflow })
        : Number.NaN;
      const secondNum = shouldRenderAsNumber(second, parseNumbers)
        ? parseNumberForFormat(second, { parseNumbers: 'strict', bigIntOnOverflow })
        : Number.NaN;
      const firstValue = Number.isNaN(firstNum) ? first : firstNum;
      const secondValue = Number.isNaN(secondNum) ? second : secondNum;
      const valsOneAndTwoOnly = [firstValue, secondValue];
      if (
        !preserveValueOrder &&
        firstValue === firstNum &&
        secondValue === secondNum &&
        secondNum < firstNum
      ) {
        valsOneAndTwoOnly[0] = secondNum;
        valsOneAndTwoOnly[1] = firstNum;
      }

      return {
        [field]: {
          [operatorLC === 'between' ? Op.between : Op.notBetween]: valueIsField
            ? valsOneAndTwoOnly.map(v => col!(v))
            : valsOneAndTwoOnly.every(v => shouldRenderAsNumber(v, parseNumbers))
              ? valsOneAndTwoOnly.map(v =>
                  parseNumberForFormat(v, { parseNumbers: 'strict', bigIntOnOverflow })
                )
              : valsOneAndTwoOnly,
        },
      };
    }
  }
  return undefined;
};
