import type { ValueProcessorOptions } from '@react-querybuilder/core';
import type { ExpressionNode, SQLSerializerRegistry } from '../types';
import { coerceLeafValue } from './leafValue';
import { resolvePresetSerializer } from './resolvePresetSerializer';

type ValueNode = Extract<ExpressionNode, { kind: 'value' }>;

/**
 * Per-format hooks for the shared string ("infix") expression walker. `renderField` quotes
 * a field reference for the target language (e.g. bare `field`, `?field`); `renderLeaf`
 * renders a `value` leaf (numbers bare, strings quoted/escaped per dialect). `renderParameter`
 * (optional) renders a `parameter` node: dialects with native bind syntax (CEL/SpEL) emit the
 * bare name; when omitted, the name is emitted as a string literal (paradigm B).
 */
export interface InfixDialect {
  renderField: (field: string, opts: ValueProcessorOptions) => string;
  renderLeaf: (node: ValueNode, opts: ValueProcessorOptions) => string;
  renderParameter?: (parameter: string, opts: ValueProcessorOptions) => string;
}

/**
 * Escape style for quoted leaves: `backslash` escapes `\` and quote (`\\`, `\'`);
 * `backslash-newlines` also escapes LF/CR, for languages that don't allow them in string
 * literals (CEL, SPARQL); `double` doubles quote (`''`, SpEL); `quote-only` backslash-escapes
 * quote only (non-executable NL).
 */
export type QuoteEscapeStyle = 'backslash' | 'backslash-newlines' | 'double' | 'quote-only';

/**
 * Quotes a non-numeric leaf value with `quote`, escaping embedded quote chars. Ignores the
 * `escapeQuotes` option, which some formats set to `false` for `valueSource: "expression"`.
 */
export const quoteLeaf = (
  node: ValueNode,
  quote: string,
  opts: ValueProcessorOptions,
  style: QuoteEscapeStyle = 'backslash',
  renderNumber: (v: number | bigint) => string = String
): string => {
  // Inline text keeps all digits; no `bigIntOnOverflow` opt-in needed
  const v = coerceLeafValue(node, opts.parseNumbers, true);
  if (typeof v === 'number' || typeof v === 'bigint') return renderNumber(v);
  if (typeof v === 'boolean') return `${v}`;
  const s = `${v}`;
  if (!quote) return s;
  if (style === 'double') return `${quote}${s.replaceAll(quote, `${quote}${quote}`)}${quote}`;
  let escaped = style === 'quote-only' ? s : s.replaceAll('\\', '\\\\');
  escaped = escaped.replaceAll(quote, `\\${quote}`);
  if (style === 'backslash-newlines')
    escaped = escaped.replaceAll('\n', String.raw`\n`).replaceAll('\r', String.raw`\r`);
  return `${quote}${escaped}${quote}`;
};

/**
 * Recursively serializes an expression node to a string fragment for the "infix" string
 * formats (cel, spel, cypher, sparql, jsonata). `field`/`value` leaves defer to the
 * {@link InfixDialect}; `parameter` nodes use `renderParameter` (bare name) when the dialect
 * defines it, else render the name as a literal; `func` nodes delegate to the registered
 * serializer (a `(opts, ...args) => string`), resolved for the active preset and invoked
 * opts-first.
 */
export const serializeInfix = (
  node: ExpressionNode,
  serializers: SQLSerializerRegistry,
  dialect: InfixDialect,
  opts: ValueProcessorOptions = {}
): string => {
  if (node.kind === 'field') return dialect.renderField(node.field, opts);
  if (node.kind === 'parameter') {
    // Native bind syntax when the dialect supports it (CEL/SpEL); else emit the name as a
    // string literal (paradigm B).
    return dialect.renderParameter
      ? dialect.renderParameter(node.parameter, opts)
      : dialect.renderLeaf({ kind: 'value', value: node.parameter }, opts);
  }
  if (node.kind === 'value') return dialect.renderLeaf(node, opts);
  const serializer = serializers[node.fn];
  if (!serializer) {
    throw new Error(`No serializer for expression function "${node.fn}"`);
  }
  const args = node.args.map(arg => serializeInfix(arg, serializers, dialect, opts));
  return resolvePresetSerializer(serializer, opts.preset)(opts, ...args);
};
