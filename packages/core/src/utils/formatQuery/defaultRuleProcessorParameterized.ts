import type { FormatQueryFinalOptions, FullField, RuleGroupType, RuleProcessor } from '../../types';
import { toArray } from '../arrayUtils';
import { lc } from '../misc';
import { parseNumber } from '../parseNumber';
import { transformQuery } from '../transformQuery';
import { defaultRuleGroupProcessorParameterized } from './defaultRuleGroupProcessorParameterized';
import { defaultOperatorProcessorSQL } from './defaultRuleProcessorSQL';
import { defaultValueProcessorByRule } from './defaultValueProcessorByRule';
import { getLikeEscapeClause } from './internalUtils';
import { buildSQLRegex, getSQLRegexPatternValue, isSQLRegexPreset } from './sqlRegex';
import {
  getLikeWildcards,
  getQuotedFieldName,
  getSubqueryElementAlias,
  isRegexOperator,
  processMatchMode,
  regexFallbackRule,
  shouldRenderAsNumber,
  stripParamPrefix,
  withParamPrefix,
  wrapLikeFragment,
} from './utils';

/**
 * Default rule processor used by {@link formatQuery} for "parameterized" and
 * "parameterized_named" formats.
 *
 * @group Export
 */
export const defaultRuleProcessorParameterized: RuleProcessor = (rule, opts, meta) => {
  // v8 ignore next
  const {
    fieldData,
    format,
    getNextNamedParam,
    parseNumbers,
    paramPrefix,
    paramsKeepPrefix,
    numberedParams,
    quoteFieldNamesWith = ['', ''] as [string, string],
    fieldIdentifierSeparator,
    concatOperator,
    operatorProcessor = defaultOperatorProcessorSQL,
    valueProcessor = defaultValueProcessorByRule,
  } = opts ?? {};

  const { processedParams = [] } = meta ?? {};

  const parameterized = format === 'parameterized';
  // oxlint-disable-next-line typescript/no-explicit-any
  const params: any[] = [];
  // oxlint-disable-next-line typescript/no-explicit-any
  const paramsNamed: Record<string, any> = {};

  const finalize = (sql: string) =>
    parameterized ? { sql, params } : { sql, params: paramsNamed };

  const wrapFieldName = (v: string) =>
    getQuotedFieldName(v, { quoteFieldNamesWith, fieldIdentifierSeparator });

  const ruleField = wrapFieldName(rule.field);

  const matchEval = processMatchMode(rule);

  /* v8 ignore start -- @preserve */
  if (matchEval === false) {
    return undefined;
  } else if (matchEval) {
    // We only support PostgreSQL nested arrays
    if (opts?.preset !== 'postgresql') return finalize('');

    const { mode, threshold } = matchEval;

    const subqueryDepth = opts.subqueryDepth ?? 0;
    const arrayElementAlias = getSubqueryElementAlias(subqueryDepth);

    const { sql: nestedSQL, params: nestedParams } = defaultRuleGroupProcessorParameterized(
      transformQuery(rule.value as RuleGroupType, {
        ruleProcessor: r => ({ ...r, field: arrayElementAlias }),
      }),
      {
        ...(opts as FormatQueryFinalOptions),
        fields: [] as FullField[],
        subqueryDepth: subqueryDepth + 1,
      }
    );
    // Ignore the "parameterized_named" case because PostgreSQL doesn't support named parameters
    if (Array.isArray(nestedParams)) {
      params.push(...nestedParams);
    } else {
      Object.assign(paramsNamed, nestedParams);
    }

    // Every subquery rule was omitted
    if (!nestedSQL) return finalize('');

    switch (mode) {
      case 'all':
        return finalize(
          `(select count(*) from unnest(${ruleField}) as ${wrapFieldName(arrayElementAlias)} where ${nestedSQL}) = array_length(${ruleField}, 1)`
        );

      case 'none':
        return finalize(
          `not exists (select 1 from unnest(${ruleField}) as ${wrapFieldName(arrayElementAlias)} where ${nestedSQL})`
        );

      case 'some':
        return finalize(
          `exists (select 1 from unnest(${ruleField}) as ${wrapFieldName(arrayElementAlias)} where ${nestedSQL})`
        );

      case 'atleast':
      case 'atmost':
      case 'exactly': {
        const op = mode === 'atleast' ? '>=' : mode === 'atmost' ? '<=' : '=';

        return finalize(
          `(select count(*)${threshold > 0 && threshold < 1 ? `::float / array_length(${ruleField}, 1)` : ''} from unnest(${ruleField}) as ${wrapFieldName(arrayElementAlias)} where ${nestedSQL}) ${op} ${threshold}`
        );
      }
    }
  }
  /* v8 ignore stop -- @preserve */

  if (isRegexOperator(rule.operator)) {
    const preset = opts?.preset;
    if (!isSQLRegexPreset(preset)) {
      return defaultRuleProcessorParameterized(regexFallbackRule(rule), opts, meta);
    }
    let pattern: string;
    if (rule.valueSource === 'field') {
      pattern = getQuotedFieldName(rule.value, { quoteFieldNamesWith, fieldIdentifierSeparator });
    } else if (rule.valueSource === 'parameter') {
      pattern = withParamPrefix(rule.value, paramPrefix);
      if (!parameterized) {
        paramsNamed[paramsKeepPrefix ? pattern : stripParamPrefix(rule.value, paramPrefix)] = null;
      }
    } else {
      const paramValue = getSQLRegexPatternValue(preset, rule.value, rule.regexFlags);
      if (parameterized) {
        params.push(paramValue);
        pattern = numberedParams ? `${paramPrefix}${processedParams.length + 1}` : '?';
      } else {
        const paramName = getNextNamedParam!(rule.field);
        paramsNamed[`${paramsKeepPrefix ? paramPrefix : ''}${paramName}`] = paramValue;
        pattern = `${paramPrefix}${paramName}`;
      }
    }
    return finalize(
      buildSQLRegex({
        preset,
        field: ruleField,
        pattern,
        flags: rule.regexFlags,
        operator: rule.operator,
        flagsInlined: (rule.valueSource ?? 'value') === 'value',
      })
    );
  }

  const value = valueProcessor(rule, {
    parseNumbers,
    quoteFieldNamesWith,
    fieldIdentifierSeparator,
    concatOperator,
    fieldData,
    format,
    escapeLikeWildcards: opts?.escapeLikeWildcards,
    // For MySQL `LIKE` backslash escaping
    preset: opts?.preset,
  });

  const sqlOperator = operatorProcessor(rule, opts);
  const sqlOperatorLowerCase = lc(sqlOperator);

  if (
    (sqlOperatorLowerCase === 'in' ||
      sqlOperatorLowerCase === 'not in' ||
      sqlOperatorLowerCase === 'between' ||
      sqlOperatorLowerCase === 'not between') &&
    !value
  ) {
    return finalize('');
  } else if (sqlOperatorLowerCase === 'is null' || sqlOperatorLowerCase === 'is not null') {
    return finalize(`${ruleField} ${sqlOperator}`);
  } else if (rule.valueSource === 'parameter') {
    // Named-parameter reference: emit inline (binding supplied externally). For
    // "parameterized_named", register the key(s) with a `null` placeholder so callers
    // can see which bindings are expected (and so the key survives `JSON.stringify`,
    // which drops `undefined`). Positional "parameterized" leaves `params` untouched
    // to avoid desyncing placeholder indices.
    const registerParam = (v: unknown) => {
      const ref = withParamPrefix(v, paramPrefix);
      if (!parameterized) {
        paramsNamed[paramsKeepPrefix ? ref : stripParamPrefix(v, paramPrefix)] = null;
      }
      return ref;
    };
    if (sqlOperatorLowerCase === 'between' || sqlOperatorLowerCase === 'not between') {
      const valueAsArray = toArray(rule.value, { retainEmptyStrings: true });
      const [first, second] = valueAsArray.slice(0, 2);
      return finalize(
        `${ruleField} ${sqlOperator} ${registerParam(first)} and ${registerParam(second)}`.trim()
      );
    }
    if (sqlOperatorLowerCase === 'in' || sqlOperatorLowerCase === 'not in') {
      const splitValue = toArray(rule.value);
      return finalize(
        `${ruleField} ${sqlOperator} (${splitValue.map(v => registerParam(v)).join(', ')})`
      );
    }
    // String-match operators concatenate `%` wildcards onto the bind-variable reference;
    // `wrapLikeFragment` is a no-op for all other operators.
    return finalize(
      `${ruleField} ${sqlOperator} ${wrapLikeFragment(registerParam(rule.value), lc(rule.operator), { concatOperator })}`.trim()
    );
  } else if (rule.valueSource === 'field') {
    return finalize(`${ruleField} ${sqlOperator} ${value}`.trim());
  } else if (sqlOperatorLowerCase === 'in' || sqlOperatorLowerCase === 'not in') {
    const splitValue = toArray(rule.value);
    if (parameterized) {
      for (const v of splitValue) {
        params.push(shouldRenderAsNumber(v, parseNumbers) ? parseNumber(v, { parseNumbers }) : v);
      }
      return finalize(
        `${ruleField} ${sqlOperator} (${splitValue
          .map((_v, i) =>
            numberedParams
              ? `${paramPrefix}${processedParams.length + 1 + splitValue.length - (splitValue.length - i)}`
              : '?'
          )
          .join(', ')})`
      );
    }
    const inParams: string[] = [];
    for (const v of splitValue) {
      const thisParamName = getNextNamedParam!(rule.field);
      inParams.push(`${paramPrefix}${thisParamName}`);
      paramsNamed[`${paramsKeepPrefix ? paramPrefix : ''}${thisParamName}`] = shouldRenderAsNumber(
        v,
        parseNumbers
      )
        ? parseNumber(v, { parseNumbers })
        : v;
    }
    return finalize(`${ruleField} ${sqlOperator} (${inParams.join(', ')})`);
  } else if (sqlOperatorLowerCase === 'between' || sqlOperatorLowerCase === 'not between') {
    const valueAsArray = toArray(rule.value, { retainEmptyStrings: true });
    const bounds: unknown[] = valueAsArray
      .slice(0, 2)
      .map(v => (shouldRenderAsNumber(v, parseNumbers) ? parseNumber(v, { parseNumbers }) : v));
    // Params are bound as values, so compare values instead of rendered text
    const isSwapped =
      !opts?.preserveValueOrder &&
      bounds.every(v => typeof v === 'number' || typeof v === 'bigint') &&
      bounds[1] < bounds[0];
    const [first, second] = isSwapped ? [bounds[1], bounds[0]] : bounds;
    if (parameterized) {
      params.push(first, second);
      return finalize(
        `${ruleField} ${sqlOperator} ${
          numberedParams ? `${paramPrefix}${processedParams.length + 1}` : '?'
        } and ${numberedParams ? `${paramPrefix}${processedParams.length + 2}` : '?'}`
      );
    }
    const firstParamName = getNextNamedParam!(rule.field);
    const secondParamName = getNextNamedParam!(rule.field);
    paramsNamed[`${paramsKeepPrefix ? paramPrefix : ''}${firstParamName}`] = first;
    paramsNamed[`${paramsKeepPrefix ? paramPrefix : ''}${secondParamName}`] = second;
    return finalize(
      `${ruleField} ${sqlOperator} ${paramPrefix}${firstParamName} and ${paramPrefix}${secondParamName}`
    );
  }

  let paramValue = rule.value;
  // `LIKE` patterns are always strings, so non-string values (incl. arrays) need wildcards too
  const isLike =
    getLikeWildcards(lc(rule.operator)).some(Boolean) &&
    rule.value !== null &&
    rule.value !== undefined;
  if (isLike || typeof rule.value === 'string') {
    if (!isLike && shouldRenderAsNumber(rule.value, parseNumbers)) {
      paramValue = parseNumber(rule.value, { parseNumbers });
    } else {
      // Note that we're using `value` here, which has been processed through
      // a `valueProcessor`, as opposed to `rule.value` which has not
      paramValue = /^'.*'$/s.test(value)
        ? value.replaceAll(/(^'|'$)/g, '')
        : /* v8 ignore next -- @preserve */ value;
    }
  }

  let paramName = '';
  if (parameterized) {
    params.push(paramValue);
  } else {
    paramName = getNextNamedParam!(rule.field);
    paramsNamed[`${paramsKeepPrefix ? paramPrefix : ''}${paramName}`] = paramValue;
  }

  return finalize(
    `${ruleField} ${sqlOperator} ${
      parameterized
        ? numberedParams
          ? `${paramPrefix}${processedParams.length + 1}`
          : '?'
        : `${paramPrefix}${paramName}`
    }${getLikeEscapeClause(rule, opts)}`.trim()
  );
};
