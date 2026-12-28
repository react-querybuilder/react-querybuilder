import type { ValueProcessorOptions } from '@react-querybuilder/core';
import { dateLibraryFunctions } from '../dbqueryTestUtils';
import { getDatetimeRuleProcessorCEL } from '../getDatetimeRuleProcessorCEL';
import { getDatetimeRuleProcessorCypher } from '../getDatetimeRuleProcessorCypher';
import { getDatetimeRuleProcessorJSONata } from '../getDatetimeRuleProcessorJSONata';
import { getDatetimeRuleProcessorMongoDBQuery } from '../getDatetimeRuleProcessorMongoDBQuery';
import { getDatetimeRuleProcessorNL } from '../getDatetimeRuleProcessorNL';
import { getDatetimeRuleProcessorSPARQL } from '../getDatetimeRuleProcessorSPARQL';
import { getDatetimeRuleProcessorSpEL } from '../getDatetimeRuleProcessorSpEL';
import { getDatetimeRuleProcessorSQL } from '../getDatetimeRuleProcessorSQL';

const processors = {
  cel: getDatetimeRuleProcessorCEL,
  cypher: getDatetimeRuleProcessorCypher,
  jsonata: getDatetimeRuleProcessorJSONata,
  mongodb_query: getDatetimeRuleProcessorMongoDBQuery,
  natural_language: getDatetimeRuleProcessorNL,
  // Represents all formats that use `materializeForExport`
  spel: getDatetimeRuleProcessorSpEL,
  sparql: getDatetimeRuleProcessorSPARQL,
  sql: getDatetimeRuleProcessorSQL,
};

for (const [libName, apiFns] of dateLibraryFunctions) {
  describe(libName, () => {
    test.each(Object.entries(processors))('%s', (_format, getProcessor) => {
      for (const operator of ['between', 'notBetween']) {
        // Order of the years as they appear in the output
        const years = (options: ValueProcessorOptions, time = '') =>
          JSON.stringify(
            getProcessor(apiFns)(
              { field: 'd', operator, value: [`1969-06-15${time}`, `1957-06-15${time}`] },
              { preset: 'ansi', context: { isDateField: true }, ...options }
            )
          ).match(/19(?:57|69)/g);
        expect(years({})).toEqual(['1957', '1969']);
        expect(years({ preserveValueOrder: true })).toEqual(['1969', '1957']);
        expect(years({}, 'T12:00:00Z')).toEqual(['1957', '1969']);
        expect(years({ preserveValueOrder: true }, 'T12:00:00Z')).toEqual(['1969', '1957']);
      }
    });
  });
}
