import type { FullField, ValueProcessorByRule } from '../../types';
import { toArray } from '../arrayUtils';
import { lc } from '../misc';
import { getOption } from '../optGroupUtils';
import { defaultValueProcessorByRule } from './defaultValueProcessorByRule';
import { parseExactNumber, renderNumber } from './internalUtils';
import { getQuotedFieldName, isValidValue, shouldRenderAsNumber } from './utils';

const escapeStringValueQuotes = (v: unknown, quoteChar: string, escapeQuotes?: boolean) =>
  escapeQuotes
    ? `${v}`.replaceAll(`${quoteChar}`, `${quoteChar}${quoteChar}`)
    : /* v8 ignore next -- @preserve */ v;

/**
 * Default value processor used by {@link formatQuery} for "natural_language" format.
 *
 * @group Export
 */
export const defaultValueProcessorNL: ValueProcessorByRule = (
  rule,
  // v8 ignore next - defaultRuleProcessorNL always provides options
  opts = {}
) => {
  const {
    escapeQuotes,
    fields,
    parseNumbers,
    quoteFieldNamesWith,
    quoteValuesWith,
    fieldIdentifierSeparator,
    translations,
  } = opts;
  const valueIsField = rule.valueSource === 'field';
  const operatorLowerCase = lc(rule.operator);
  const quoteChar =
    quoteValuesWith || /* v8 ignore start -- @preserve */ "'"; /* v8 ignore stop -- @preserve */

  const quoteValue = (v: unknown) => `${quoteChar}${v}${quoteChar}`;
  const escapeValue = (v: unknown) => escapeStringValueQuotes(v, quoteChar, escapeQuotes);
  const wrapAndEscape = (v: unknown) => quoteValue(escapeValue(v));
  const wrapFieldName = (v: string) =>
    getQuotedFieldName(v, { quoteFieldNamesWith, fieldIdentifierSeparator }, false);

  const t = translations ?? /* v8 ignore start -- @preserve */ {}; /* v8 ignore stop -- @preserve */
  const orTL = t.or ?? 'or';
  const trueTL = t.true ?? 'true';
  const falseTL = t.false ?? 'false';
  const listSep = t.listSeparator ?? ', ';
  const useOxfordComma = !t.listSeparator;

  switch (operatorLowerCase) {
    case 'null':
    case 'notnull': {
      return '';
    }

    case 'between':
    case 'notbetween': {
      if (!valueIsField) {
        return defaultValueProcessorByRule(rule, opts);
      }

      const valueAsArray = toArray(rule.value, { retainEmptyStrings: true })
        .slice(0, 2)
        .map(v =>
          wrapFieldName(
            getOption(
              (fields as FullField[]) ??
                /* v8 ignore start -- @preserve */ [] /* v8 ignore stop -- @preserve */,
              v
            )?.label ?? v
          )
        );
      if (
        valueAsArray.length < 2 ||
        !isValidValue(valueAsArray[0]) ||
        !isValidValue(valueAsArray[1])
      ) {
        return '';
      }
      return defaultValueProcessorByRule({ ...rule, value: valueAsArray }, opts);
    }

    case 'in':
    case 'notin': {
      const valueAsArray = toArray(rule.value);
      if (valueAsArray.length === 0) return '';
      const valStringArray = valueAsArray.map(v =>
        valueIsField
          ? wrapFieldName(
              getOption(
                (fields as FullField[]) ??
                  /* v8 ignore start -- @preserve */ [] /* v8 ignore stop -- @preserve */,
                v
              )?.label ?? v
            )
          : shouldRenderAsNumber(v, parseNumbers)
            ? renderNumber(v)
            : `${wrapAndEscape(v)}`
      );
      if (valStringArray.length === 1) {
        return valStringArray[0];
      }
      const oxfordComma = useOxfordComma && valStringArray.length > 2 ? ',' : '';
      const list = `${valStringArray.slice(0, -1).join(listSep)}${oxfordComma} ${orTL} ${valStringArray.at(-1)}`;
      return `(${list})`;
    }
  }

  // Parsing mustn't change what string operators match
  const keepAsString = (v: unknown) => {
    if (typeof v !== 'string') return false;
    switch (operatorLowerCase) {
      case 'contains':
      case 'doesnotcontain': {
        return String(parseExactNumber(v)) !== v;
      }
      case 'beginswith':
      case 'doesnotbeginwith':
      case 'endswith':
      case 'doesnotendwith': {
        return true;
      }
    }
    return false;
  };

  if (typeof rule.value === 'boolean') {
    return rule.value ? trueTL : falseTL;
  }

  return valueIsField
    ? wrapFieldName(
        getOption(
          (fields as FullField[]) ??
            /* v8 ignore start -- @preserve */ [] /* v8 ignore stop -- @preserve */,
          rule.value
        )?.label ?? rule.value
      )
    : shouldRenderAsNumber(rule.value, parseNumbers) && !keepAsString(rule.value)
      ? renderNumber(rule.value)
      : `${wrapAndEscape(rule.value)}`;
};
