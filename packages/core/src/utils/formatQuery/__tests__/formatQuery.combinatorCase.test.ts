import type { RuleGroupTypeAny } from '../../../types';
import { formatQuery } from '../formatQuery';

const [a, b, c] = ['a', 'b', 'c'].map(field => ({ field, operator: '=', value: 'x' }));

const queries = (or: string, and: string): Record<string, RuleGroupTypeAny> => ({
  standard: { combinator: or, rules: [a, { combinator: and, rules: [b, c] }] },
  'independent combinators': { rules: [a, or, b, and, c] },
});

const op =
  (name: string) =>
  (...args: unknown[]) => ({ [name]: args });
const ops = { and: op('and'), or: op('or'), eq: op('eq') };

const format: Record<string, (query: RuleGroupTypeAny) => unknown> = {
  drizzle: q => formatQuery(q, 'drizzle')({ a: 'a', b: 'b', c: 'c' }, { ...ops, not: op('not') }),
  tanstack_db: q =>
    formatQuery(q, { format: 'tanstack_db', context: { tanStackDbOperators: ops } })({
      t: { a: 'a', b: 'b', c: 'c' },
    }),
};
for (const f of ['cel', 'cypher', 'gql', 'jsonata', 'jsonlogic', 'ldap', 'sparql']) {
  // Overloads don't accept a union of formats
  format[f] = q => formatQuery(q, f as 'cel');
}

describe.each(Object.entries(format))('%s', (_name, fq) => {
  it.each(Object.keys(queries('or', 'and')))('ignores combinator case (%s)', type => {
    const expected = fq(queries('or', 'and')[type]);
    expect(expected).toBeTruthy();
    expect(fq(queries('OR', 'AND')[type])).toEqual(expected);
    expect(fq(queries('Or', 'And')[type])).toEqual(expected);
  });
});

it('does not change the case of custom combinators', () => {
  expect(formatQuery({ combinator: 'myOp', rules: [a, b] }, 'jsonlogic')).toHaveProperty('myOp');
});

it.each(['cel', 'cypher', 'gql', 'sparql'])(
  'does not resolve custom combinators to inherited properties (%s)',
  f => {
    for (const query of Object.values(queries('Constructor', 'Constructor'))) {
      expect(format[f](query)).not.toContain('native code');
    }
  }
);
