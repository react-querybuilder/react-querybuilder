/* @vitest-environment node */

import { describe, expect, it } from 'vitest';
import type { MatchMode, RuleGroupTypeIC, RuleGroupTypeAny } from '../../../types';
import { defaultRuleProcessorJsonLogic } from '../defaultRuleProcessorJsonLogic';
import { formatQuery } from '../formatQuery';

const rule = { field: 'q', operator: '=', value: 1 };
const negated = { '!': { and: [{ '==': [{ var: 'q' }, 1] }] } };
const filtered = {
  reduce: [{ filter: [{ var: 'arr' }, negated] }, { '+': [1, { var: 'accumulator' }] }, 0],
};

const cases: [MatchMode, object][] = [
  ['all', { all: [{ var: 'arr' }, negated] }],
  ['none', { none: [{ var: 'arr' }, negated] }],
  ['some', { some: [{ var: 'arr' }, negated] }],
  ['atLeast', { '>=': [filtered, 2] }],
  ['atMost', { '<=': [filtered, 2] }],
  ['exactly', { '==': [filtered, 2] }],
];

describe('jsonlogic negated single-rule subqueries', () => {
  it.each(cases)('keeps `not` (%s)', (mode, expected) => {
    const subqueries: RuleGroupTypeAny[] = [
      { combinator: 'and', not: true, rules: [rule] },
      { not: true, rules: [rule] } satisfies RuleGroupTypeIC,
    ];
    for (const value of subqueries) {
      expect(
        formatQuery(
          {
            combinator: 'and',
            rules: [{ field: 'arr', operator: '=', match: { mode, threshold: 2 }, value }],
          },
          'jsonlogic'
        )
      ).toEqual({ and: [expected] });
    }
  });

  it('handles a lone rule in direct calls w/o options', () => {
    expect(
      defaultRuleProcessorJsonLogic({
        field: 'arr',
        operator: '=',
        match: { mode: 'all' },
        value: { combinator: 'and', rules: [rule] },
      })
    ).toEqual({ all: [{ var: 'arr' }, { '==': [{ var: 'q' }, 1] }] });
  });

  it.each([undefined, { parseNumbers: true }])(
    'handles groups in direct calls w/ partial options (%o)',
    options => {
      const x = { field: 'x', operator: '=', value: 'y' };
      const eq = { '==': [{ var: 'x' }, 'y'] };
      for (const [not, rules, expected] of [
        [true, [x], { '!': { and: [eq] } }],
        [false, [x, x], { and: [eq, eq] }],
      ] as const) {
        expect(
          defaultRuleProcessorJsonLogic(
            {
              field: 'f',
              operator: '=',
              match: { mode: 'all' },
              value: { combinator: 'and', not, rules: [...rules] },
            },
            options
          )
        ).toEqual({ all: [{ var: 'f' }, expected] });
      }
    }
  );
});
