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
