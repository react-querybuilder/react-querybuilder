import type { ValueProcessorByRule } from '../../types';
import { toArray } from '../arrayUtils';
import { lc } from '../misc';
import { parseNumber } from '../parseNumber';
import { toNonFinite } from './internalUtils';
import { toPlainNumber } from './toPlainNumber';
import {
  getQuotedFieldName,
  isValidValue,
  shouldRenderAsNumber,
  withParamPrefix,
  wrapLikeFragment,
} from './utils';

// MySQL/MariaDB (default `sql_mode`) treat `\` as an escape char in string literals; double it
// so a trailing backslash can't escape the closing quote
const escapeStringValueQuotes = (
  v: unknown,
  quoteChar: string,
  escapeQuotes?: boolean,
  preset?: string
) =>
  escapeQuotes
    ? (preset === 'mysql' ? `${v}`.replaceAll('\\', '\\\\') : `${v}`).replaceAll(
        `${quoteChar}`,
        `${quoteChar}${quoteChar}`
      )
    : v;

/**
 * Default value processor used by {@link formatQuery} for "sql" format.
 *
 * @group Export
 */
export const defaultValueProcessorByRule: ValueProcessorByRule = (
  { operator, value, valueSource },
  // v8 ignore next - defaultRuleProcessorSQL always provides options
  opts = {}
) => {
  const {
    escapeQuotes,
    escapeLikeWildcards,
    parseNumbers,
    preserveValueOrder,
    quoteFieldNamesWith,
    quoteValuesWith,
    concatOperator = '||',
    fieldIdentifierSeparator,
    paramPrefix,
    preset,
    wrapValueWith = ['', ''] as [string, string],
    translations,
  } = opts;
  // Parameter value sources render as a (prefix-aware) bind-variable reference.
  if (valueSource === 'parameter') {
    const operatorLowerCase = lc(operator);
    if (operatorLowerCase === 'between' || operatorLowerCase === 'notbetween') {
      const valueAsArray = toArray(value, { retainEmptyStrings: true });
      if (
        valueAsArray.length < 2 ||
        !isValidValue(valueAsArray[0]) ||
        !isValidValue(valueAsArray[1])
      ) {
        return '';
      }
      const [first, second] = valueAsArray;
      // Note: `translations` should not be used for SQL.
      // This is only here to support the "natural_language" format.
      return [withParamPrefix(first, paramPrefix), withParamPrefix(second, paramPrefix)].join(
        ` ${translations?.betweenAnd ?? translations?.and ?? 'and'} `
      );
    }
    if (operatorLowerCase === 'in' || operatorLowerCase === 'notin') {
      const valueAsArray = toArray(value);
      if (valueAsArray.length === 0) {
        return '';
      }
      return `(${valueAsArray.map(v => withParamPrefix(v, paramPrefix)).join(', ')})`;
    }
    const paramRef = withParamPrefix(value, paramPrefix);
    // String-match operators concatenate `%` wildcards onto the bind-variable reference.
    switch (operatorLowerCase) {
      case 'contains':
      case 'doesnotcontain':
      case 'beginswith':
      case 'doesnotbeginwith':
      case 'endswith':
      case 'doesnotendwith':
        return wrapLikeFragment(paramRef, operatorLowerCase, {
          concatOperator,
          quoteValuesWith,
          wrapValueWith,
        });
    }
    return paramRef;
  }

  // No SQL literal for `NaN`/`±Infinity` (incl. overflowing strings); quote them
  const isBareNumber = (v: unknown) =>
    toNonFinite(v, parseNumbers) === undefined && shouldRenderAsNumber(v, parseNumbers);

  const valueIsField = valueSource === 'field';
  // `NaN` is a renderable bound (quoted), unlike empty strings
  const isValidBound = (v: unknown) => isValidValue(v) || (!valueIsField && typeof v === 'number');
  const operatorLowerCase = lc(operator);
  const quoteChar = quoteValuesWith || "'";

  const quoteValue = (v: unknown) =>
    `${wrapValueWith[0]}${quoteChar}${v}${quoteChar}${wrapValueWith[1]}`;
  const escapeValue = (v: unknown) => escapeStringValueQuotes(v, quoteChar, escapeQuotes, preset);
  // MySQL `LIKE` treats `\` as escape char; double for LIKE (also applies to bound params), then
  // again for string literal if `escapeQuotes`. `escapeLikeWildcards` also escapes `%`/`_` (+ `[` for MSSQL).
  const escapeLikeValue = (v: unknown) =>
    escapeValue(
      escapeLikeWildcards || preset === 'mysql'
        ? `${v}`.replaceAll(
            escapeLikeWildcards ? (preset === 'mssql' ? /[\\%_[]/g : /[\\%_]/g) : /\\/g,
            '\\$&'
          )
        : v
    );
  const wrapAndEscape = (v: unknown) => quoteValue(escapeValue(toNonFinite(v, parseNumbers) ?? v));
  const wrapFieldName = (v: unknown) =>
    getQuotedFieldName(v as string, {
      quoteFieldNamesWith,
      fieldIdentifierSeparator,
    });
  const likeOpts = { concatOperator, quoteValuesWith, wrapValueWith };

  switch (operatorLowerCase) {
    case 'null':
    case 'notnull': {
      return '';
    }

    case 'in':
    case 'notin': {
      const valueAsArray = toArray(value);
      if (valueAsArray.length > 0) {
        return `(${valueAsArray
          .map(v =>
            valueIsField
              ? wrapFieldName(v)
              : isBareNumber(v)
                ? `${toPlainNumber(v, parseNumbers)}`
                : `${wrapAndEscape(v)}`
          )
          .join(', ')})`;
      }
      return '';
    }

    case 'between':
    case 'notbetween': {
      const valueAsArray = toArray(value, { retainEmptyStrings: true });
      if (
        valueAsArray.length < 2 ||
        !isValidBound(valueAsArray[0]) ||
        !isValidBound(valueAsArray[1])
      ) {
        return '';
      }

      const [first, second] = valueAsArray;

      // Non-finite bounds are ordered as numbers, but quoted when rendered
      const firstNum = shouldRenderAsNumber(first, parseNumbers)
        ? parseNumber(first, { parseNumbers: 'strict' })
        : Number.NaN;
      const secondNum = shouldRenderAsNumber(second, parseNumbers)
        ? parseNumber(second, { parseNumbers: 'strict' })
        : Number.NaN;
      const firstValue = Number.isNaN(firstNum) ? (valueIsField ? `${first}` : first) : firstNum;
      const secondValue = Number.isNaN(secondNum)
        ? valueIsField
          ? `${second}`
          : second
        : secondNum;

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

      return (
        valueIsField
          ? valsOneAndTwoOnly.map(v => wrapFieldName(v))
          : valsOneAndTwoOnly.every(v => isBareNumber(v))
            ? valsOneAndTwoOnly.map(v => parseNumber(v, { parseNumbers: 'strict' }))
            : valsOneAndTwoOnly.map(v => wrapAndEscape(v))
      )
        // Note: `translations` should not be used for SQL.
        // This is only here to support the "natural_language" format.
        .join(` ${translations?.betweenAnd ?? translations?.and ?? 'and'} `);
    }

    case 'contains':
    case 'doesnotcontain':
      return valueIsField
        ? wrapLikeFragment(wrapFieldName(value), operatorLowerCase, likeOpts)
        : quoteValue(`%${escapeLikeValue(value)}%`);

    case 'beginswith':
    case 'doesnotbeginwith':
      return valueIsField
        ? wrapLikeFragment(wrapFieldName(value), operatorLowerCase, likeOpts)
        : quoteValue(`${escapeLikeValue(value)}%`);

    case 'endswith':
    case 'doesnotendwith':
      return valueIsField
        ? wrapLikeFragment(wrapFieldName(value), operatorLowerCase, likeOpts)
        : quoteValue(`%${escapeLikeValue(value)}`);
  }

  if (typeof value === 'boolean') {
    // T-SQL has no boolean literals; `bit` columns compare to 1/0
    return preset === 'mssql' ? (value ? '1' : '0') : value ? 'TRUE' : 'FALSE';
  }

  return valueIsField
    ? wrapFieldName(value)
    : isBareNumber(value)
      ? `${toPlainNumber(value, parseNumbers)}`
      : `${wrapAndEscape(value)}`;
};
