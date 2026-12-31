import { Parser as SparqlParser } from '@traqula/parser-sparql-1-2';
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
  emptyGroup,
  filterRulesByFields,
  getFieldsArray,
  isEmptyGroup,
  isOneLiteral,
  shouldParseRegex,
} from '../parserUtils';
import { nameChars, pnPrefix } from '../sparqlGrammar';

// Reuse a single parser instance (Chevrotain-backed; creating parsers is expensive)
let parserInstance: SparqlParser | undefined;
const getParser = (): SparqlParser => {
  if (!parserInstance) {
    parserInstance = new SparqlParser();
  }
  return parserInstance;
};

// ─── Traqula AST Type Subset ─────────────────────────────────────────────────

interface TraqulaQuery {
  type: 'query';
  subType: string;
  where?: TraqulaPatternGroup;
  context?: TraqulaContextDef[];
  [key: string]: unknown;
}

interface TraqulaContextDef {
  type: 'contextDef';
  subType: string;
  key?: string;
  value: TraqulaTerm;
}

interface TraqulaPatternGroup {
  type: 'pattern';
  subType: 'group';
  patterns: TraqulaPattern[];
}

type TraqulaPattern =
  | TraqulaBgp
  | TraqulaOptional
  | TraqulaFilter
  | TraqulaPatternGroup
  | TraqulaUnion
  | { type: 'pattern'; subType: string; [key: string]: unknown }
  | TraqulaQuery;

interface TraqulaBgp {
  type: 'pattern';
  subType: 'bgp';
  triples: TraqulaTriple[];
}

interface TraqulaOptional {
  type: 'pattern';
  subType: 'optional';
  patterns: TraqulaPattern[];
}

interface TraqulaFilter {
  type: 'pattern';
  subType: 'filter';
  expression: TraqulaExpression;
}

interface TraqulaUnion {
  type: 'pattern';
  subType: 'union';
  patterns: TraqulaPatternGroup[];
}

interface TraqulaTriple {
  type: 'triple';
  subject: TraqulaTerm;
  predicate: TraqulaTerm;
  object: TraqulaTerm;
}

interface TraqulaTerm {
  type: 'term' | 'path' | 'wildcard';
  subType?: string;
  value?: string;
  prefix?: string;
  langOrIri?: unknown;
  [key: string]: unknown;
}

interface TraqulaExpression {
  type: 'expression' | 'term';
  subType: string;
  operator?: string;
  args?: (TraqulaExpression | TraqulaTerm)[];
  value?: string;
  prefix?: string;
  langOrIri?: unknown;
  [key: string]: unknown;
}

// Options for the current parse (walker is synchronous)
let currentOptions: ParseSPARQLOptions = {};
// Prefix → namespace IRI for the current parse
let currentPrefixes = new Map<string, string>();

const xsdNamespace = 'http://www.w3.org/2001/XMLSchema#';

const xsdNumericTypes = new Set(
  [
    'integer',
    'decimal',
    'double',
    'float',
    'long',
    'int',
    'short',
    'byte',
    'nonNegativeInteger',
    'positiveInteger',
    'nonPositiveInteger',
    'negativeInteger',
    'unsignedLong',
    'unsignedInt',
    'unsignedShort',
    'unsignedByte',
  ].map(t => `${xsdNamespace}${t}`)
);

// ─── AST Walker ──────────────────────────────────────────────────────────────

type TraqulaOperand = TraqulaTerm | TraqulaExpression;

/** Variables and IRIs can be fields; literals and expressions can't. */
const isFieldTerm = (term: TraqulaOperand): boolean =>
  term.type === 'term' && (term.subType === 'variable' || term.subType === 'namedNode');

/** Serializes a variable or IRI term as it would appear in a query. */
const termToString = (term: TraqulaOperand): string => {
  if (term.subType === 'variable') return `?${term.value}`;
  return term.prefix === undefined ? `<${term.value}>` : `${term.prefix}:${term.value}`;
};

/** Extracts a literal JS value from a Traqula term. */
const termToLiteralValue = (term: TraqulaOperand): unknown => {
  if (isFieldTerm(term)) return termToString(term);
  const raw = term.value ?? '';
  // Untyped and language-tagged literals are strings, even if they look like numbers
  if (!term.langOrIri || typeof term.langOrIri !== 'object') return raw;
  const { prefix, value } = term.langOrIri as TraqulaTerm;
  const datatype = prefix === undefined ? value : `${currentPrefixes.get(prefix)}${value}`;
  if (datatype === `${xsdNamespace}boolean`) return raw === 'true' || raw === '1';
  if (!xsdNumericTypes.has(datatype!)) return raw;
  const isFloat = datatype === `${xsdNamespace}double` || datatype === `${xsdNamespace}float`;
  if (isFloat) {
    // `Number` doesn't understand XSD's `INF`
    if (/^[+-]?INF$/.test(raw)) return raw.startsWith('-') ? -Infinity : Infinity;
    if (raw === 'NaN') return Number.NaN;
  }
  const num = Number(raw);
  if (raw.trim() === '' || Number.isNaN(num)) return raw;
  return isFloat ? num : applyBigIntOnOverflow(num, raw.trim(), currentOptions.bigIntOnOverflow);
};

/** Generates the value properties of a rule. Variables are fields; IRIs are values. */
const termToRuleValue = (term: TraqulaOperand): Pick<DefaultRuleType, 'value' | 'valueSource'> => ({
  value: termToLiteralValue(term),
  ...(term.subType === 'variable' && { valueSource: 'field' }),
});

/**
 * Walks patterns, extracting only FILTER expressions (skipping BGP triples).
 * Returns `false` if any FILTER condition was omitted.
 */
const visitPatterns = (
  patterns: TraqulaPattern[],
  out: (DefaultRuleType | DefaultRuleGroupType)[]
): boolean => {
  let complete = true;
  for (const p of patterns) {
    if (p.type === 'pattern') {
      switch (p.subType) {
        case 'bgp':
          // Skip triple patterns — Phase 1 only extracts filter conditions
          break;
        case 'graph':
        case 'service':
        case 'optional': {
          // OPTIONAL filters don't exclude rows, and GRAPH/SERVICE filters only apply to a specific
          // graph/endpoint, so they can't be emitted as rules
          const nestedRules: (DefaultRuleType | DefaultRuleGroupType)[] = [];
          complete =
            visitPatterns((p as TraqulaOptional).patterns, nestedRules) &&
            nestedRules.length === 0 &&
            complete;
          break;
        }
        case 'filter':
          complete = visitFilter((p as TraqulaFilter).expression, out) && complete;
          break;
        case 'group':
          complete = visitPatterns((p as TraqulaPatternGroup).patterns, out) && complete;
          break;
        case 'union': {
          const union = p as TraqulaUnion;
          const subRules: (DefaultRuleType | DefaultRuleGroupType)[] = [];
          let unionComplete = true;
          for (const branch of union.patterns) {
            const branchRules: (DefaultRuleType | DefaultRuleGroupType)[] = [];
            unionComplete = visitPatterns(branch.patterns, branchRules) && unionComplete;
            if (branchRules.length === 1) {
              subRules.push(branchRules[0]);
            } else if (branchRules.length > 1) {
              subRules.push({ combinator: 'and', rules: branchRules });
            }
          }
          // Omitting all or part of a branch would change which rows match
          if (!unionComplete || (subRules.length > 0 && subRules.length < union.patterns.length)) {
            complete = false;
          } else if (subRules.length > 0) {
            out.push({ combinator: 'or', rules: subRules });
          }
          break;
        }
        case 'bind':
          // Doesn't exclude rows
          break;
        default:
          // MINUS, VALUES
          complete = false;
      }
    } else {
      // Subquery
      complete = false;
    }
  }
  return complete;
};

/** Maps comparison operators to their equivalents when the operands are swapped. */
const flippedOperators: Record<string, string> = {
  '=': '=',
  '!=': '!=',
  '<': '>',
  '>': '<',
  '<=': '>=',
  '>=': '<=',
};

/** Determines if an operand has no effect (`true` within `&&`, `false` within `||`). */
const isNoOp = (arg: TraqulaOperand, op: '&&' | '||'): boolean =>
  arg.type === 'expression'
    ? arg.operator === op && arg.args!.every(a => isNoOp(a, op))
    : arg.subType === 'literal' && termToLiteralValue(arg) === (op === '&&');

/** `1 = 1` */
const isMatchAll = (expr: TraqulaExpression): boolean =>
  expr.operator === '=' &&
  expr.args!.every(
    a => a.subType === 'literal' && isOneLiteral(a.value!) && termToLiteralValue(a) === 1
  );

/** Converts a FILTER expression into rules. Returns `false` if any condition was omitted. */
const visitFilter = (
  expr: TraqulaExpression,
  out: (DefaultRuleType | DefaultRuleGroupType)[]
): boolean => {
  const regexOpts = currentOptions;
  if (expr.type === 'expression' && expr.subType === 'operation') {
    const op = expr.operator ?? '';
    const args = expr.args ?? [];

    if (isMatchAll(expr)) {
      out.push(emptyGroup());
      return true;
    }

    // Logical operators
    if (op === '&&') {
      const operands = args.filter(arg => !isNoOp(arg, op));
      let complete = operands.length > 0;
      for (const arg of operands) {
        complete = visitFilter(arg as TraqulaExpression, out) && complete;
      }
      return complete;
    }
    if (op === '||') {
      const operands = args.filter(arg => !isNoOp(arg, op));
      if (operands.length === 0) return false;
      const subRules: (DefaultRuleType | DefaultRuleGroupType)[] = [];
      for (const arg of operands) {
        const branchRules: (DefaultRuleType | DefaultRuleGroupType)[] = [];
        // Omitting part of a branch would change which rows match
        if (!visitFilter(arg as TraqulaExpression, branchRules)) return false;
        if (branchRules.length > 1) {
          // `&&` binds its operands together, so they can't be siblings in the "or" group
          subRules.push({ combinator: 'and', rules: branchRules });
        } else {
          subRules.push(...branchRules);
        }
      }
      out.push({ combinator: 'or', rules: subRules });
      return true;
    }

    // Negation
    if (op === '!') {
      if (args.length === 1) {
        const inner = args[0] as TraqulaExpression;
        // !BOUND(x) → null check
        if (
          inner.type === 'expression' &&
          inner.subType === 'operation' &&
          inner.operator === 'bound'
        ) {
          const field = termToString((inner.args?.[0] ?? {}) as TraqulaTerm);
          out.push({ field, operator: 'null', value: null } as DefaultRuleType);
          return true;
        }
        const innerRules: (DefaultRuleType | DefaultRuleGroupType)[] = [];
        // Negating a partial expression would exclude too much or too little
        if (!visitFilter(inner, innerRules)) return false;
        if (innerRules.length === 1 && !('combinator' in innerRules[0])) {
          out.push(negateRule(innerRules[0]));
        } else {
          out.push({ combinator: 'and', not: true, rules: innerRules });
        }
        return true;
      }
    }

    // Literal-on-left comparison (`20 < ?age` → `?age > 20`)
    if (op in flippedOperators && args[0].subType === 'literal' && isFieldTerm(args[1])) {
      const flipped = { ...expr, operator: flippedOperators[op], args: [args[1], args[0]] };
      return visitFilter(flipped, out);
    }

    // Other operands (e.g. `1 + 2`, `LCASE(?x)`) can't be represented
    if (!args.length || !isFieldTerm(args[0]) || args.some(arg => arg.type !== 'term')) {
      return false;
    }

    // Comparison operators
    if (op in flippedOperators) {
      const field = termToString(args[0]);
      const operator = op as DefaultOperatorName;
      out.push({ field, operator, ...termToRuleValue(args[1]) });
      return true;
    }

    // ?x IN (...) / ?x NOT IN (...)
    if (op === 'in' || op === 'notin') {
      const [fieldTerm, ...list] = args;
      const variables = list.filter(item => item.subType === 'variable');
      const isMixed = variables.length > 0 && variables.length < list.length;
      // Variables in mixed lists can't be validated
      if (isMixed && getFieldsArray(currentOptions.fields).length > 0) return false;
      out.push({
        field: termToString(fieldTerm),
        operator: op === 'in' ? 'in' : 'notIn',
        value: list.map(item => termToLiteralValue(item)),
        // Variables in mixed lists remain strings, which `formatQuery` exports as is
        ...(variables.length > 0 && !isMixed && { valueSource: 'field' }),
      });
      return true;
    }

    // BOUND(?x) → notNull
    if (op === 'bound' && args.length === 1) {
      const field = termToString(args[0]);
      out.push({ field, operator: 'notNull', value: null } as DefaultRuleType);
      return true;
    }

    // String functions
    if (op === 'contains' && args.length === 2) {
      const field = termToString(args[0]);
      out.push({ field, operator: 'contains', ...termToRuleValue(args[1]) });
      return true;
    }
    if (op === 'strstarts' && args.length === 2) {
      const field = termToString(args[0]);
      out.push({ field, operator: 'beginsWith', ...termToRuleValue(args[1]) });
      return true;
    }
    // REGEX(?f, "pattern"[, "flags"])
    if (op === 'regex' && (args.length === 2 || args.length === 3)) {
      const [, patternTerm, flagsTerm] = args as TraqulaTerm[];
      const isLiteral = (t?: TraqulaTerm) => t?.type === 'term' && t.subType === 'literal';
      // Non-literal pattern/flags (e.g. variables) can't be represented
      if (!isLiteral(patternTerm) || (flagsTerm && !isLiteral(flagsTerm))) return false;
      const field = termToString(args[0]);
      const value = patternTerm.value ?? '';
      if (!shouldParseRegex(regexOpts, field)) {
        out.push({ field, operator: 'contains', value } as DefaultRuleType);
        return true;
      }
      const regexFlags = [...new Set(flagsTerm?.value ?? '')]
        .filter(f => 'ims'.includes(f))
        .join('');
      out.push({
        field,
        operator: 'matches',
        value,
        ...(regexFlags && { regexFlags }),
      } as DefaultRuleType);
      return true;
    }
    if (op === 'strends' && args.length === 2) {
      const field = termToString(args[0]);
      out.push({ field, operator: 'endsWith', ...termToRuleValue(args[1]) });
      return true;
    }
  }
  return false;
};

/** Negates a rule by converting its operator. */
const negateRule = (rule: DefaultRuleType): DefaultRuleType => {
  const negMap: Record<string, string> = {
    matches: 'doesNotMatch',
    contains: 'doesNotContain',
    beginsWith: 'doesNotBeginWith',
    endsWith: 'doesNotEndWith',
    notNull: 'null',
    null: 'notNull',
    in: 'notIn',
    notIn: 'in',
    '=': '!=',
    '!=': '=',
    '<': '>=',
    '>': '<=',
    '<=': '>',
    '>=': '<',
  };
  return { ...rule, operator: negMap[rule.operator] ?? rule.operator } as DefaultRuleType;
};

const prefixDeclRegex = new RegExp(
  String.raw`\b[Pp][Rr][Ee][Ff][Ii][Xx]\s+((?:${pnPrefix})?):`,
  'gu'
);

// PN_PREFIX (optional; empty = default prefix) + ':'. Local name is irrelevant (may be empty).
// Lookbehind excludes `_:` blank nodes, digits (e.g. times), and mid-token matches.
// First alternative consumes IRI refs whole (vs. `<`/`<=` operators) so their contents are skipped.
const prefixUsageRegex = new RegExp(
  String.raw`<[^\s"<>{}|^\x60\\]*>|(?<![${nameChars}.\-?$:])((?:${pnPrefix})?):`,
  'gu'
);

/**
 * Ensures all prefixed names in a SPARQL query have corresponding PREFIX
 * declarations so the parser accepts them without requiring full URIs.
 */
const ensurePrefixes = (sparql: string): string => {
  // Prefix names are case-sensitive (only the PREFIX keyword isn't)
  const declaredPrefixes = new Set([...sparql.matchAll(prefixDeclRegex)].map(m => m[1]));

  const usedPrefixes = new Set<string>();
  for (const [, prefix] of sparql.matchAll(prefixUsageRegex)) {
    // `undefined` = IRI ref
    if (prefix !== undefined && !declaredPrefixes.has(prefix)) {
      usedPrefixes.add(prefix);
    }
  }

  if (usedPrefixes.size === 0) return sparql;

  const stubs = [...usedPrefixes]
    .map(p => `PREFIX ${p}: <${p === 'xsd' ? xsdNamespace : `urn:rqb:prefix:${p}:`}>`)
    .join('\n');
  return stubs + '\n' + sparql;
};

// ─── Public API ──────────────────────────────────────────────────────────────

/**
 * Options for {@link parseSPARQL}.
 */
export interface ParseSPARQLOptions extends Pick<
  ParserCommonOptions,
  'bigIntOnOverflow' | 'fields' | 'getValueSources' | 'parseRegex'
> {
  independentCombinators?: boolean;
}

/**
 * Parses a SPARQL query string into a {@link DefaultRuleGroupType}.
 *
 * Accepts a full SPARQL query or a `FILTER` expression. Triple patterns are
 * consumed but discarded — only FILTER conditions are returned.
 *
 * @example
 * ```ts
 * // Full query — extracts FILTER conditions only
 * parseSPARQL('SELECT ?x WHERE { ?x foaf:name ?name . FILTER(?age > 30) }');
 *
 * // Bare FILTER expression wrapped in a stub query
 * parseSPARQL('?age > 30 && ?name != "Alice"');
 * ```
 */
export function parseSPARQL(sparql: string): DefaultRuleGroupType;
export function parseSPARQL(
  sparql: string,
  options: Omit<ParseSPARQLOptions, 'independentCombinators'> & {
    independentCombinators?: false;
  }
): DefaultRuleGroupType;
export function parseSPARQL(
  sparql: string,
  options: Omit<ParseSPARQLOptions, 'independentCombinators'> & {
    independentCombinators: true;
  }
): DefaultRuleGroupTypeIC;
export function parseSPARQL(
  sparql: string,
  options: ParseSPARQLOptions = {}
): DefaultRuleGroupTypeAny {
  const trimmed = sparql.trim();
  if (!trimmed) return { combinator: 'and', rules: [] };

  // Auto-detect input shape
  let input = trimmed;
  if (/^\s*(select|prefix|construct|describe|ask)\b/i.test(input)) {
    // Full SPARQL query — parse as-is
  } else {
    // Bare expression — wrap in a stub query with FILTER
    input = `SELECT * WHERE { FILTER(${input}) }`;
  }

  const prepared = ensurePrefixes(input);

  let ast: unknown;
  try {
    ast = getParser().parse(prepared);
  } catch {
    return { combinator: 'and', rules: [] };
  }

  const typed = ast as TraqulaQuery;
  if (!typed || typed.type !== 'query' || !typed.where) {
    return { combinator: 'and', rules: [] };
  }

  const rules: (DefaultRuleType | DefaultRuleGroupType)[] = [];
  currentOptions = options;
  currentPrefixes = new Map(
    typed.context?.filter(c => c.subType === 'prefix').map(c => [c.key!, c.value.value!])
  );
  visitPatterns(typed.where.patterns ?? [], rules);
  // A lone match-all is the whole query
  if (rules.length === 1 && isEmptyGroup(rules[0])) return rules[0];
  return { combinator: 'and', rules: filterRulesByFields(rules, options) };
}
