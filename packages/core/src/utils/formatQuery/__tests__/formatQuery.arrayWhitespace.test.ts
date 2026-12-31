import { formatQuery } from '../formatQuery';

describe('array element whitespace', () => {
  const spaced = ['\na', 'b\r\n', ' c '];
  const q = (value: unknown) => ({
    combinator: 'and' as const,
    rules: [{ field: 'f', operator: 'in', value }],
  });

  it('keeps array elements as authored in sql', () => {
    expect(formatQuery(q(spaced), { format: 'sql' })).toBe("(f in ('\na', 'b\r\n', ' c '))");
  });

  it('keeps array elements as authored in cel', () => {
    expect(formatQuery(q(spaced), { format: 'cel' })).toBe('f in ["\\na", "b\\r\\n", " c "]');
  });

  it('keeps array elements as authored in gremlin', () => {
    expect(formatQuery(q(spaced), { format: 'gremlin' })).toBe(
      ".has('f', within('\\na', 'b\\r\\n', ' c '))"
    );
  });

  it('keeps array elements as authored in sparql', () => {
    expect(formatQuery(q(spaced), { format: 'sparql' })).toBe('?f IN ("\\na", "b\\r\\n", " c ")');
  });

  it('keeps array elements as authored in mongodb_query', () => {
    expect(formatQuery(q(spaced), { format: 'mongodb_query' })).toEqual({
      f: { $in: ['\na', 'b\r\n', ' c '] },
    });
  });

  it('still splits and trims comma-separated strings', () => {
    expect(formatQuery(q('a,  b'), { format: 'sql' })).toBe("(f in ('a', 'b'))");
  });

  it('trims parameter references while keeping literal array values', () => {
    const paramQuery = {
      combinator: 'and' as const,
      rules: [
        { field: 'f', operator: 'in', value: [' p1 ', 'p2'], valueSource: 'parameter' as const },
      ],
    };
    expect(formatQuery(paramQuery, { format: 'sql' })).toBe('(f in (:p1, :p2))');
    expect(formatQuery(q([' a ', ' b ']), { format: 'sql' })).toBe("(f in (' a ', ' b '))");
  });

  it('trims parameter references in mongodb_query too', () => {
    const paramQuery = {
      combinator: 'and' as const,
      rules: [
        { field: 'f', operator: '=', value: ' p1 ', valueSource: 'parameter' as const },
      ],
    };
    expect(formatQuery(paramQuery, { format: 'mongodb_query' })).toEqual({ f: 'p1' });
  });
});
