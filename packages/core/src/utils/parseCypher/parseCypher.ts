import { createToken, Lexer, CstParser, type CstNode, type IToken } from 'chevrotain';
import type {
  DefaultOperatorName,
  DefaultRuleGroupType,
  DefaultRuleGroupTypeAny,
  DefaultRuleGroupTypeIC,
  DefaultRuleType,
} from '../../types';
import type { ParserCommonOptions } from '../../types/import';
import { isValidRegex } from '../formatQuery/utils';
import {
  applyBigIntOnOverflow,
  decodeStringEscapes,
  filterRulesByFields,
  shouldParseRegex,
} from '../parserUtils';

// ─── Lexer Tokens ────────────────────────────────────────────────────────────

const WhiteSpace = /* @__PURE__ */ createToken({
  name: 'WhiteSpace',
  pattern: /\s+/,
  group: Lexer.SKIPPED,
});

// Keywords (longer/multi-word first)
// Identifier defined first so keywords can reference it as `longer_alt` (list order still matters)
const Identifier = /* @__PURE__ */ createToken({ name: 'Identifier', pattern: /[a-zA-Z_]\w*/ });
const kw = (name: string, pattern: RegExp) =>
  createToken({ name, pattern, longer_alt: Identifier });

const OptionalMatch = /* @__PURE__ */ createToken({
  name: 'OptionalMatch',
  pattern: /OPTIONAL\s+MATCH\b/i,
});
const StartsWith = /* @__PURE__ */ createToken({ name: 'StartsWith', pattern: /STARTS\s+WITH\b/i });
const EndsWith = /* @__PURE__ */ createToken({ name: 'EndsWith', pattern: /ENDS\s+WITH\b/i });
const IsNotNull = /* @__PURE__ */ createToken({ name: 'IsNotNull', pattern: /IS\s+NOT\s+NULL\b/i });
const IsNull = /* @__PURE__ */ createToken({ name: 'IsNull', pattern: /IS\s+NULL\b/i });
const NotIn = /* @__PURE__ */ createToken({ name: 'NotIn', pattern: /NOT\s+IN\b/i });
const Match = /* @__PURE__ */ kw('Match', /MATCH/i);
const Where = /* @__PURE__ */ kw('Where', /WHERE/i);
const Return = /* @__PURE__ */ kw('Return', /RETURN/i);
const And = /* @__PURE__ */ kw('And', /AND/i);
const Or = /* @__PURE__ */ kw('Or', /OR/i);
const Not = /* @__PURE__ */ kw('Not', /NOT/i);
const Contains = /* @__PURE__ */ kw('Contains', /CONTAINS/i);
const In = /* @__PURE__ */ kw('In', /IN/i);
const NullLit = /* @__PURE__ */ kw('NullLit', /null/i);
const TrueLit = /* @__PURE__ */ kw('TrueLit', /true/i);
const FalseLit = /* @__PURE__ */ kw('FalseLit', /false/i);

// Literals
const StringLiteral = /* @__PURE__ */ createToken({
  name: 'StringLiteral',
  pattern: /'(?:[^'\\]|\\.)*'/,
});
/** `1 = 1`, formatQuery's output for empty groups */
const EmptyGroup = /* @__PURE__ */ createToken({
  name: 'EmptyGroup',
  pattern: /1\s*=\s*1(?![\w.])/,
});
const NumberLiteral = /* @__PURE__ */ createToken({
  name: 'NumberLiteral',
  pattern: /-?\d+(?:\.\d+)?/,
});

// Operators
const LessEqual = /* @__PURE__ */ createToken({ name: 'LessEqual', pattern: /<=/ });
const GreaterEqual = /* @__PURE__ */ createToken({ name: 'GreaterEqual', pattern: />=/ });
const NotEqual = /* @__PURE__ */ createToken({ name: 'NotEqual', pattern: /<>/ });
const Less = /* @__PURE__ */ createToken({ name: 'Less', pattern: /</ });
const Greater = /* @__PURE__ */ createToken({ name: 'Greater', pattern: />/ });
const RegexMatch = /* @__PURE__ */ createToken({ name: 'RegexMatch', pattern: /=~/ });
const Equal = /* @__PURE__ */ createToken({ name: 'Equal', pattern: /=/ });

// Punctuation
const LParen = /* @__PURE__ */ createToken({ name: 'LParen', pattern: /\(/ });
const RParen = /* @__PURE__ */ createToken({ name: 'RParen', pattern: /\)/ });
const LBracket = /* @__PURE__ */ createToken({ name: 'LBracket', pattern: /\[/ });
const RBracket = /* @__PURE__ */ createToken({ name: 'RBracket', pattern: /\]/ });
const Comma = /* @__PURE__ */ createToken({ name: 'Comma', pattern: /,/ });
const Colon = /* @__PURE__ */ createToken({ name: 'Colon', pattern: /:/ });
const Dot = /* @__PURE__ */ createToken({ name: 'Dot', pattern: /\./ });

// Arrow parts for relationship patterns
const DashArrowRight = /* @__PURE__ */ createToken({ name: 'DashArrowRight', pattern: /->/ });
const ArrowLeftDash = /* @__PURE__ */ createToken({ name: 'ArrowLeftDash', pattern: /<-/ });
const Dash = /* @__PURE__ */ createToken({ name: 'Dash', pattern: /-/ });

// Token order matters: longer patterns and keywords before shorter ones
const allTokens = [
  WhiteSpace,
  // Multi-word keywords (must come before single-word)
  OptionalMatch,
  StartsWith,
  EndsWith,
  IsNotNull,
  IsNull,
  NotIn,
  // Single-word keywords
  Match,
  Where,
  Return,
  And,
  Or,
  Not,
  Contains,
  In,
  NullLit,
  TrueLit,
  FalseLit,
  // Literals
  StringLiteral,
  EmptyGroup, // before `NumberLiteral`
  NumberLiteral,
  // Multi-char operators
  LessEqual,
  GreaterEqual,
  NotEqual,
  RegexMatch,
  DashArrowRight,
  ArrowLeftDash,
  // Single-char operators
  Less,
  Greater,
  Equal,
  // Punctuation
  LParen,
  RParen,
  LBracket,
  RBracket,
  Comma,
  Colon,
  Dot,
  Dash,
  // Identifier last
  Identifier,
];

// Lexer/parser built on first use; construction (esp. `performSelfAnalysis`) is costly
let cypherLexer: Lexer | undefined;

// ─── CST Parser ──────────────────────────────────────────────────────────────

class CypherCstParser extends CstParser {
  constructor() {
    super(allTokens, { recoveryEnabled: false });
    this.performSelfAnalysis();
  }

  /** Top-level: sequence of MATCH/OPTIONAL MATCH clauses, optional WHERE, optional RETURN */
  public cypherQuery = this.RULE('cypherQuery', () => {
    this.MANY(() => {
      this.OR([
        { ALT: () => this.SUBRULE(this.optionalMatchClause) },
        { ALT: () => this.SUBRULE(this.matchClause) },
      ]);
    });
    this.OPTION(() => this.SUBRULE(this.whereClause));
    this.OPTION1(() => this.SUBRULE(this.returnClause));
  });

  /** MATCH pattern */
  public matchClause = this.RULE('matchClause', () => {
    this.CONSUME(Match);
    this.SUBRULE(this.pattern);
  });

  /** OPTIONAL MATCH pattern */
  public optionalMatchClause = this.RULE('optionalMatchClause', () => {
    this.CONSUME(OptionalMatch);
    this.SUBRULE(this.pattern);
  });

  /** A graph pattern: node or node-rel-node */
  public pattern = this.RULE('pattern', () => {
    this.SUBRULE(this.nodePattern, { LABEL: 'lhs' });
    this.OPTION(() => {
      this.SUBRULE(this.relPattern);
      this.SUBRULE1(this.nodePattern, { LABEL: 'rhs' });
    });
  });

  /** (alias:Label) or (alias) */
  public nodePattern = this.RULE('nodePattern', () => {
    this.CONSUME(LParen);
    this.CONSUME(Identifier, { LABEL: 'alias' });
    this.OPTION(() => {
      this.CONSUME(Colon);
      this.CONSUME1(Identifier, { LABEL: 'label' });
    });
    this.CONSUME(RParen);
  });

  /** -[:TYPE]-> or <-[:TYPE]- or -[:TYPE]- */
  public relPattern = this.RULE('relPattern', () => {
    this.OR([
      {
        ALT: () => {
          this.CONSUME(ArrowLeftDash, { LABEL: 'leftArrow' });
          this.CONSUME(LBracket);
          this.OPTION(() => {
            this.CONSUME(Colon);
            this.CONSUME(Identifier, { LABEL: 'relType' });
          });
          this.CONSUME(RBracket);
          this.CONSUME(Dash, { LABEL: 'rightDash' });
        },
      },
      {
        ALT: () => {
          this.CONSUME1(Dash, { LABEL: 'leftDash' });
          this.CONSUME1(LBracket);
          this.OPTION1(() => {
            this.CONSUME1(Colon);
            this.CONSUME1(Identifier, { LABEL: 'relType' });
          });
          this.CONSUME1(RBracket);
          this.CONSUME(DashArrowRight, { LABEL: 'rightArrow' });
        },
      },
    ]);
  });

  /** WHERE expression */
  public whereClause = this.RULE('whereClause', () => {
    this.CONSUME(Where);
    this.SUBRULE(this.orExpression);
  });

  /** expression OR expression */
  public orExpression = this.RULE('orExpression', () => {
    this.SUBRULE(this.andExpression, { LABEL: 'lhs' });
    this.MANY(() => {
      this.CONSUME(Or);
      this.SUBRULE1(this.andExpression, { LABEL: 'rhs' });
    });
  });

  /** expression AND expression */
  public andExpression = this.RULE('andExpression', () => {
    this.SUBRULE(this.notExpression, { LABEL: 'lhs' });
    this.MANY(() => {
      this.CONSUME(And);
      this.SUBRULE1(this.notExpression, { LABEL: 'rhs' });
    });
  });

  /** NOT expression */
  public notExpression = this.RULE('notExpression', () => {
    this.OPTION(() => this.CONSUME(Not));
    this.SUBRULE(this.atomicExpression);
  });

  /** Parenthesized group, empty group placeholder, or single condition */
  public atomicExpression = this.RULE('atomicExpression', () => {
    this.OR([
      {
        ALT: () => {
          this.CONSUME(LParen);
          this.SUBRULE(this.orExpression);
          this.CONSUME(RParen);
        },
      },
      { ALT: () => this.CONSUME(EmptyGroup) },
      { ALT: () => this.SUBRULE(this.condition) },
    ]);
  });

  /** Single condition: field op value, or literal cmp field */
  public condition = this.RULE('condition', () => {
    this.OR([
      { ALT: () => this.SUBRULE(this.reversedCondition) },
      { ALT: () => this.SUBRULE(this.fieldCondition) },
    ]);
  });

  /** literal cmp field (e.g. `20 <= age`) */
  public reversedCondition = this.RULE('reversedCondition', () => {
    this.OR([
      { ALT: () => this.CONSUME(StringLiteral, { LABEL: 'lit' }) },
      { ALT: () => this.CONSUME(NumberLiteral, { LABEL: 'lit' }) },
      { ALT: () => this.CONSUME(NullLit, { LABEL: 'lit' }) },
      { ALT: () => this.CONSUME(TrueLit, { LABEL: 'lit' }) },
      { ALT: () => this.CONSUME(FalseLit, { LABEL: 'lit' }) },
    ]);
    this.OR1([
      { ALT: () => this.CONSUME(Equal, { LABEL: 'op' }) },
      { ALT: () => this.CONSUME(NotEqual, { LABEL: 'op' }) },
      { ALT: () => this.CONSUME(LessEqual, { LABEL: 'op' }) },
      { ALT: () => this.CONSUME(GreaterEqual, { LABEL: 'op' }) },
      { ALT: () => this.CONSUME(Less, { LABEL: 'op' }) },
      { ALT: () => this.CONSUME(Greater, { LABEL: 'op' }) },
    ]);
    this.SUBRULE(this.propertyRef, { LABEL: 'field' });
  });

  /** field op value */
  public fieldCondition = this.RULE('fieldCondition', () => {
    this.SUBRULE(this.propertyRef, { LABEL: 'field' });
    this.OR([
      {
        ALT: () => {
          this.CONSUME(Equal);
          this.SUBRULE(this.literal, { LABEL: 'value' });
        },
      },
      {
        ALT: () => {
          this.CONSUME(NotEqual);
          this.SUBRULE1(this.literal, { LABEL: 'value' });
        },
      },
      {
        ALT: () => {
          this.CONSUME(Less);
          this.SUBRULE2(this.literal, { LABEL: 'value' });
        },
      },
      {
        ALT: () => {
          this.CONSUME(Greater);
          this.SUBRULE3(this.literal, { LABEL: 'value' });
        },
      },
      {
        ALT: () => {
          this.CONSUME(LessEqual);
          this.SUBRULE4(this.literal, { LABEL: 'value' });
        },
      },
      {
        ALT: () => {
          this.CONSUME(GreaterEqual);
          this.SUBRULE5(this.literal, { LABEL: 'value' });
        },
      },
      {
        ALT: () => {
          this.CONSUME(Contains);
          this.SUBRULE6(this.literal, { LABEL: 'value' });
        },
      },
      {
        ALT: () => {
          this.CONSUME(StartsWith);
          this.SUBRULE7(this.literal, { LABEL: 'value' });
        },
      },
      {
        ALT: () => {
          this.CONSUME(EndsWith);
          this.SUBRULE8(this.literal, { LABEL: 'value' });
        },
      },
      {
        ALT: () => {
          this.CONSUME(RegexMatch);
          this.SUBRULE9(this.literal, { LABEL: 'value' });
        },
      },
      { ALT: () => this.CONSUME(IsNotNull) },
      { ALT: () => this.CONSUME(IsNull) },
      {
        ALT: () => {
          this.CONSUME(In);
          this.SUBRULE(this.listLiteral, { LABEL: 'list' });
        },
      },
      {
        ALT: () => {
          this.CONSUME(NotIn);
          this.SUBRULE1(this.listLiteral, { LABEL: 'list' });
        },
      },
    ]);
  });

  /** Dotted property reference: alias.prop or just identifier */
  public propertyRef = this.RULE('propertyRef', () => {
    this.SUBRULE(this.propName, { LABEL: 'head' });
    this.MANY(() => {
      this.CONSUME(Dot);
      this.SUBRULE1(this.propName, { LABEL: 'tail' });
    });
  });

  /** Property name; clause keywords allowed (e.g. field named `match`) */
  public propName = this.RULE('propName', () => {
    this.OR([
      { ALT: () => this.CONSUME(Identifier) },
      { ALT: () => this.CONSUME(Match) },
      { ALT: () => this.CONSUME(Where) },
      { ALT: () => this.CONSUME(Return) },
    ]);
  });

  /** A literal value or property reference */
  public literal = this.RULE('literal', () => {
    this.OR([
      { ALT: () => this.CONSUME(StringLiteral) },
      { ALT: () => this.CONSUME(NumberLiteral) },
      { ALT: () => this.CONSUME(NullLit) },
      { ALT: () => this.CONSUME(TrueLit) },
      { ALT: () => this.CONSUME(FalseLit) },
      { ALT: () => this.SUBRULE(this.propertyRef) },
    ]);
  });

  /** [val, val, ...] */
  public listLiteral = this.RULE('listLiteral', () => {
    this.CONSUME(LBracket);
    this.OPTION(() => {
      this.SUBRULE(this.literal, { LABEL: 'items' });
      this.MANY(() => {
        this.CONSUME(Comma);
        this.SUBRULE1(this.literal, { LABEL: 'items' });
      });
    });
    this.CONSUME(RBracket);
  });

  /** RETURN clause (consumed but not transformed) */
  public returnClause = this.RULE('returnClause', () => {
    this.CONSUME(Return);
    this.MANY(() => {
      this.OR([
        { ALT: () => this.CONSUME(Identifier) },
        { ALT: () => this.CONSUME(Comma) },
        { ALT: () => this.CONSUME(Dot) },
      ]);
    });
  });
}

let parserInstance: CypherCstParser | undefined;

// ─── CST Visitor (CST → RuleGroupType) ──────────────────────────────────────

/** `bigIntOnOverflow` option of the current `parseCypher` call. */
let currentBigIntOnOverflow: boolean | undefined;

/** Resolves a literal token to a JS value. */
const tokenToValue = (token: IToken): unknown => {
  const img = token.image;
  switch (token.tokenType) {
    case StringLiteral:
      return decodeStringEscapes(img.slice(1, -1));
    case NumberLiteral:
      return applyBigIntOnOverflow(Number(img), img, currentBigIntOnOverflow);
    case NullLit:
      return null;
    case TrueLit:
      return true;
    case FalseLit:
      return false;
    default:
      return img;
  }
};

/** Builds a dotted property reference string from a propertyRef CST node. */
const propNameImage = (node: CstNode): string =>
  (Object.values(node.children)[0] as IToken[])[0].image;

const extractPropertyRef = (node: CstNode): string =>
  [...(node.children.head as CstNode[]), ...((node.children.tail as CstNode[] | undefined) ?? [])]
    .map(propNameImage)
    .join('.');

/** Extracts the value (or property name) from a CST 'literal' node. */
const extractLiteral = (literalNode: CstNode): unknown => {
  const [child] = Object.values(literalNode.children)[0];
  return 'children' in child ? extractPropertyRef(child) : tokenToValue(child);
};

/** Determines if a CST 'literal' node is a property reference (`NaN`/`Infinity` are numbers). */
const isPropertyRef = (literalNode: CstNode): boolean =>
  !!literalNode.children.propertyRef &&
  !/^(?:NaN|Infinity)$/.test(`${extractLiteral(literalNode)}`);

type RuleOrGroup = DefaultRuleType | DefaultRuleGroupType;

/** Stands in for conditions that can't be represented (removed before returning) */
const unsupportedRule: DefaultRuleType = { field: '', operator: '=', value: null };

const hasUnsupportedRule = (r: RuleOrGroup): boolean =>
  r === unsupportedRule || ('rules' in r && r.rules.some(hasUnsupportedRule));

/** Combines `lo <= f` and `f <= hi` (formatQuery's between output). */
const mergeBetween = (prev: RuleOrGroup | undefined, next: RuleOrGroup): DefaultRuleType | null => {
  if (!prev || 'rules' in prev || 'rules' in next || next.operator !== '<=') return null;
  if (next.valueSource === 'field') {
    return prev.valueSource === 'field' && prev.operator === '<=' && prev.value === next.field
      ? { ...next, operator: 'between', value: [prev.field, next.value] }
      : null;
  }
  return reversedLTE.has(prev) && prev.field === next.field
    ? { ...prev, operator: 'between', value: [prev.value, next.value] }
    : null;
};

/** Visits an orExpression CST node. */
const visitOrExpression = (node: CstNode): RuleOrGroup[] => {
  const lhsNodes = node.children.lhs as CstNode[];
  const rhsNodes = (node.children.rhs as CstNode[] | undefined) ?? [];

  if (rhsNodes.length === 0) {
    return visitAndExpression(lhsNodes[0]);
  }

  const allParts = [lhsNodes[0], ...rhsNodes];
  const subRules: RuleOrGroup[] = [];
  for (const part of allParts) {
    const partRules = visitAndExpression(part);
    if (partRules.length === 1) {
      subRules.push(partRules[0]);
    } else {
      subRules.push({ combinator: 'and', rules: partRules });
    }
  }
  return [{ combinator: 'or', rules: subRules }];
};

/** Visits an andExpression CST node. */
const visitAndExpression = (node: CstNode): RuleOrGroup[] => {
  const lhsNodes = node.children.lhs as CstNode[];
  const rhsNodes = (node.children.rhs as CstNode[] | undefined) ?? [];
  const all = [lhsNodes[0], ...rhsNodes];
  const rules: RuleOrGroup[] = [];
  for (const item of all) {
    const next = visitNotExpression(item);
    const between = next.length === 1 ? mergeBetween(rules.at(-1), next[0]) : null;
    if (between) {
      rules[rules.length - 1] = between;
      continue;
    }
    rules.push(...next);
  }
  return rules;
};

/** Visits a notExpression CST node. */
const visitNotExpression = (node: CstNode): RuleOrGroup[] => {
  const hasNot = !!(node.children.Not as IToken[] | undefined)?.length;
  const atomicRules = visitAtomicExpression((node.children.atomicExpression as CstNode[])[0]);

  if (!hasNot) return atomicRules;

  // `NOT x IN [...]` (formatQuery's cypher output) → notIn
  const atomic = (node.children.atomicExpression as CstNode[])[0];
  if (atomic.children.condition && (atomicRules[0] as DefaultRuleType).operator === 'in') {
    return [{ ...(atomicRules[0] as DefaultRuleType), operator: 'notIn' }];
  }
  // `NOT x =~ '...'` → doesNotMatch
  if (atomic.children.condition && (atomicRules[0] as DefaultRuleType).operator === 'matches') {
    return [{ ...(atomicRules[0] as DefaultRuleType), operator: 'doesNotMatch' }];
  }
  // `NOT (a <= f AND f <= b)` → notBetween
  if (atomicRules.length === 1 && (atomicRules[0] as DefaultRuleType).operator === 'between') {
    return [{ ...(atomicRules[0] as DefaultRuleType), operator: 'notBetween' }];
  }

  return [{ combinator: 'and', not: true, rules: atomicRules }];
};

/** Visits an atomicExpression CST node. */
const visitAtomicExpression = (node: CstNode): RuleOrGroup[] => {
  if (node.children.orExpression) {
    return visitOrExpression((node.children.orExpression as CstNode[])[0]);
  }
  if (node.children.condition) {
    return [visitCondition((node.children.condition as CstNode[])[0])];
  }
  return [{ combinator: 'and', rules: [] }];
};

/** Rules parsed from `literal <= field` (candidate between lower bounds) */
const reversedLTE = new WeakSet<RuleOrGroup>();

const flippedOps: Record<string, string> = {
  Equal: '=',
  NotEqual: '!=',
  LessEqual: '>=',
  GreaterEqual: '<=',
  Less: '>',
  Greater: '<',
};

/** Operators that take a single value, by token name */
const valueOperators = new Map<string, DefaultOperatorName>([
  ['Equal', '='],
  ['NotEqual', '!='],
  ['Less', '<'],
  ['Greater', '>'],
  ['LessEqual', '<='],
  ['GreaterEqual', '>='],
  ['Contains', 'contains'],
  ['StartsWith', 'beginsWith'],
  ['EndsWith', 'endsWith'],
  ['RegexMatch', 'matches'],
]);

/** Visits a condition CST node and returns a DefaultRuleType (no meta). */
const visitCondition = (cond: CstNode): DefaultRuleType => {
  const rev = (cond.children.reversedCondition as CstNode[] | undefined)?.[0];
  if (rev) {
    const field = extractPropertyRef((rev.children.field as CstNode[])[0]);
    const value = tokenToValue((rev.children.lit as IToken[])[0]);
    const opTok = (rev.children.op as IToken[])[0];
    const rule = { field, operator: flippedOps[opTok.tokenType.name], value } as DefaultRuleType;
    if (opTok.tokenType === LessEqual) reversedLTE.add(rule);
    return rule;
  }
  const node = (cond.children.fieldCondition as CstNode[])[0];
  const field = extractPropertyRef((node.children.field as CstNode[])[0]);

  if (node.children.IsNull) {
    return { field, operator: 'null', value: null } as DefaultRuleType;
  }
  if (node.children.IsNotNull) {
    return { field, operator: 'notNull', value: null } as DefaultRuleType;
  }

  if (node.children.In || node.children.NotIn) {
    const list = (node.children.list as CstNode[])[0];
    const items = (list.children.items as CstNode[] | undefined) ?? [];
    const operator = node.children.In ? 'in' : 'notIn';
    const value = items.map(extractLiteral);
    if (!items.some(isPropertyRef)) return { field, operator, value };
    return items.every(isPropertyRef)
      ? { field, operator, value, valueSource: 'field' }
      : unsupportedRule;
  }

  const valueNode = (node.children.value as CstNode[])[0];
  const operator = Object.keys(node.children)
    .map(name => valueOperators.get(name))
    .find(Boolean)!;

  if (isPropertyRef(valueNode)) {
    return { field, operator, value: extractLiteral(valueNode), valueSource: 'field' };
  }

  if (node.children.RegexMatch) {
    // Raw pattern w/ string escapes undone (backslashes are significant)
    const strTok = (valueNode.children.StringLiteral as IToken[] | undefined)?.[0];
    const value = strTok
      ? decodeStringEscapes(strTok.image.slice(1, -1), (_, ch) => ch)
      : String(extractLiteral(valueNode));
    return { field, operator, value };
  }

  return { field, operator, value: extractLiteral(valueNode) };
};

/**
 * Converts a full-match Java regex (w/ optional inline flags) to a "find" pattern + flags.
 * Strips formatQuery's `[\s\S]*(?:p)[\s\S]*` (or legacy `.*(?:p).*`) wrapper; otherwise anchors as `^(?:p)$`.
 */
const fromCypherRegex = (src: string): { value: string; regexFlags?: string } => {
  const flagsMatch = /^\(\?([a-z]+)\)/.exec(src);
  const regexFlags = flagsMatch
    ? [...new Set(flagsMatch[1])].filter(f => 'ims'.includes(f)).join('')
    : '';
  const body = flagsMatch ? src.slice(flagsMatch[0].length) : src;
  const wrapped = /^(?:\.\*|\[\\s\\S\]\*)\(\?:([\s\S]*)\)(?:\.\*|\[\\s\\S\]\*)$/.exec(body)?.[1];
  const value = wrapped !== undefined && isValidRegex(wrapped) ? wrapped : `^(?:${body})$`;
  return regexFlags ? { value, regexFlags } : { value };
};

/** Resolves raw `matches`/`doesNotMatch` rules per `parseRegex`/field config. */
const resolveRegexRules = (rules: RuleOrGroup[], options: ParseCypherOptions): RuleOrGroup[] =>
  rules.map(r => {
    if ('rules' in r) return { ...r, rules: resolveRegexRules(r.rules as RuleOrGroup[], options) };
    if (r.operator !== 'matches' && r.operator !== 'doesNotMatch') return r;
    if (shouldParseRegex(options, r.field)) {
      return r.valueSource === 'field' ? r : { ...r, ...fromCypherRegex(`${r.value}`) };
    }
    return { ...r, operator: r.operator === 'matches' ? 'contains' : 'doesNotContain' };
  });

// ─── Public API ──────────────────────────────────────────────────────────────

/**
 * Options for {@link parseCypher}.
 */
export interface ParseCypherOptions extends Pick<
  ParserCommonOptions,
  'bigIntOnOverflow' | 'fields' | 'getValueSources' | 'parseRegex'
> {
  independentCombinators?: boolean;
}

/**
 * Parses a Cypher query string into a {@link DefaultRuleGroupType}.
 *
 * Accepts a full Cypher query, a `WHERE` clause, or a bare boolean expression.
 * MATCH and RETURN clauses are consumed but discarded — only WHERE conditions
 * are returned.
 *
 * @example
 * ```ts
 * // Full query — extracts WHERE conditions only
 * parseCypher('MATCH (a:Person) WHERE a.age > 30 RETURN a');
 *
 * // WHERE clause
 * parseCypher('WHERE a.age > 30 AND a.name CONTAINS "Alice"');
 *
 * // Bare expression
 * parseCypher('a.age > 30 AND a.name CONTAINS "Alice"');
 * ```
 */
export function parseCypher(cypher: string): DefaultRuleGroupType;
export function parseCypher(
  cypher: string,
  options: Omit<ParseCypherOptions, 'independentCombinators'> & {
    independentCombinators?: false;
  }
): DefaultRuleGroupType;
export function parseCypher(
  cypher: string,
  options: Omit<ParseCypherOptions, 'independentCombinators'> & {
    independentCombinators: true;
  }
): DefaultRuleGroupTypeIC;
export function parseCypher(
  cypher: string,
  options: ParseCypherOptions = {}
): DefaultRuleGroupTypeAny {
  const trimmed = cypher.trim();
  if (!trimmed) return { combinator: 'and', rules: [] };

  currentBigIntOnOverflow = options.bigIntOnOverflow;
  cypherLexer ??= new Lexer(allTokens);
  parserInstance ??= new CypherCstParser();
  const parser = parserInstance;
  const tryParse = (input: string): CstNode | undefined => {
    const lexResult = cypherLexer!.tokenize(input);
    if (lexResult.errors.length > 0) return undefined;
    parser.input = lexResult.tokens;
    const cst = parser.cypherQuery();
    return parser.errors.length > 0 ? undefined : cst;
  };

  // Auto-detect input shape (like parseSQL). Leading `match`/`where` may be a field name
  // (e.g. `match = 1`), so fall back to bare-expression parse on failure.
  const looksLikeClause = /^(?:match|where)\b/i.test(trimmed);
  const cst = (looksLikeClause ? tryParse(trimmed) : undefined) ?? tryParse(`WHERE ${trimmed}`);
  if (!cst) return { combinator: 'and', rules: [] };

  const rules: RuleOrGroup[] = [];

  // Only process WHERE clause — skip MATCH/RETURN
  const whereClauses = (cst.children.whereClause as CstNode[] | undefined) ?? [];
  if (whereClauses.length > 0) {
    const whereNode = whereClauses[0];
    const orExpr = (whereNode.children.orExpression as CstNode[])[0];
    const whereRules = visitOrExpression(orExpr);

    // If the top-level OR produced a single AND group without NOT, flatten it
    if (
      whereRules.length === 1 &&
      'combinator' in whereRules[0] &&
      whereRules[0].combinator === 'and' &&
      !('not' in whereRules[0] && whereRules[0].not)
    ) {
      rules.push(...whereRules[0].rules);
    } else {
      rules.push(...whereRules);
    }
  }

  // Remaining groups are "or" or negated, so omitting part of one would change its meaning
  const supportedRules = rules.filter(r => !hasUnsupportedRule(r));

  return {
    combinator: 'and',
    rules: filterRulesByFields(resolveRegexRules(supportedRules, options), options),
  };
}

/**
 * Parses a GQL query string. GQL is ~95% compatible with Cypher;
 * the parser handles the same syntax.
 */
export function parseGQL(gql: string): DefaultRuleGroupType;
export function parseGQL(
  gql: string,
  options: Omit<ParseCypherOptions, 'independentCombinators'> & {
    independentCombinators?: false;
  }
): DefaultRuleGroupType;
export function parseGQL(
  gql: string,
  options: Omit<ParseCypherOptions, 'independentCombinators'> & {
    independentCombinators: true;
  }
): DefaultRuleGroupTypeIC;
export function parseGQL(gql: string, options?: ParseCypherOptions): DefaultRuleGroupTypeAny {
  // Call the implementation signature directly (not the overloads)
  return (parseCypher as (s: string, o?: ParseCypherOptions) => DefaultRuleGroupTypeAny)(
    gql,
    options
  );
}
