// Character classes from the SPARQL grammar (PN_CHARS_BASE, VARNAME). Require the `u` flag.
export const pnBase: string =
  String.raw`A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u02FF\u0370-\u037D\u037F-\u1FFF` +
  String.raw`\u200C\u200D\u2070-\u218F\u2C00-\u2FEF\u3001-\uD7FF` +
  String.raw`\uF900-\uFDCF\uFDF0-\uFFFD\u{10000}-\u{EFFFF}`;
export const nameChars: string = String.raw`${pnBase}_0-9\u00B7\u0300-\u036F\u203F\u2040`;
/** PN_PREFIX */
export const pnPrefix: string = String.raw`[${pnBase}](?:[${nameChars}.\-]*[${nameChars}\-])?`;
