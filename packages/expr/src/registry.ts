import type { ExpressionNode, RuleType, ValueProcessorOptions } from '@react-querybuilder/core';
import {
  lc,
  nullOrUndefinedOrEmpty,
  shouldRenderAsNumber,
  toArray,
  parseNumberForFormat,
} from '@react-querybuilder/core';
import { defaultFunctionMeta } from './functions/meta';
import type { ExpressionFunctionMetaRegistry, ResolvedExpressions } from './types';

type RangeOptions = Pick<
  ValueProcessorOptions,
  'bigIntOnOverflow' | 'format' | 'parseNumbers' | 'preserveValueOrder'
>;

/**
 * Merges one or more function-metadata registries (later entries win), defaulting the first
 * source to {@link defaultFunctionMeta} so callers extend the built-ins by default.
 */
export const mergeFunctionMeta = (
  ...registries: (ExpressionFunctionMetaRegistry | undefined)[]
): ExpressionFunctionMetaRegistry => Object.assign({}, defaultFunctionMeta, ...registries);

// Formats w/ inline number literals
const textFormats = new Set<unknown>(
  'sql cel spel elasticsearch natural_language jsonata cypher gql sparql mongodb'.split(' ')
);

// Formats whose `between` bounds w/ `lhs` are inline text, so must keep all digits
const exactBoundFormats = new Set<unknown>(
  'sql cel spel elasticsearch natural_language jsonata cypher gql sparql sequelize'.split(' ')
);

// Large `number`s print inexactly (`2 ** 60` as `...847000`, not `...846976`)
const toPrintedValue = (v: number | bigint) =>
  Number.isInteger(v) && !Number.isSafeInteger(v) && Math.abs(v as number) < 1e21
    ? BigInt(String(v))
    : v;

/**
 * Converts a non-expression `between`/`notBetween` value (array or comma-separated string)
 * into `value`/`field`/`parameter` leaf bounds, mirroring the stock processors: numeric
 * bounds are parsed (only when both qualify) unless `parseNumbers` is `false`, and parsed
 * bounds are ordered unless `preserveValueOrder` is set. Returns `{}` when either bound is
 * missing.
 */
const getLiteralBetweenBounds = (
  rule: RuleType,
  { bigIntOnOverflow, format, parseNumbers, preserveValueOrder }: RangeOptions
): Pick<ResolvedExpressions, 'rhs' | 'rhs2'> => {
  const values = toArray(rule.value);
  if (values.length < 2 || nullOrUndefinedOrEmpty(values[0]) || nullOrUndefinedOrEmpty(values[1])) {
    return {};
  }
  if (rule.valueSource === 'field') {
    return {
      rhs: { kind: 'field', field: `${values[0]}` },
      rhs2: { kind: 'field', field: `${values[1]}` },
    };
  }
  if (rule.valueSource === 'parameter') {
    return {
      rhs: { kind: 'parameter', parameter: `${values[0]}` },
      rhs2: { kind: 'parameter', parameter: `${values[1]}` },
    };
  }
  const parse = parseNumbers !== false;
  const big = bigIntOnOverflow || exactBoundFormats.has(format);
  const [a, b] = values;
  // Convert only if both bounds numeric; mixed pair keeps original types
  const numeric = shouldRenderAsNumber(a, parse) && shouldRenderAsNumber(b, parse);
  let [from, to] = (
    numeric
      ? [
          parseNumberForFormat(a, { parseNumbers: parse, bigIntOnOverflow: big }),
          parseNumberForFormat(b, { parseNumbers: parse, bigIntOnOverflow: big }),
        ]
      : [a, b]
  ) as [unknown, unknown];
  if (numeric && !preserveValueOrder) {
    const order = textFormats.has(format) ? toPrintedValue : (v: number | bigint) => v;
    if (order(to as number | bigint) < order(from as number | bigint)) [from, to] = [to, from];
  }
  return { rhs: { kind: 'value', value: from }, rhs2: { kind: 'value', value: to } };
};

/**
 * Resolves a rule's expression operands: `lhs` from `rule.lhs`, and the right-hand side
 * from `rule.value` when `valueSource` is `"expression"`. For `between`/`notBetween`
 * operators the value is a 2-tuple `[lower, upper]` split into `rhs`/`rhs2`; all other
 * operators carry a single `rhs`. When a `between`/`notBetween` rule has an `lhs` but plain
 * (value or field) bounds, the bounds are converted to leaf nodes in `rhs`/`rhs2` so the
 * range applies to the `lhs`. Returns `undefined` when the rule carries no expression on
 * either side.
 */
export const getRuleExpressions = (
  rule: RuleType,
  options: RangeOptions = {}
): ResolvedExpressions | undefined => {
  const lhs = rule.lhs;
  const operator = lc(rule.operator);
  const between = operator === 'between' || operator === 'notbetween';

  if (rule.valueSource !== 'expression') {
    if (!lhs) return undefined;
    return between ? { lhs, ...getLiteralBetweenBounds(rule, options) } : { lhs };
  }

  if (between) {
    // Objects can't be comma-joined, so an expression between always stores a 2-tuple.
    const bounds = (Array.isArray(rule.value) ? rule.value : [rule.value]) as ExpressionNode[];
    const [rhs, rhs2] = bounds;
    return lhs || rhs || rhs2 ? { lhs, rhs, rhs2 } : undefined;
  }

  const rhs = rule.value as ExpressionNode;
  return lhs || rhs ? { lhs, rhs } : undefined;
};
