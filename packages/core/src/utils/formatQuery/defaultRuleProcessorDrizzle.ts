import type { Column, Operators, SQL, SQLWrapper } from 'drizzle-orm';
import type { RuleProcessor } from '../../types';
import { toArray } from '../arrayUtils';
import { lc } from '../misc';
import { defaultRuleGroupProcessorDrizzle } from './defaultRuleGroupProcessorDrizzle';
import { scopeSubquery } from './internalUtils';
import { buildSQLRegex, getSQLRegexPatternValue, isSQLRegexPreset } from './sqlRegex';
import {
  getSubqueryElementAlias,
  isRegexOperator,
  isValidValue,
  processMatchMode,
  regexFallbackRule,
  shouldRenderAsNumber,
  parseNumberForFormat,
} from './utils';

/**
 * Default rule processor used by {@link formatQuery} for the "drizzle" format.
 *
 * @group Export
 */
export const defaultRuleProcessorDrizzle: RuleProcessor = (rule, _options): SQL | undefined => {
  const opts = _options ?? /* v8 ignore start -- @preserve */ {}; /* v8 ignore stop -- @preserve */
  // v8 ignore next
  const { bigIntOnOverflow, parseNumbers, preserveValueOrder, context = {} } = opts;
  const { columns, drizzleOperators, useRawFields } = context as {
    columns: Record<string, Column>;
    drizzleOperators: Operators;
    useRawFields?: boolean;
  };

  if (!columns || !drizzleOperators) return undefined;

  const {
    between,
    eq,
    gt,
    gte,
    inArray,
    isNotNull,
    isNull,
    like,
    lt,
    lte,
    ne,
    notBetween,
    notInArray,
    notLike,
    sql,
  } = drizzleOperators;

  const { field, operator, value, valueSource } = rule;
  const column =
    useRawFields && /^[a-z_][a-z0-9_.]*$/i.test(field)
      ? (sql.raw(field) as Exclude<SQLWrapper, SQL.Aliased | Column>)
      : columns[field];
  const operatorLC = lc(operator);

  const valueIsField = valueSource === 'field';
  const asFieldOrValue = (v: string | number) => (valueIsField ? columns[v] : v);

  // Parse value as number when applicable
  const maybeParseNumber = (v: unknown) => {
    if (valueIsField || !parseNumbers) return asFieldOrValue(v as string);
    return shouldRenderAsNumber(v, true)
      ? parseNumberForFormat(v, { parseNumbers: true, bigIntOnOverflow })
      : v;
  };

  if (!column) return undefined;

  const matchEval = processMatchMode(rule);

  if (matchEval === false) {
    return undefined;
  } else if (matchEval) {
    // We only support PostgreSQL nested arrays
    if (opts.preset !== 'postgresql') return undefined;

    const { mode, threshold } = matchEval;

    const arrayElementAlias = getSubqueryElementAlias(opts.subqueryDepth);

    const nestedArrayFilter = defaultRuleGroupProcessorDrizzle(
      ...scopeSubquery(
        rule,
        { ...opts, context: { ...opts.context, useRawFields: true } },
        { ruleProcessor: defaultRuleProcessorDrizzle },
        r => ({ ...r, field: arrayElementAlias })
      )
    );

    const filter = nestedArrayFilter({}, drizzleOperators);
    // Every subquery rule was omitted (or there are none)
    if (!filter) return undefined;

    switch (mode) {
      case 'all':
        return sql`(select count(*) from unnest(${column}) as ${sql.raw(arrayElementAlias)} where ${filter}) = array_length(${column}, 1)`;

      case 'none':
        return sql`not exists (select 1 from unnest(${column}) as ${sql.raw(arrayElementAlias)} where ${filter})`;

      case 'some':
        return sql`exists (select 1 from unnest(${column}) as ${sql.raw(arrayElementAlias)} where ${filter})`;

      case 'atleast':
      case 'atmost':
      case 'exactly': {
        const op = mode === 'atleast' ? '>=' : mode === 'atmost' ? '<=' : '=';

        return threshold > 0 && threshold < 1
          ? sql`(select count(*)::float / array_length(${column}, 1) from unnest(${column}) as ${sql.raw(arrayElementAlias)} where ${filter}) ${sql.raw(`${op} ${threshold}`)}`
          : sql`(select count(*) from unnest(${column}) as ${sql.raw(arrayElementAlias)} where ${filter}) ${sql.raw(`${op} ${threshold}`)}`;
      }
    }
  }

  if (isRegexOperator(operator)) {
    if (!isSQLRegexPreset(opts.preset)) {
      return defaultRuleProcessorDrizzle(regexFallbackRule(rule), opts);
    }
    const pattern = valueIsField
      ? columns[value]
      : getSQLRegexPatternValue(opts.preset, value, rule.regexFlags);
    // Build w/ placeholders, then swap in column/pattern as drizzle chunks
    const expr = buildSQLRegex({
      preset: opts.preset,
      field: '\0F',
      pattern: '\0P',
      flags: rule.regexFlags,
      operator,
      flagsInlined: !valueIsField,
    });
    return sql.join(
      expr
        .split(/(\0[FP])/)
        .filter(Boolean)
        .map(p => (p === '\0F' ? sql`${column}` : p === '\0P' ? sql`${pattern}` : sql.raw(p)))
    );
  }

  switch (operatorLC) {
    case '=':
      return eq(column, maybeParseNumber(value));
    case '!=':
      return ne(column, maybeParseNumber(value));
    case '>':
      return gt(column, maybeParseNumber(value));
    case '<':
      return lt(column, maybeParseNumber(value));
    case '>=':
      return gte(column, maybeParseNumber(value));
    case '<=':
      return lte(column, maybeParseNumber(value));
    case 'beginswith':
    case 'doesnotbeginwith':
      return (operatorLC === 'doesnotbeginwith' ? notLike : like)(
        column as Column | SQL,
        valueIsField ? sql`${asFieldOrValue(value)} || '%'` : `${value}%`
      );
    case 'contains':
    case 'doesnotcontain':
      return (operatorLC === 'doesnotcontain' ? notLike : like)(
        column as Column | SQL,
        valueIsField ? sql`'%' || ${asFieldOrValue(value)} || '%'` : `%${value}%`
      );
    case 'endswith':
    case 'doesnotendwith':
      return (operatorLC === 'doesnotendwith' ? notLike : like)(
        column as Column | SQL,
        valueIsField ? sql`'%' || ${asFieldOrValue(value)}` : `%${value}`
      );
    case 'null':
      return isNull(column);
    case 'notnull':
      return isNotNull(column);
    case 'in':
    case 'notin': {
      const valueAsArray = toArray(value).map(v => maybeParseNumber(v));
      return operatorLC === 'notin'
        ? notInArray(column, valueAsArray)
        : inArray(column, valueAsArray);
    }
    case 'between':
    case 'notbetween': {
      const valueAsArray = toArray(value);
      if (
        valueAsArray.length >= 2 &&
        isValidValue(valueAsArray[0]) &&
        isValidValue(valueAsArray[1])
      ) {
        type ColumnType = (typeof columns)[keyof typeof columns];
        type ValueAsArray = (string | number | ColumnType)[];
        let [first, second]: ValueAsArray = valueAsArray;
        // For backwards compatibility, default to parsing numbers for between operators
        // unless parseNumbers is explicitly set to false
        const shouldParseNumbers = !(parseNumbers === false);
        if (
          !valueIsField &&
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
          if (!preserveValueOrder && secondNum < firstNum) {
            const tempNum = secondNum;
            second = firstNum;
            first = tempNum;
          } else {
            first = firstNum;
            second = secondNum;
          }
        } else {
          // v8 ignore else
          if (valueIsField) {
            first = asFieldOrValue(first);
            second = asFieldOrValue(second);
          }
        }
        return operatorLC === 'notbetween'
          ? notBetween(column, first, second)
          : between(column, first, second);
      }
      return undefined;
    }
    default:
      return undefined;
  }
};
