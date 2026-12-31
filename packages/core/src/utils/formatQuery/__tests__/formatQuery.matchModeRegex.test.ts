/* @vitest-environment node */

import { describe, expect, it } from 'vitest';
import type { ExportFormat, MatchMode, RuleGroupType } from '../../../types';
import { formatQuery } from '../formatQuery';
import { isRegexRuleInvalid } from '../utils';

const query = (operator: string, mode: MatchMode = 'all'): RuleGroupType => ({
  combinator: 'and',
  rules: [
    {
      field: 'f',
      operator,
      match: { mode },
      value: { combinator: 'and', rules: [{ field: 'x', operator: '=', value: 'y' }] },
    },
  ],
});

const formats: ExportFormat[] = [
  'sql',
  'parameterized',
  'cel',
  'spel',
  'jsonata',
  'mongodb_query',
  'jsonlogic',
  'natural_language',
  'cypher',
];

describe.each(['matches', 'doesNotMatch'])('match rules w/ "%s" operator', operator => {
  it.each(formats)('ignores the operator (%s)', format => {
    const options = { format, preset: 'postgresql' } as const;
    expect(formatQuery(query(operator), options)).toEqual(formatQuery(query('='), options));
  });

  // 'all' is unsupported by "elasticsearch"
  it('ignores the operator (elasticsearch)', () => {
    const result = formatQuery(query(operator, 'some'), 'elasticsearch');
    expect(result).toEqual(formatQuery(query('=', 'some'), 'elasticsearch'));
    expect(result).not.toEqual({});
  });

  it('has no diagnostics', () => {
    expect(isRegexRuleInvalid(query(operator).rules[0] as never)).toBe(false);
    expect(formatQuery(query(operator), 'diagnostics').diagnostics).toEqual(
      formatQuery(query('='), 'diagnostics').diagnostics
    );
  });
});
