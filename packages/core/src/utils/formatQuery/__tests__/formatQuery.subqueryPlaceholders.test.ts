import type { FormatQueryOptions, RuleGroupType, RuleType } from '../../../types';
import { formatQuery } from '../formatQuery';

const real: RuleType = { field: 'fieldName', operator: '=', value: 'x' };

const queryWith = (
  rules: RuleType[],
  mode: 'all' | 'atLeast' | 'some' = 'some'
): RuleGroupType => ({
  combinator: 'and',
  rules: [
    {
      field: 'arr',
      operator: '=',
      match: { mode, threshold: 2 },
      value: { combinator: 'and', rules },
    },
  ],
});

const placeholders: [string, RuleType][] = [
  ['field', { field: '~', operator: '=', value: 'unfilled' }],
  ['operator', { field: 'fieldName', operator: '~', value: 'unfilled' }],
];

const options: [string, FormatQueryOptions][] = [
  ['cel', { format: 'cel' }],
  ['jsonata', { format: 'jsonata', parseNumbers: true }],
  ['sql', { format: 'sql', preset: 'postgresql' }],
  ['parameterized', { format: 'parameterized', preset: 'postgresql' }],
  ['mongodb_query', { format: 'mongodb_query' }],
  ['elasticsearch', { format: 'elasticsearch' }],
];

describe.each(options)('%s match mode subqueries', (_, opts) => {
  const format = (query: RuleGroupType, extra?: FormatQueryOptions) =>
    formatQuery(query, { ...opts, ...extra });

  it.each(placeholders)('omits a rule with a placeholder %s', (_part, placeholder) => {
    for (const mode of ['all', 'atLeast', 'some'] as const) {
      expect(format(queryWith([real, placeholder], mode))).toEqual(format(queryWith([real], mode)));
    }
  });

  it('omits a placeholder rule in a nested subquery', () => {
    const nested = (rules: RuleType[]): RuleType => ({
      field: 'sub',
      operator: '=',
      match: { mode: 'some' },
      value: { combinator: 'and', rules },
    });

    expect(format(queryWith([nested([real, placeholders[0][1]])]))).toEqual(
      format(queryWith([nested([real])]))
    );
  });

  it('omits a rule with a custom placeholder field name', () => {
    const custom: RuleType = { field: '-none-', operator: '=', value: 'unfilled' };

    expect(format(queryWith([real, custom]), { placeholderFieldName: '-none-' })).toEqual(
      format(queryWith([real]))
    );
  });
});

describe('drizzle match mode subqueries', () => {
  const sql = Object.assign((...x: unknown[]) => x, { raw: (s: string) => s });
  const operator = (...x: unknown[]) => x;
  const columns = { arr: { name: 'arr' }, fieldName: { name: 'fieldName' } };
  const operators = { and: operator, eq: operator, exists: operator, sql };

  const format = (query: RuleGroupType) =>
    JSON.stringify(
      (formatQuery(query, 'drizzle') as unknown as (c: unknown, o: unknown) => unknown)(
        columns,
        operators
      )
    );

  it.each(placeholders)('omits a rule with a placeholder %s', (_, placeholder) => {
    expect(format(queryWith([real, placeholder]))).toBe(format(queryWith([real])));
  });
});

it('exports the filled rule only', () => {
  const query = queryWith([real, placeholders[0][1]]);

  expect(formatQuery(query, 'cel')).toBe('arr.exists(elem_alias, elem_alias.fieldName == "x")');
});
