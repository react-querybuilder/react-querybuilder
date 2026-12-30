import type { FormatQueryFinalOptions, RuleGroupType, RuleProcessor } from '../../types';
import { toArray, trimIfString } from '../arrayUtils';
import { lc, nullOrUndefinedOrEmpty } from '../misc';
import { parseNumber } from '../parseNumber';
import { escapeRegexLiteral } from '../regexLiteral';
import { transformQuery } from '../transformQuery';
import { defaultRuleGroupProcessorSpEL } from './defaultRuleGroupProcessorSpEL';
import { getNonFiniteLiteral } from './internalUtils';
import { toPlainNumber } from './toPlainNumber';
import { processMatchMode, shouldRenderAsNumber, toInlineFlagsRegex } from './utils';

const shouldNegate = (op: string) => op.startsWith('not') || op.startsWith('doesnot');

const wrapInNegation = (clause: string, negate: boolean) => (negate ? `!(${clause})` : clause);

const escapeSingleQuotes = (v: unknown, escapeQuotes?: boolean) =>
  escapeQuotes ? `${v}`.replaceAll(`'`, `''`) : `${v}`;

const nonFiniteSpEL = ['(0.0/0.0)', '(1.0/0.0)', '(-1.0/0.0)'] as const;

const maxInt = BigInt('2147483647');
const maxLong = BigInt('9223372036854775807');

// Unsuffixed integer literals are `int`s in SpEL; larger values need `L`
const toSpELNumber = (v: unknown) => {
  const s = `${trimIfString(v)}`;
  if (!/^[+-]?\d+$/.test(s)) return s;
  const n = BigInt(s);
  const abs = n < 0 ? -n : n;
  if (abs <= maxInt) return s;
  if (abs <= maxLong) return `${s}L`;
  return typeof v === 'number' ? `${s}.0` : `new java.math.BigInteger('${s}')`;
};

/**
 * Default rule processor used by {@link formatQuery} for "spel" format.
 *
 * @group Export
 */
export const defaultRuleProcessorSpEL: RuleProcessor = (
  rule,
  // v8 ignore next
  opts = {}
) => {
  const { field, operator, value, valueSource } = rule;
  const { escapeQuotes, parseNumbers, preserveValueOrder } = opts;
  // Paradigm A: parameters render as bare variable references (like field sources),
  // since SpEL has no external bind-parameter concept.
  const valueIsField = valueSource === 'field' || valueSource === 'parameter';
  const operatorTL = lc(operator === '=' ? '==' : operator);
  const shouldRenderBare = (v: unknown) =>
    typeof v === 'number' ||
    typeof v === 'boolean' ||
    typeof v === 'bigint' ||
    shouldRenderAsNumber(v, parseNumbers);
  const renderBare = (v: unknown) =>
    getNonFiniteLiteral(v, nonFiniteSpEL, parseNumbers) ??
    toSpELNumber(shouldRenderAsNumber(v, parseNumbers) ? toPlainNumber(v, parseNumbers) : v);

  const matchEval = processMatchMode(rule);

  if (matchEval === false) {
    return '';
  } else if (matchEval) {
    const { mode, threshold } = matchEval;

    const nestedArrayFilter = defaultRuleGroupProcessorSpEL(
      transformQuery(rule.value as RuleGroupType, {
        ruleProcessor: r => ({ ...r, field: r.field || '#this' }),
      }),
      opts as FormatQueryFinalOptions
    );

    const totalCount = `${field}.size()`;
    const filteredCount = `${field}.?[${nestedArrayFilter}].size()`;

    switch (mode) {
      case 'all':
        return `${filteredCount} == ${totalCount}`;

      case 'none':
        return `${filteredCount} == 0`;

      case 'some':
        return `${filteredCount} >= 1`;

      case 'atleast':
      case 'atmost':
      case 'exactly': {
        const op = mode === 'atleast' ? '>=' : mode === 'atmost' ? '<=' : '==';

        if (threshold > 0 && threshold < 1) {
          return `${filteredCount} ${op} (${totalCount} * ${threshold})`;
        }
        return `${filteredCount} ${op} ${threshold}`;
      }
    }
  }

  switch (operatorTL) {
    case '<':
    case '<=':
    case '==':
    case '!=':
    case '>':
    case '>=':
      return `${field} ${operatorTL} ${
        valueIsField
          ? trimIfString(value)
          : shouldRenderBare(value)
            ? renderBare(value)
            : `'${escapeSingleQuotes(value, escapeQuotes)}'`
      }`;

    case 'contains':
    case 'doesnotcontain': {
      const valueTL = valueIsField
        ? `'.*'.concat(${trimIfString(value)}).concat('.*')`
        : `'.*${escapeSingleQuotes(escapeRegexLiteral(`${value}`), escapeQuotes)}.*'`;

      return wrapInNegation(`${field} matches ${valueTL}`, shouldNegate(operatorTL));
    }

    case 'beginswith':
    case 'doesnotbeginwith': {
      const valueTL = valueIsField
        ? `'^'.concat(${trimIfString(value)}).concat('.*')`
        : // Leading `^` = legacy raw-regex value, emitted unescaped
          typeof value === 'string' && value.startsWith('^')
          ? `'${escapeSingleQuotes(value, escapeQuotes)}.*'`
          : `'^${escapeSingleQuotes(escapeRegexLiteral(`${value}`), escapeQuotes)}.*'`;

      return wrapInNegation(`${field} matches ${valueTL}`, shouldNegate(operatorTL));
    }

    case 'endswith':
    case 'doesnotendwith': {
      const valueTL = valueIsField
        ? `'.*'.concat(${trimIfString(value)}).concat('$')`
        : // Trailing `$` = legacy raw-regex value, emitted unescaped
          typeof value === 'string' && value.endsWith('$')
          ? `'.*${escapeSingleQuotes(value, escapeQuotes)}'`
          : `'.*${escapeSingleQuotes(escapeRegexLiteral(`${value}`), escapeQuotes)}$'`;

      return wrapInNegation(`${field} matches ${valueTL}`, shouldNegate(operatorTL));
    }

    case 'matches':
    case 'doesnotmatch': {
      // Field/param pattern: wrap at runtime for same 'find' + flags semantics as literals
      const [pre, post] = toInlineFlagsRegex('\0', rule.regexFlags, {
        full: true,
      }).split('\0');
      const valueTL = valueIsField
        ? `'${pre}'.concat(${trimIfString(value)}).concat('${post}')`
        : `'${escapeSingleQuotes(
            toInlineFlagsRegex(`${value}`, rule.regexFlags, { full: true }),
            escapeQuotes
          )}'`;

      return wrapInNegation(`${field} matches ${valueTL}`, shouldNegate(operatorTL));
    }

    case 'null':
      return `${field} == null`;

    case 'notnull':
      return `${field} != null`;

    case 'in':
    case 'notin': {
      const negate = shouldNegate(operatorTL) ? '!' : '';
      const valueAsArray = toArray(value);
      return valueAsArray.length > 0
        ? `${negate}(${valueAsArray
            .map(
              val =>
                `${field} == ${
                  valueIsField
                    ? `${trimIfString(val)}`
                    : shouldRenderBare(val)
                      ? renderBare(val)
                      : `'${escapeSingleQuotes(val, escapeQuotes)}'`
                }`
            )
            .join(' or ')})`
        : '';
    }

    case 'between':
    case 'notbetween': {
      const valueAsArray = toArray(value);
      if (
        valueAsArray.length >= 2 &&
        !nullOrUndefinedOrEmpty(valueAsArray[0]) &&
        !nullOrUndefinedOrEmpty(valueAsArray[1])
      ) {
        const [first, second] = valueAsArray;
        // For backwards compatibility in SpEL format, between operators should parse numbers
        // unless parseNumbers is explicitly set to false
        const shouldParseNumbers = !(parseNumbers === false);
        const firstNum = shouldRenderAsNumber(first, shouldParseNumbers)
          ? parseNumber(first, { parseNumbers: shouldParseNumbers })
          : Number.NaN;
        const secondNum = shouldRenderAsNumber(second, shouldParseNumbers)
          ? parseNumber(second, { parseNumbers: shouldParseNumbers })
          : Number.NaN;
        let firstValue = Number.isNaN(firstNum)
          ? valueIsField
            ? `${first}`
            : `'${escapeSingleQuotes(first, escapeQuotes)}'`
          : firstNum;
        let secondValue = Number.isNaN(secondNum)
          ? valueIsField
            ? `${second}`
            : `'${escapeSingleQuotes(second, escapeQuotes)}'`
          : secondNum;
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
        const render = (raw: unknown, val: unknown) =>
          valueIsField
            ? val
            : (getNonFiniteLiteral(raw, nonFiniteSpEL, shouldParseNumbers) ?? toSpELNumber(val));
        // Raw values swap along w/ parsed ones
        const [lo, hi] = firstValue === secondNum ? [second, first] : [first, second];
        return operatorTL === 'between'
          ? `(${field} >= ${render(lo, firstValue)} and ${field} <= ${render(hi, secondValue)})`
          : `(${field} < ${render(lo, firstValue)} or ${field} > ${render(hi, secondValue)})`;
      } else {
        return '';
      }
    }
  }

  return '';
};
