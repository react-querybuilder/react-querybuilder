import type { DefaultRuleType, ExportFormat, ValueProcessorByRule } from '../../../types';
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

  it.each([
    ['contains', 'like', '%', '%'],
    ['doesNotContain', 'not like', '%', '%'],
    ['beginsWith', 'like', '', '%'],
    ['doesNotBeginWith', 'not like', '', '%'],
    ['endsWith', 'like', '%', ''],
    ['doesNotEndWith', 'not like', '%', ''],
  ] as const)('parameterized formats with "%s"', (operator, like, pre, post) => {
    for (const [value, text] of [
      [[v], v],
      [['a', 'b'], 'a,b'],
      [[50], '50'],
      [['a\nb'], 'a\nb'],
      [[], ''],
    ] as const) {
      expect(fq('parameterized', { operator, value })).toEqual({
        sql: `(f ${like} ?)`,
        params: [`${pre}${text}${post}`],
      });
      expect(fq('parameterized_named', { operator, value })).toEqual({
        sql: `(f ${like} :f_1)`,
        params: { f_1: `${pre}${text}${post}` },
      });
    }
  });

  it('parameterized with escapeLikeWildcards', () => {
    expect(
      formatQuery(
        { combinator: 'and', rules: [{ field: 'f', operator: 'contains', value: ['50%'] }] },
        { format: 'parameterized', escapeLikeWildcards: true }
      )
    ).toEqual({ sql: String.raw`(f like ? escape '\')`, params: [String.raw`%50\%%`] });
  });

  it('parameterized formats with line breaks in strings', () => {
    expect(fq('parameterized', { value: 'a\nb' })).toEqual({ sql: '(f = ?)', params: ['a\nb'] });
    expect(fq('parameterized', { operator: 'contains', value: 'a\nb' })).toEqual({
      sql: '(f like ?)',
      params: ['%a\nb%'],
    });
    expect(fq('parameterized_named', { value: 'a\nb' })).toEqual({
      sql: '(f = :f_1)',
      params: { f_1: 'a\nb' },
    });
  });

  it('parameterized with a value processor that returns the array', () => {
    const valueProcessor: ValueProcessorByRule = r => r.value;
    expect(
      formatQuery(
        { combinator: 'and', rules: [{ field: 'f', operator: 'contains', value: ["'a'"] }] },
        { format: 'parameterized', valueProcessor }
      )
    ).toEqual({ sql: '(f like ?)', params: [["'a'"]] });
  });

  it('parameterized with an operator processor', () => {
    const fqOp = (sqlOperator: string) =>
      formatQuery(
        { combinator: 'and', rules: [{ field: 'f', operator: 'contains', value: ['a', 'b'] }] },
        { format: 'parameterized', operatorProcessor: () => sqlOperator }
      );
    expect(fqOp('@>')).toEqual({ sql: '(f @> ?)', params: [['a', 'b']] });
    expect(fqOp('rlike')).toEqual({ sql: '(f rlike ?)', params: [['a', 'b']] });
    expect(fqOp('ILIKE')).toEqual({ sql: '(f ILIKE ?)', params: ['%a,b%'] });
  });
});
