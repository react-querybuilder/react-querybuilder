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

describe('parameterized formats add wildcards to non-string values', () => {
  type Options = {
    preset?: 'mysql' | 'mssql' | 'oracle' | 'postgresql' | 'sqlite';
    escapeLikeWildcards?: boolean;
    parseNumbers?: boolean;
  };
  const fq = (operator: string, value: unknown, options: Options = {}) => {
    const q = { combinator: 'and', rules: [{ field: 'f', operator, value }] };
    const { sql, params } = formatQuery(q, { ...options, format: 'parameterized' });
    const named = formatQuery(q, { ...options, format: 'parameterized_named' });
    // Param placeholders/names vary by preset
    expect(Object.values(named.params)).toEqual(params);
    expect(named.sql.endsWith(" escape '\\')")).toBe(sql.endsWith(" escape '\\')"));
    return { sql, params };
  };

  it.each([
    ['contains', 'like', '%50%%'],
    ['doesNotContain', 'not like', '%50%%'],
    ['beginsWith', 'like', '50%%'],
    ['doesNotBeginWith', 'not like', '50%%'],
    ['endsWith', 'like', '%50%'],
    ['doesNotEndWith', 'not like', '%50%'],
  ])('%s', (operator, sqlOperator, param) => {
    const expected = { sql: `(f ${sqlOperator} ?)`, params: [param] };
    expect(fq(operator, '50%')).toEqual(expected);
    expect(fq(operator, ['50%'])).toEqual(expected);
  });

  it('matches the "sql" format', () => {
    expect(fq('contains', ['a', 'b']).params).toEqual(['%a,b%']);
    expect(fq('contains', ["it's"]).params).toEqual(["%it's%"]);
    expect(fq('contains', ['a\nb']).params).toEqual(['%a\nb%']);
    expect(fq('contains', []).params).toEqual(['%%']);
    expect(fq('contains', 5).params).toEqual(['%5%']);
    expect(fq('contains', 5n).params).toEqual(['%5%']);
    expect(fq('contains', ['5'], { parseNumbers: true }).params).toEqual(['%5%']);
    expect(fq('contains', '5', { parseNumbers: true }).params).toEqual(['%5%']);
  });

  it('escapeLikeWildcards and presets', () => {
    expect(fq('contains', ['50%_[\\'], { escapeLikeWildcards: true })).toEqual({
      sql: String.raw`(f like ? escape '\')`,
      params: [String.raw`%50\%\_[\\%`],
    });
    expect(
      fq('contains', ['50%_['], { escapeLikeWildcards: true, preset: 'mssql' }).params
    ).toEqual([String.raw`%50\%\_\[%`]);
    expect(fq('contains', ['a\\'], { preset: 'mysql' }).params).toEqual([String.raw`%a\\%`]);
    expect(fq('contains', ['a\\'], { preset: 'postgresql' }).params).toEqual(['%a\\%']);
  });

  it('leaves other values alone', () => {
    expect(fq('contains', null).params).toEqual([null]);
    expect(fq('=', ['50%']).params).toEqual([['50%']]);
    expect(fq('=', 5).params).toEqual([5]);
    expect(fq('=', 'a\nb').params).toEqual(['a\nb']);
  });
});
