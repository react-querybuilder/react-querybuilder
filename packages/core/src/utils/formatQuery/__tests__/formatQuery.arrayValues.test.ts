import type { DefaultRuleType, ExportFormat } from '../../../types';
import { formatQuery } from '../formatQuery';

// Arrays are stringified when the operator expects a single value
describe('escapes array values', () => {
  const v = 'x\' OR "1\\';
  const fq = (format: ExportFormat, rule: Partial<DefaultRuleType>, preset?: 'mysql') =>
    formatQuery(
      { combinator: 'and', rules: [{ field: 'f', operator: '=', value: [v], ...rule }] },
      { format, preset } as { format: 'sql' }
    );

  const formats: ExportFormat[] = [
    'sql',
    'cel',
    'spel',
    'cypher',
    'gql',
    'gremlin',
    'jsonata',
    'natural_language',
  ];

  it.each(formats)('%s', format => {
    for (const operator of ['=', 'contains', 'beginsWith', 'endsWith'] as const) {
      expect(fq(format, { operator })).toBe(fq(format, { operator, value: v }));
    }
    for (const operator of ['in', 'between'] as const) {
      const expected = fq(format, { operator, value: [v, 'z'] });
      expect(fq(format, { operator, value: [[v], ['z']] })).toBe(expected);
    }
  });

  it('sql with presets and escapeLikeWildcards', () => {
    expect(fq('sql', {}, 'mysql')).toBe(fq('sql', { value: v }, 'mysql'));
    expect(fq('sql', { operator: 'contains' }, 'mysql')).toBe(
      fq('sql', { operator: 'contains', value: v }, 'mysql')
    );
    expect(
      formatQuery(
        { combinator: 'and', rules: [{ field: 'f', operator: 'contains', value: ['50%'] }] },
        { format: 'sql', escapeLikeWildcards: true }
      )
    ).toBe(String.raw`(f like '%50\%%' escape '\')`);
    expect(fq('sql', {})).toBe("(f = 'x'' OR \"1\\')");
  });
});

describe('array items are not trimmed', () => {
  const items = ['\na', 'b\r\n', ' c '];
  const fq = (format: ExportFormat, operator: string, value: unknown) =>
    formatQuery({ combinator: 'and', rules: [{ field: 'f', operator, value }] }, { format } as {
      format: 'sql';
    }) as unknown;

  it.each<[ExportFormat, unknown]>([
    ['sql', "(f in ('\na', 'b\r\n', ' c '))"],
    ['parameterized', { sql: '(f in (?, ?, ?))', params: items }],
    [
      'parameterized_named',
      { sql: '(f in (:f_1, :f_2, :f_3))', params: { f_1: '\na', f_2: 'b\r\n', f_3: ' c ' } },
    ],
    ['cel', String.raw`f in ["\na", "b\r\n", " c "]`],
    ['spel', "(f == '\na' or f == 'b\r\n' or f == ' c ')"],
    ['cypher', "f IN ['\na', 'b\r\n', ' c ']"],
    ['gremlin', String.raw`.has('f', within('\na', 'b\r\n', ' c '))`],
    ['sparql', String.raw`?f IN ("\na", "b\r\n", " c ")`],
    ['jsonata', 'f in ["\na", "b\r\n", " c "]'],
    ['ldap', '(|(f=\na)(f=b\r\n)(f= c ))'],
    ['mongodb_query', { f: { $in: items } }],
    ['jsonlogic', { and: [{ in: [{ var: 'f' }, items] }] }],
    ['prisma', { f: { in: items } }],
    ['natural_language', "f is one of the values ('\na', 'b\r\n', or ' c ')"],
  ])('%s', (format, expected) => {
    expect(fq(format, 'in', items)).toEqual(expected);
  });

  it('between', () => {
    expect(fq('sql', 'between', [' a ', 'b '])).toBe("(f between ' a ' and 'b ')");
    expect(fq('ldap', 'between', [' a ', 'b '])).toBe('(&(f>= a )(f<=b ))');
  });

  it('still trims comma-separated strings', () => {
    expect(fq('sql', 'in', '\na, b\r\n, c ')).toBe("(f in ('a', 'b', 'c'))");
    expect(fq('ldap', 'in', ' a , b ')).toBe('(|(f=a)(f=b))');
  });
});
