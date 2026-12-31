import type { ExportFormat, RuleProcessor } from '@react-querybuilder/core';
import { formatQuery } from '@react-querybuilder/core';
import * as dateFnsProcessors from '../index.date-fns';
import * as jsdateProcessors from '../index.jsdate';

const formats: [ExportFormat, string][] = [
  ['sql', 'SQL'],
  ['parameterized', 'Parameterized'],
  ['cel', 'CEL'],
  ['cypher', 'Cypher'],
  ['jsonata', 'JSONata'],
  ['mongodb_query', 'MongoDBQuery'],
  ['natural_language', 'NL'],
  ['sparql', 'SPARQL'],
  ['milvus', 'Milvus'],
  ['gremlin', 'Gremlin'],
  ['spel', 'SpEL'],
  ['ldap', 'LDAP'],
  ['prisma', 'Prisma'],
  ['elasticsearch', 'ElasticSearch'],
];

describe.each([
  ['date-fns', dateFnsProcessors],
  ['jsdate', jsdateProcessors],
])('%s', (_lib, processors) => {
  it.each(formats)('ignores whitespace around dates in arrays (%s)', (format, name) => {
    const ruleProcessor = (processors as unknown as Record<string, RuleProcessor>)[
      `datetimeRuleProcessor${name}`
    ];
    expect(ruleProcessor).toBeTypeOf('function');
    const fq = (operator: string, value: string[]) =>
      formatQuery(
        { combinator: 'and', rules: [{ field: 'd', operator, value }] },
        { format: format, fields: [{ name: 'd', label: 'D', datatype: 'date' }], ruleProcessor }
      );
    for (const operator of ['in', 'between']) {
      const expected = fq(operator, ['2020-01-01', '2020-02-01']);
      expect(JSON.stringify(expected)).toMatch(
        format === 'milvus' ? /\b15\d{11}\b/ : /2020-02-01|February 1, 2020/
      );
      expect(fq(operator, [' 2020-01-01', '2020-02-01\n'])).toEqual(expected);
    }
  });
});
