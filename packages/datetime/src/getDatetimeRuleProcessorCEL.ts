import type { RuleProcessor } from '@react-querybuilder/core';
import { defaultRuleProcessorCEL, lc, toArray } from '@react-querybuilder/core';
import type { RQBDateTimeLibraryAPI } from './types';
import {
  isNonDateValueSource,
  materializeRelativeValues,
  processIsDateField,
  resolveDatetimeOperator,
} from './utils';

const shouldNegate = (op: string) => /^(does)?not/i.test(op);

/**
 * Generates a rule processor with date/time features for use by
 * {@link @react-querybuilder/core!formatQuery formatQuery} with the "cel" format.
 */
export const getDatetimeRuleProcessorCEL =
  (apiFns: RQBDateTimeLibraryAPI): RuleProcessor =>
  (rule, options) => {
    const opts = options ?? /* v8 ignore start -- @preserve */ {}; /* v8 ignore stop -- @preserve */
    const { context = {} } = opts;

    if (
      isNonDateValueSource(rule.valueSource) ||
      !processIsDateField(context.isDateField, rule, opts)
    ) {
      return defaultRuleProcessorCEL(rule, opts);
    }

    const ts = (d: string | Date) => `timestamp("${apiFns.toISOString(d)}")`;

    // Resolve any relative value(s) to concrete literals (CEL has no symbolic relative form).
    const value = materializeRelativeValues(apiFns, rule.value, opts);

    const operatorTL = lc(resolveDatetimeOperator(rule, opts).replace(/^=$/, '=='));

    switch (operatorTL) {
      case '<':
      case '<=':
      case '==':
      case '!=':
      case '>':
      case '>=':
        return `${rule.field} ${operatorTL} ${ts(value as string | Date)}`;
    }

    const valueAsArray: string[] = toArray(value, { retainEmptyStrings: false });
    const valueAsDateArray = valueAsArray
      .map(v => apiFns.toDate(v))
      .filter(dateVal => apiFns.isValid(dateVal));

    switch (operatorTL) {
      case 'in':
      case 'notin': {
        if (valueAsDateArray.length === 0) return '';
        const [prefix, suffix] = shouldNegate(operatorTL) ? ['!(', ')'] : ['', ''];
        return `${prefix}${rule.field} in [${valueAsDateArray
          .map(val => ts(val))
          .join(', ')}]${suffix}`;
      }

      case 'between':
      case 'notbetween': {
        if (valueAsDateArray.length < 2) return '';
        const [first, second] = valueAsDateArray;
        const [firstDate, secondDate] =
          opts.preserveValueOrder || apiFns.isBefore(first, second)
            ? [first, second]
            : [second, first];
        return operatorTL === 'between'
          ? `(${rule.field} >= ${ts(firstDate)} && ${rule.field} <= ${ts(secondDate)})`
          : `(${rule.field} < ${ts(firstDate)} || ${rule.field} > ${ts(secondDate)})`;
      }
    }

    return defaultRuleProcessorCEL(rule, opts);
  };
