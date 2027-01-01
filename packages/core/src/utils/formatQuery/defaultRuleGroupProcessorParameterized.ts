import type {
  ParameterizedNamedSQL,
  ParameterizedSQL,
  RuleGroupProcessor,
  RuleGroupTypeAny,
  RuleType,
  ValueProcessorOptions,
} from '../../types';
import { isRuleGroup, isRuleGroupType } from '../isRuleGroup';
import { isRuleOrGroupValid } from '../isRuleOrGroupValid';
import { isPojo } from '../misc';
import { getFieldData, isEmptyGroup, mergeCombinators } from './internalUtils';

interface NamedParams {
  fieldParams: Map<string, Set<string>>;
  usedParamNames: Set<string>;
}

// Rule processor option, so subqueries share names w/ the outer query (even if a custom processor
// wraps `getNextNamedParam`)
const namedParams = Symbol('namedParams');
type NamedParamsOptions = ValueProcessorOptions & { [namedParams]?: NamedParams };

/**
 * Rule group processor used by {@link formatQuery} for "parameterized" and
 * "parameterized_named" formats.
 *
 * @group Export
 */
export const defaultRuleGroupProcessorParameterized: RuleGroupProcessor<
  ParameterizedSQL | ParameterizedNamedSQL
> = (ruleGroup, options, meta) => {
  const {
    format,
    fields,
    fallbackExpression,
    getParseNumberBoolean,
    placeholderFieldName,
    placeholderOperatorName,
    placeholderValueName,
    ruleProcessor,
    validateRule,
    validationMap,
  } = options;

  const parameterized = format === 'parameterized';
  // oxlint-disable-next-line typescript/no-explicit-any
  const params: any[] = [];
  // oxlint-disable-next-line typescript/no-explicit-any
  const paramsNamed: Record<string, any> = {};
  // Set for subqueries, which continue the outer query's params
  const outerParams = Array.isArray(meta?.processedParams) ? meta.processedParams : [];
  const { getNextNamedParam: outerGetNextNamedParam, [namedParams]: outerNamedParams } =
    options as NamedParamsOptions;
  const sharedParams = outerNamedParams ?? {
    fieldParams: new Map<string, Set<string>>(),
    usedParamNames: new Set<string>(),
  };
  const { fieldParams, usedParamNames } = sharedParams;

  // Non-word chars (e.g. `.` in `t.a`) are invalid in named params; replace w/ `_` and skip
  // names already taken (e.g. by field `t_a`)
  const generateNamedParam = (field: string) => {
    if (!fieldParams.has(field)) {
      fieldParams.set(field, new Set());
    }
    const base = `${field}`.replaceAll(/\W/g, '_');
    let n = fieldParams.get(field)!.size + 1;
    while (usedParamNames.has(`${base}_${n}`)) n++;
    const nextNamedParam = `${base}_${n}`;
    fieldParams.get(field)!.add(nextNamedParam);
    usedParamNames.add(nextNamedParam);
    return nextNamedParam;
  };
  const getNextNamedParam = outerGetNextNamedParam ?? generateNamedParam;

  const processRule = (rule: RuleType) => {
    const [validationResult, fieldValidator] = validateRule(rule);
    if (
      !isRuleOrGroupValid(rule, validationResult, fieldValidator) ||
      rule.field === placeholderFieldName ||
      rule.operator === placeholderOperatorName ||
      /* v8 ignore start -- @preserve */
      (placeholderValueName !== undefined && rule.value === placeholderValueName)
      /* v8 ignore stop -- @preserve */
    ) {
      return '';
    }

    const fieldData = getFieldData(rule, fields);

    const fieldParamNames = Object.fromEntries(
      ([...fieldParams.entries()] as [string, Set<string>][]).map(([f, s]) => [f, [...s]])
    );

    const processedRule = ruleProcessor(
      rule,
      {
        ...options,
        parseNumbers: getParseNumberBoolean(fieldData?.inputType),
        getNextNamedParam,
        fieldParamNames,
        fieldData,
        [namedParams]: sharedParams,
      } as NamedParamsOptions,
      { processedParams: outerParams.length > 0 ? [...outerParams, ...params] : params }
    );

    if (!isPojo(processedRule)) {
      return '';
    }

    const { sql, params: customParams } = processedRule;

    if (typeof sql !== 'string' || !sql) {
      return '';
    }

    // v8 ignore else
    if (format === 'parameterized' && Array.isArray(customParams)) {
      params.push(...customParams);
    } else if (format === 'parameterized_named' && isPojo(customParams)) {
      Object.assign(paramsNamed, customParams);
      // `getNextNamedParam` already adds new params to the list, but a custom
      // rule processor might not call it so we need to make sure we add
      // any new params here.
      for (const p of Object.keys(customParams)) {
        fieldParams.get(rule.field)?.add(p);
        usedParamNames.add(p);
      }
    }

    return sql;
  };

  const processRuleGroup = (rg: RuleGroupTypeAny): string => {
    if (
      !isRuleOrGroupValid(
        rg,
        validationMap[
          rg.id ?? /* v8 ignore start -- @preserve */ '' /* v8 ignore stop -- @preserve */
        ]
      )
    ) {
      return rg === ruleGroup && !options.subqueryDepth ? fallbackExpression : '';
    }

    const processedRules = [];
    let precedingCombinator = '';
    let firstRule = true;

    for (const rule of rg.rules) {
      // Independent combinators
      if (typeof rule === 'string') {
        precedingCombinator = mergeCombinators(precedingCombinator, rule);
        continue;
      }

      // Groups
      if (isRuleGroup(rule)) {
        const processedGroup = processRuleGroup(rule);
        // v8 ignore else
        if (processedGroup) {
          if (!firstRule && precedingCombinator) {
            processedRules.push(precedingCombinator);
          }
          precedingCombinator = '';
          firstRule = false;
          processedRules.push(processedGroup);
        }
        continue;
      }

      // Rules
      const processedRule = processRule(rule);
      if (processedRule) {
        if (!firstRule && precedingCombinator) {
          processedRules.push(precedingCombinator);
        }
        precedingCombinator = '';
        firstRule = false;
        processedRules.push(processedRule);
      }
    }

    if (processedRules.length === 0) {
      // A fallback for an emptied group would widen the query, so omit it instead
      if (!isEmptyGroup(rg) && (rg !== ruleGroup || options.subqueryDepth)) return '';
      return rg.not && isEmptyGroup(rg) ? 'NOT (1 = 1)' : fallbackExpression;
    }

    return `${rg.not ? 'NOT ' : ''}(${processedRules.join(isRuleGroupType(rg) ? ` ${rg.combinator} ` : ' ')})`;
  };

  if (parameterized) {
    return { sql: processRuleGroup(ruleGroup), params };
  }
  return { sql: processRuleGroup(ruleGroup), params: paramsNamed };
};
