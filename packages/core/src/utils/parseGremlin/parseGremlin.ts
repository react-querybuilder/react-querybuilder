import type {
  DefaultOperatorName,
  DefaultRuleGroupType,
  DefaultRuleGroupTypeAny,
  DefaultRuleGroupTypeIC,
  DefaultRuleType,
} from '../../types';
import type { ParserCommonOptions } from '../../types/import';
import {
  applyBigIntOnOverflow,
  decodeStringEscapes,
  filterRulesByFields,
  isMergeableRange,
  splitRange,
  shouldParseRegex,
} from '../parserUtils';

/**
 * Options for {@link parseGremlin}.
 */
export interface ParseGremlinOptions extends Pick<
  ParserCommonOptions,
  'bigIntOnOverflow' | 'fields' | 'getValueSources' | 'parseRegex'
> {
  independentCombinators?: boolean;
}

/**
 * Parses a Gremlin traversal string into a {@link DefaultRuleGroupType}.
 *
 * Accepts a full Gremlin traversal or a chain of `.has()` steps.
 * Pattern steps (`.hasLabel()`, `.out()`, `.in()`, `.both()`, `.as()`) are
 * consumed but discarded — only `.has()` filter predicates are returned.
 * `.and()`, `.or()`, and `.not()` steps become groups, unless they have missing or extra
 * arguments. An `.or()` or `.not()` step is ignored if any part of its arguments can't be
 * represented or is rejected per `fields`. Traversals with an infix `.or()` are ignored.
 *
 * @example
 * ```ts
 * // Full traversal — extracts .has() conditions only
 * parseGremlin("g.V().hasLabel('Person').has('age', gt(30))");
 *
 * // Bare .has() chain
 * parseGremlin(".has('age', gt(30)).has('name', 'Alice')");
 * ```
 */
export function parseGremlin(gremlin: string): DefaultRuleGroupType;
export function parseGremlin(
  gremlin: string,
  options: Omit<ParseGremlinOptions, 'independentCombinators'> & {
    independentCombinators?: false;
  }
): DefaultRuleGroupType;
export function parseGremlin(
  gremlin: string,
  options: Omit<ParseGremlinOptions, 'independentCombinators'> & {
    independentCombinators: true;
  }
): DefaultRuleGroupTypeIC;
export function parseGremlin(
  gremlin: string,
  options: ParseGremlinOptions = {}
): DefaultRuleGroupTypeAny {
  const trimmed = gremlin.trim();
  if (!trimmed) return { combinator: 'and', rules: [] };

  const { group } = parseGremlinTraversal(trimmed, options);
  const [filtered] = filterRulesByFields([group], options) as DefaultRuleGroupType[];
  return filtered ?? { combinator: 'and', rules: [] };
}

interface ParsedTraversal {
  group: DefaultRuleGroupType;
  /** `false` if any step was omitted from `group`. */
  complete: boolean;
}

/**
 * Parses the steps of a traversal into a group. A lone nested group is returned as is.
 * `nested` traversals are the arguments of `and()`, `or()`, and `not()`.
 */
const parseGremlinTraversal = (
  traversal: string,
  options: ParseGremlinOptions,
  nested = false
): ParsedTraversal => {
  const steps = tokenizeGremlinSteps(traversal);
  // Infix or() — the steps on either side of it are alternatives
  if ((nested ? steps : steps.slice(1, -1)).some(step => /^or\s*\(\s*\)$/.test(step))) {
    return { group: { combinator: 'and', rules: [] }, complete: false };
  }

  const rules: (DefaultRuleType | DefaultRuleGroupType)[] = [];
  let complete = true;

  for (const step of steps) {
    // Start of an anonymous traversal
    if (step === '__') continue;

    // .and(...), .or(...), .not(...) — anonymous traversals as arguments
    const compoundMatch = step.match(/^(and|or|not)\(([\s\S]*)\)$/);
    if (compoundMatch) {
      const [, stepName, args] = compoundMatch;
      const rawArgs = splitTopLevel(args, ',', true);
      // Missing arguments, or more than one for not()
      if (rawArgs.includes('') || (stepName === 'not' && rawArgs.length > 1)) {
        complete = false;
        continue;
      }

      // Matches nothing
      if (stepName === 'not' && /^(?:__\s*\.\s*)?identity\(\s*\)$/.test(rawArgs[0].trim())) {
        rules.push({ combinator: 'and', not: true, rules: [] });
        continue;
      }

      const parsedArgs = rawArgs.map(arg => parseGremlinTraversal(arg, options, true));
      const groups = parsedArgs.map(p => p.group).filter(g => g.not || g.rules.length > 0);
      if (groups.length < parsedArgs.length || parsedArgs.some(p => !p.complete)) {
        complete = false;
        // Omitting part of an or() or not() would exclude valid results
        if (stepName !== 'and' || groups.length === 0) continue;
      }

      if (stepName === 'not') {
        const [group] = groups;
        rules.push(
          group.not
            ? { combinator: 'and', not: true, rules: [group] }
            : { combinator: group.combinator, not: true, rules: group.rules }
        );
      } else {
        rules.push({
          combinator: stepName as 'and' | 'or',
          rules: groups.map(unwrapSingleRule),
        });
      }
      continue;
    }

    // .hasNot('prop') — null check
    const hasNotMatch = step.match(/^hasNot\('((?:[^'\\]|\\[\s\S])+)'\)$/);
    if (hasNotMatch) {
      rules.push({
        field: unescape(hasNotMatch[1]),
        operator: 'null',
        value: null,
      } as DefaultRuleType);
      continue;
    }

    // .has('prop') — property exists
    const hasExistsMatch = step.match(/^has\('((?:[^'\\]|\\[\s\S])+)'\)$/);
    if (hasExistsMatch) {
      rules.push({
        field: unescape(hasExistsMatch[1]),
        operator: 'notNull',
        value: null,
      } as DefaultRuleType);
      continue;
    }

    // .has('prop', value) — equality or predicate
    const hasEqMatch = step.match(/^has\('((?:[^'\\]|\\[\s\S])+)',([\s\S]+)\)$/);
    if (hasEqMatch) {
      const [, prop, rawValue] = hasEqMatch;
      const parsed = parseGremlinPredicate(unescape(prop), rawValue.trim(), options);
      if (parsed) {
        rules.push(parsed);
      } else {
        complete = false;
      }
      continue;
    }

    // Anything else (.hasLabel(), .out(), .as(), etc.) is omitted
    complete = false;
    // Within an argument, later steps may no longer apply to the current vertex
    if (nested && !/^(?:has|hasLabel|as|identity)\(/.test(step)) break;
  }

  return {
    group: rules.length === 1 && 'rules' in rules[0] ? rules[0] : { combinator: 'and', rules },
    complete,
  };
};

/** Returns the only member of a non-negated group, or the group itself. */
const unwrapSingleRule = (group: DefaultRuleGroupType) =>
  group.rules.length === 1 && !group.not ? group.rules[0] : group;

/** Tokenizes a Gremlin traversal string into individual step strings. */
const tokenizeGremlinSteps = (gremlin: string): string[] => {
  // Remove leading source (e.g., "g.V().")
  let str = gremlin.trim();
  const sourceMatch = str.match(/^\w+\.V\(\)\./);
  if (sourceMatch) {
    str = str.slice(sourceMatch[0].length);
  } else if (str.startsWith('.')) {
    // Bare step chain starting with a dot
    str = str.slice(1);
  }

  return splitTopLevel(str, '.');
};

/** Decodes escape sequences. Unknown ones lose their backslash; line continuations are removed. */
const unescape = (s: string) => decodeStringEscapes(s, (_, ch) => (/[\r\n]/.test(ch) ? '' : ch));

/** Splits on `sep` outside parens and quoted strings (quote/escape-aware); trims, drops empties unless `keepEmpty`. */
const splitTopLevel = (str: string, sep: string, keepEmpty = false): string[] => {
  const parts: string[] = [];
  let depth = 0;
  let quote = '';
  let current = '';

  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (quote) {
      if (ch === '\\') {
        current += ch + (str[++i] ?? '');
        continue;
      }
      if (ch === quote) quote = '';
    } else if (ch === "'" || ch === '"') quote = ch;
    else if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === sep && depth === 0) {
      if (keepEmpty || current.trim()) parts.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  if (keepEmpty || current.trim()) parts.push(current.trim());

  return parts;
};

const gremlinPredicates = new Map<string, DefaultOperatorName>([
  ['gt', '>'],
  ['lt', '<'],
  ['gte', '>='],
  ['lte', '<='],
  ['neq', '!='],
  ['within', 'in'],
  ['without', 'notIn'],
  ['between', 'between'],
  ['outside', 'notBetween'],
  ['containing', 'contains'],
  ['notContaining', 'doesNotContain'],
  ['startingWith', 'beginsWith'],
  ['notStartingWith', 'doesNotBeginWith'],
  ['endingWith', 'endsWith'],
  ['notEndingWith', 'doesNotEndWith'],
]);

/** Parses a Gremlin predicate (the second argument of `.has()`). */
const parseGremlinPredicate = (
  prop: string,
  rawValue: string,
  options: ParseGremlinOptions
): DefaultRuleType | DefaultRuleGroupType | null => {
  // TextP.regex()/notRegex() (`TextP.` optional); find semantics w/ optional inline flags
  const regexMatch = rawValue.match(/^(?:TextP\.)?(regex|notRegex)\('((?:[^'\\]|\\[\s\S])*)'\)$/);
  if (regexMatch) {
    const isMatch = regexMatch[1] === 'regex';
    const src = unescape(regexMatch[2]);
    if (!shouldParseRegex(options, prop)) {
      return { field: prop, operator: isMatch ? 'contains' : 'doesNotContain', value: src };
    }
    const flagsMatch = /^\(\?([a-z]+)\)/.exec(src);
    const regexFlags = flagsMatch
      ? [...new Set(flagsMatch[1])].filter(f => 'ims'.includes(f)).join('')
      : '';
    return {
      field: prop,
      operator: isMatch ? 'matches' : 'doesNotMatch',
      value: flagsMatch ? src.slice(flagsMatch[0].length) : src,
      ...(regexFlags && { regexFlags }),
    } as DefaultRuleType;
  }

  // Predicate functions: gt(), lt(), gte(), lte(), neq(), within(), without(), between(), outside()
  // (`P.`/`TextP.` optional)
  const predicateMatch = rawValue.match(/^(?:(?:P|TextP)\.)?(\w+)\(([\s\S]+)\)$/);
  if (predicateMatch) {
    const [, predName, args] = predicateMatch;
    const rawArgs = splitTopLevel(args, ',', true);
    const operator = gremlinPredicates.get(predName);
    if (!operator) return null;
    const isRange = operator === 'between' || operator === 'notBetween';
    const isList = operator === 'in' || operator === 'notIn';
    if (!isList && rawArgs.length !== (isRange ? 2 : 1)) return null;
    const multi = isRange || isList;
    if (rawArgs.every(isGremlinField)) {
      return { field: prop, operator, value: multi ? rawArgs : rawArgs[0], valueSource: 'field' };
    }
    // Composed predicates, traversals, function calls, etc. can't be represented
    if (!rawArgs.every(isGremlinLiteral)) return null;
    const values = rawArgs.map(arg => parseGremlinLiteral(arg, options.bigIntOnOverflow));
    if (isRange && !isMergeableRange(values[0], values[1])) {
      return splitRange(
        operator,
        prop,
        values,
        op => filterRulesByFields([{ field: prop, operator: op, value: '' }], options).length > 0,
        // `between` excludes its upper bound
        '<'
      );
    }
    return { field: prop, operator, value: multi ? values : values[0] };
  }

  if (isGremlinField(rawValue)) {
    return { field: prop, operator: '=', value: rawValue, valueSource: 'field' };
  }
  if (!isGremlinLiteral(rawValue)) return null;

  // Plain value — equality
  return {
    field: prop,
    operator: '=',
    value: parseGremlinLiteral(rawValue, options.bigIntOnOverflow),
  } as DefaultRuleType;
};

/** Parses a number w/ optional type suffix (e.g. `30L`, `1.5d`); `NaN` if invalid. */
const parseGremlinNumber = (raw: string) =>
  Number(/^[+-]?[\d.]+(?:e[+-]?\d+)?[bsnilfdm]$/i.test(raw) ? raw.slice(0, -1) : raw);

/** Tests for a single quoted string, number, boolean, or `null`. */
const isGremlinLiteral = (raw: string) =>
  /^(?:'(?:[^'\\]|\\[\s\S])*'|"(?:[^"\\]|\\[\s\S])*"|true|false|null)$/.test(raw) ||
  (raw !== '' && !Number.isNaN(parseGremlinNumber(raw)));

/** Tests for a bare, possibly dotted identifier (excludes constants like `Double.NaN`). */
const isGremlinField = (raw: string) =>
  /^[\p{L}_$][\p{L}\p{N}_$]*(?:\.[\p{L}_$][\p{L}\p{N}_$]*)*$/u.test(raw) &&
  !/^(?:(?:NaN|__|new)$|java\.|(?:BigDecimal|BigInteger|Byte|Double|Float|Integer|Long|Math|Short|T)\.)/.test(
    raw
  ) &&
  !isGremlinLiteral(raw);

/** Parses a Gremlin literal value (see {@link isGremlinLiteral}). */
const parseGremlinLiteral = (raw: string, bigIntOnOverflow?: boolean): unknown => {
  if (/^'[\s\S]*'$|^"[\s\S]*"$/.test(raw)) return unescape(raw.slice(1, -1));
  if (raw === 'null') return null;
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  // Suffixes other than `d`, `f`, and `m` denote integers
  return applyBigIntOnOverflow(
    parseGremlinNumber(raw),
    raw.replace(/^([+-]?\d+)[bsnil]$/i, '$1'),
    bigIntOnOverflow
  );
};
