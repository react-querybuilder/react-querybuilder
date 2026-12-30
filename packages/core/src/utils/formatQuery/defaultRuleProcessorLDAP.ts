import type { RuleProcessor } from '../../types';
import { toArray, trimIfString } from '../arrayUtils';
import { lc, nullOrUndefinedOrEmpty } from '../misc';
import { parseNumber } from '../parseNumber';
import { toPlainNumber } from './toPlainNumber';
import { processMatchMode, regexFallbackRule, shouldRenderAsNumber } from './utils';

const negateIf = (clause: string, negate: boolean) => (negate ? `(!${clause})` : `${clause}`);

// RFC 4515 requires `*`, `(`, `)`, `\` and NUL to be escaped as `\XX` (two hex digits).
const ldapEscape = (s: unknown) =>
  `${trimIfString(s)}`.replaceAll(
    /[\0()&|=<>~*\\/]/g,
    (m: string) => `\\${m.codePointAt(0)!.toString(16).padStart(2, '0')}`
  );

/**
 * Default rule processor used by {@link formatQuery} for "ldap" format.
 *
 * @group Export
 */
export const defaultRuleProcessorLDAP: RuleProcessor = (
  rule,
  // v8 ignore next
  options = {}
) => {
  const { field, operator, value, valueSource } = regexFallbackRule(rule);
  const { preserveValueOrder, parseNumbers } = options;
  const operatorLC = lc(operator);
  const fmt = (v: unknown) =>
    shouldRenderAsNumber(v, parseNumbers) ? toPlainNumber(v, parseNumbers) : v;

  // Bail out if...
  if (
    // This is a field comparison (which LDAP does not support), or
    valueSource === 'field' ||
    // `value` is null/undefined/empty and the operator is not unary, or
    (nullOrUndefinedOrEmpty(value) && operatorLC !== 'null' && operatorLC !== 'notnull') ||
    // a valid `match` property is found (match modes are not supported in this format)
    processMatchMode(rule)
  ) {
    return '';
  }

  switch (operatorLC) {
    case '=':
    case '!=':
      return negateIf(`(${field}=${ldapEscape(fmt(value))})`, operatorLC === '!=');

    // LDAP only has `>=` and `<=`, so strict comparisons also exclude equality
    case '>':
    case '<': {
      const v = ldapEscape(fmt(value));
      return `(&(${field}${operatorLC}=${v})(!(${field}=${v})))`;
    }

    case '>=':
      return `(${field}>=${ldapEscape(fmt(value))})`;

    case '<=':
      return `(${field}<=${ldapEscape(fmt(value))})`;

    case 'contains':
    case 'doesnotcontain':
      return negateIf(`(${field}=*${ldapEscape(value)}*)`, operatorLC === 'doesnotcontain');

    case 'beginswith':
    case 'doesnotbeginwith':
      return negateIf(`(${field}=${ldapEscape(value)}*)`, operatorLC === 'doesnotbeginwith');

    case 'endswith':
    case 'doesnotendwith':
      return negateIf(`(${field}=*${ldapEscape(value)})`, operatorLC === 'doesnotendwith');

    case 'null':
    case 'notnull':
      return negateIf(`(${field}=*)`, operatorLC === 'notnull');

    case 'in':
    case 'notin': {
      const valueAsArray = toArray(value);
      return negateIf(
        `(|${valueAsArray.map(val => `(${field}=${ldapEscape(fmt(val))})`).join('')})`,
        operatorLC === 'notin'
      );
    }

    case 'between':
    case 'notbetween': {
      const valueAsArray = toArray(value);
      if (
        valueAsArray.length < 2 ||
        nullOrUndefinedOrEmpty(valueAsArray[0]) ||
        nullOrUndefinedOrEmpty(valueAsArray[1])
      ) {
        return '';
      }

      const [first, second] = valueAsArray;
      const firstNum = shouldRenderAsNumber(first, true)
        ? parseNumber(first, { parseNumbers: true })
        : Number.NaN;
      const secondNum = shouldRenderAsNumber(second, true)
        ? parseNumber(second, { parseNumbers: true })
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

      return negateIf(
        `(&(${field}>=${ldapEscape(firstValue)})(${field}<=${ldapEscape(secondValue)}))`,
        operatorLC === 'notbetween'
      );
    }
  }

  // v8 ignore next
  return '';
};
