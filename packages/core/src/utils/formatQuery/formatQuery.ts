import { defaultPlaceholderFieldName, defaultPlaceholderOperatorName } from '../../defaults';
import type {
  DiagnosticsResult,
  ExportFormat,
  ExportObjectFormats,
  FormatQueryFinalOptions,
  FormatQueryOptions,
  FullField,
  FullOperator,
  FullOptionList,
  InputType,
  ParameterizedNamedSQL,
  ParameterizedSQL,
  RQBJsonLogic,
  RuleGroupProcessor,
  RuleGroupTypeAny,
  RuleProcessor,
  RuleType,
  RuleValidator,
  SQLPreset,
  ValidationMap,
  ValidationResult,
  ValueProcessorByRule,
} from '../../types';
import type { SetOptional } from '../../types/typeUtils';
import { getParseNumberMethod } from '../getParseNumberMethod';
import { lc } from '../misc';
import { getOption, toFlatOptionArray, toFullOptionList } from '../optGroupUtils';
import { defaultRuleGroupProcessorCEL } from './defaultRuleGroupProcessorCEL';
import { defaultRuleGroupProcessorChroma } from './defaultRuleGroupProcessorChroma';
import { defaultRuleGroupProcessorCypher } from './defaultRuleGroupProcessorCypher';
import { defaultRuleGroupProcessorDiagnostics } from './defaultRuleGroupProcessorDiagnostics';
import { defaultRuleGroupProcessorDrizzle } from './defaultRuleGroupProcessorDrizzle';
import { defaultRuleGroupProcessorElasticSearch } from './defaultRuleGroupProcessorElasticSearch';
import { defaultRuleGroupProcessorGremlin } from './defaultRuleGroupProcessorGremlin';
import { defaultRuleGroupProcessorJSONata } from './defaultRuleGroupProcessorJSONata';
import { defaultRuleGroupProcessorJsonLogic } from './defaultRuleGroupProcessorJsonLogic';
import { defaultRuleGroupProcessorLDAP } from './defaultRuleGroupProcessorLDAP';
import { defaultRuleGroupProcessorMilvus } from './defaultRuleGroupProcessorMilvus';
import { defaultRuleGroupProcessorMongoDB } from './defaultRuleGroupProcessorMongoDB';
import {
  defaultRuleGroupProcessorMongoDBQuery,
  mongoDbFallback,
} from './defaultRuleGroupProcessorMongoDBQuery';
import { defaultRuleGroupProcessorNL } from './defaultRuleGroupProcessorNL';
import { defaultRuleGroupProcessorParameterized } from './defaultRuleGroupProcessorParameterized';
import { defaultRuleGroupProcessorPinecone } from './defaultRuleGroupProcessorPinecone';
import { defaultRuleGroupProcessorPrisma, prismaFallback } from './defaultRuleGroupProcessorPrisma';
import {
  defaultRuleGroupProcessorPrismaORM,
  prismaORMFallback,
} from './defaultRuleGroupProcessorPrismaORM';
import { defaultRuleGroupProcessorQdrant } from './defaultRuleGroupProcessorQdrant';
import { defaultRuleGroupProcessorSequelize } from './defaultRuleGroupProcessorSequelize';
import { defaultRuleGroupProcessorSPARQL } from './defaultRuleGroupProcessorSPARQL';
import { defaultRuleGroupProcessorSpEL } from './defaultRuleGroupProcessorSpEL';
import { defaultRuleGroupProcessorSQL } from './defaultRuleGroupProcessorSQL';
import { defaultRuleGroupProcessorTanStackDB } from './defaultRuleGroupProcessorTanStackDB';
import { defaultRuleGroupProcessorWeaviate } from './defaultRuleGroupProcessorWeaviate';
import { defaultRuleProcessorCEL } from './defaultRuleProcessorCEL';
import { defaultRuleProcessorChroma } from './defaultRuleProcessorChroma';
import { defaultRuleProcessorCypher } from './defaultRuleProcessorCypher';
import { defaultRuleProcessorDrizzle } from './defaultRuleProcessorDrizzle';
import { defaultRuleProcessorElasticSearch } from './defaultRuleProcessorElasticSearch';
import { defaultRuleProcessorGremlin } from './defaultRuleProcessorGremlin';
import { defaultRuleProcessorJSONata } from './defaultRuleProcessorJSONata';
import { defaultRuleProcessorJsonLogic } from './defaultRuleProcessorJsonLogic';
import { defaultRuleProcessorLDAP } from './defaultRuleProcessorLDAP';
import { defaultRuleProcessorMilvus } from './defaultRuleProcessorMilvus';
import { defaultRuleProcessorMongoDB } from './defaultRuleProcessorMongoDB';
import { defaultRuleProcessorMongoDBQuery } from './defaultRuleProcessorMongoDBQuery';
import { defaultOperatorProcessorNL, defaultRuleProcessorNL } from './defaultRuleProcessorNL';
import { defaultRuleProcessorParameterized } from './defaultRuleProcessorParameterized';
import { defaultRuleProcessorPinecone } from './defaultRuleProcessorPinecone';
import { defaultRuleProcessorPrisma } from './defaultRuleProcessorPrisma';
import { defaultRuleProcessorPrismaORM } from './defaultRuleProcessorPrismaORM';
import { defaultRuleProcessorQdrant } from './defaultRuleProcessorQdrant';
import { defaultRuleProcessorSequelize } from './defaultRuleProcessorSequelize';
import { defaultRuleProcessorSPARQL } from './defaultRuleProcessorSPARQL';
import { defaultRuleProcessorSpEL } from './defaultRuleProcessorSpEL';
import { defaultOperatorProcessorSQL, defaultRuleProcessorSQL } from './defaultRuleProcessorSQL';
import { defaultRuleProcessorTanStackDB } from './defaultRuleProcessorTanStackDB';
import { defaultRuleProcessorWeaviate } from './defaultRuleProcessorWeaviate';
import { defaultValueProcessorByRule } from './defaultValueProcessorByRule';
import { defaultValueProcessorNL } from './defaultValueProcessorNL';
import {
  bigIntJsonStringifyReplacer,
  getQuoteFieldNamesWithArray,
  isRegexRuleInvalid,
  isValueProcessorLegacy,
  numerifyValues,
  stripParamPrefix,
} from './utils';

/**
 * A collection of option presets for {@link formatQuery}, specifically for SQL-based formats.
 *
 * @group Export
 */
export const sqlDialectPresets: Record<SQLPreset, FormatQueryOptions> = {
  ansi: {}, // This should always be empty
  sqlite: {
    paramsKeepPrefix: true,
  },
  oracle: {
    numberedParams: true,
    paramPrefix: ':',
  },
  mssql: {
    concatOperator: '+',
    quoteFieldNamesWith: ['[', ']'],
    fieldIdentifierSeparator: '.',
    numberedParams: true,
    paramPrefix: '@',
  },
  mysql: {
    concatOperator: 'CONCAT',
    quoteFieldNamesWith: '`',
    fieldIdentifierSeparator: '.',
  },
  postgresql: {
    quoteFieldNamesWith: '"',
    numberedParams: true,
    paramPrefix: '$',
  },
};

/**
 * A collection of option presets for {@link formatQuery}.
 *
 * @group Export
 */
export const formatQueryOptionPresets: Record<string, FormatQueryOptions> = {
  ...sqlDialectPresets,
};

const defaultRuleProcessors = {
  cel: defaultRuleProcessorCEL,
  drizzle: defaultRuleProcessorDrizzle,
  elasticsearch: defaultRuleProcessorElasticSearch,
  json_without_ids: defaultRuleProcessorSQL,
  json: defaultRuleProcessorSQL,
  jsonata: defaultRuleProcessorJSONata,
  jsonlogic: defaultRuleProcessorJsonLogic,
  ldap: defaultRuleProcessorLDAP,
  mongodb_query: defaultRuleProcessorMongoDBQuery,
  mongodb: defaultRuleProcessorMongoDB,
  natural_language: defaultRuleProcessorNL,
  parameterized_named: defaultRuleProcessorParameterized,
  parameterized: defaultRuleProcessorParameterized,
  prisma: defaultRuleProcessorPrisma,
  prisma_orm: defaultRuleProcessorPrismaORM,
  sequelize: defaultRuleProcessorSequelize,
  spel: defaultRuleProcessorSpEL,
  sql: defaultRuleProcessorSQL,
  tanstack_db: defaultRuleProcessorTanStackDB,
  cypher: defaultRuleProcessorCypher,
  gql: defaultRuleProcessorCypher,
  sparql: defaultRuleProcessorSPARQL,
  gremlin: defaultRuleProcessorGremlin,
  pinecone: defaultRuleProcessorPinecone,
  chroma: defaultRuleProcessorChroma,
  qdrant: defaultRuleProcessorQdrant,
  weaviate: defaultRuleProcessorWeaviate,
  milvus: defaultRuleProcessorMilvus,
  diagnostics: defaultRuleProcessorSQL,
} satisfies Record<ExportFormat, RuleProcessor>;

/* v8 ignore next -- @preserve */
const defaultOperatorProcessor: RuleProcessor = r => r.operator;
const defaultOperatorProcessors = {
  cel: defaultOperatorProcessor,
  drizzle: defaultOperatorProcessor,
  elasticsearch: defaultOperatorProcessor,
  json_without_ids: defaultOperatorProcessor,
  json: defaultOperatorProcessor,
  jsonata: defaultOperatorProcessor,
  jsonlogic: defaultOperatorProcessor,
  ldap: defaultOperatorProcessor,
  mongodb_query: defaultOperatorProcessor,
  mongodb: defaultOperatorProcessor,
  natural_language: defaultOperatorProcessorNL,
  parameterized_named: defaultOperatorProcessorSQL,
  parameterized: defaultOperatorProcessorSQL,
  prisma: defaultOperatorProcessor,
  prisma_orm: defaultOperatorProcessor,
  sequelize: defaultOperatorProcessor,
  spel: defaultOperatorProcessor,
  sql: defaultOperatorProcessorSQL,
  tanstack_db: defaultOperatorProcessor,
  cypher: defaultOperatorProcessor,
  gql: defaultOperatorProcessor,
  sparql: defaultOperatorProcessor,
  gremlin: defaultOperatorProcessor,
  pinecone: defaultOperatorProcessor,
  chroma: defaultOperatorProcessor,
  qdrant: defaultOperatorProcessor,
  weaviate: defaultOperatorProcessor,
  milvus: defaultOperatorProcessor,
  diagnostics: defaultOperatorProcessor,
} satisfies Record<ExportFormat, RuleProcessor>;

const defaultFallbackExpressions: Partial<Record<ExportFormat, string>> = {
  cel: '1 == 1',
  ldap: '',
  milvus: '',
  mongodb: '"$and":[{"$expr":true}]',
  natural_language: '1 is 1',
  sparql: '1 = 1',
  gremlin: '',
  spel: '1 == 1',
  sql: '(1 = 1)',
};

type MostFormatQueryOptions = SetOptional<
  Required<FormatQueryOptions>,
  | 'context'
  | 'fallbackExpression'
  | 'operatorProcessor'
  | 'ruleGroupProcessor'
  | 'ruleProcessor'
  | 'validator'
  | 'valueProcessor'
  | 'placeholderValueName'
  | 'parseNumbers'
  | 'getParameters'
  | 'diagnosticsTargetFormat'
  | 'nlPostProcessor'
>;

const defaultFormatQueryOptions = {
  format: 'json',
  fields: [] as FullOptionList<FullField>,
  quoteFieldNamesWith: ['', ''],
  fieldIdentifierSeparator: '',
  getOperators: () => [] as FullOptionList<FullOperator>,
  paramPrefix: ':',
  paramsKeepPrefix: false,
  numberedParams: false,
  preserveValueOrder: false,
  escapeLikeWildcards: false,
  placeholderFieldName: defaultPlaceholderFieldName,
  placeholderOperatorName: defaultPlaceholderOperatorName,
  quoteValuesWith: "'",
  concatOperator: '||',
  preset: 'ansi',
  wordOrder: 'SVO',
  translations: {},
  operatorMap: {},
} satisfies MostFormatQueryOptions;

const valueProcessorCanActAsRuleProcessor = new Set<ExportFormat>([
  'cel',
  'drizzle',
  'elasticsearch',
  'jsonata',
  'jsonlogic',
  'ldap',
  'mongodb_query',
  'mongodb',
  'pinecone',
  'chroma',
  'prisma',
  'prisma_orm',
  'qdrant',
  'weaviate',
  'milvus',
  'sequelize',
  'spel',
  'tanstack_db',
]);

const sqlFormats = new Set<ExportFormat>([
  'sql',
  'parameterized',
  'parameterized_named',
  'drizzle',
  'prisma',
  'prisma_orm',
  'sequelize',
]);

/**
 * Generates a formatted (indented two spaces) JSON string from a query object.
 *
 * @group Export
 */
function formatQuery(ruleGroup: RuleGroupTypeAny): string;
/**
 * Generates a result based on the provided rule group processor.
 *
 * @group Export
 */
function formatQuery<TResult = unknown>(
  ruleGroup: RuleGroupTypeAny,
  options: FormatQueryOptions & { ruleGroupProcessor: RuleGroupProcessor<TResult> }
): TResult;
/**
 * Generates a {@link index!ParameterizedSQL ParameterizedSQL} object from a query object.
 *
 * @group Export
 */
function formatQuery(
  ruleGroup: RuleGroupTypeAny,
  options: 'parameterized' | (FormatQueryOptions & { format: 'parameterized' })
): ParameterizedSQL;
/**
 * Generates a {@link index!ParameterizedNamedSQL ParameterizedNamedSQL} object from a query object.
 *
 * @group Export
 */
function formatQuery(
  ruleGroup: RuleGroupTypeAny,
  options: 'parameterized_named' | (FormatQueryOptions & { format: 'parameterized_named' })
): ParameterizedNamedSQL;
/**
 * Generates a {@link index!RQBJsonLogic JsonLogic} object from a query object.
 *
 * @group Export
 */
function formatQuery(
  ruleGroup: RuleGroupTypeAny,
  options: 'jsonlogic' | (FormatQueryOptions & { format: 'jsonlogic' })
): RQBJsonLogic;
/**
 * Generates an ElasticSearch query object from an RQB query object.
 *
 * NOTE: Support for the ElasticSearch format is experimental.
 * You may have better results exporting "sql" format then using
 * [ElasticSearch SQL](https://www.elastic.co/guide/en/elasticsearch/reference/current/xpack-sql.html).
 *
 * @group Export
 */
function formatQuery(
  ruleGroup: RuleGroupTypeAny,
  options: 'elasticsearch' | (FormatQueryOptions & { format: 'elasticsearch' })
  // oxlint-disable-next-line typescript/no-explicit-any
): Record<string, any>;
/**
 * Generates a [Qdrant](https://qdrant.tech/documentation/concepts/filtering/) `Filter`
 * object from an RQB query object. Returns `{}` when empty/invalid (omit the `filter`
 * param in that case).
 *
 * NOTE: Support for the Qdrant format is experimental.
 *
 * @group Export
 */
function formatQuery(
  ruleGroup: RuleGroupTypeAny,
  options: 'qdrant' | (FormatQueryOptions & { format: 'qdrant' })
): Record<string, unknown>;
/**
 * Generates a [Pinecone](https://docs.pinecone.io/guides/search/filter-by-metadata) metadata filter object from an RQB query object.
 * Returns `{}` when empty/invalid (omit the `filter` param in that case).
 *
 * NOTE: Support for the Pinecone format is experimental.
 *
 * @group Export
 */
function formatQuery(
  ruleGroup: RuleGroupTypeAny,
  options: 'pinecone' | (FormatQueryOptions & { format: 'pinecone' })
): Record<string, unknown>;
/**
 * Generates a [Chroma](https://docs.trychroma.com/docs/querying-collections/metadata-filtering) `where` filter object from an RQB query
 * object. Returns `{}` when empty/invalid (omit the `where` param in that case).
 *
 * NOTE: Support for the Chroma format is experimental.
 *
 * @group Export
 */
function formatQuery(
  ruleGroup: RuleGroupTypeAny,
  options: 'chroma' | (FormatQueryOptions & { format: 'chroma' })
): Record<string, unknown>;
/**
 * Generates a [Weaviate](https://docs.weaviate.io/weaviate/api/graphql/filters) `where` filter object from an RQB query
 * object. Returns `{}` when empty/invalid (omit the `where` argument in that case).
 *
 * NOTE: Support for the Weaviate format is experimental.
 *
 * @group Export
 */
function formatQuery(
  ruleGroup: RuleGroupTypeAny,
  options: 'weaviate' | (FormatQueryOptions & { format: 'weaviate' })
): Record<string, unknown>;
/**
 * Generates a [Milvus](https://milvus.io/docs/boolean.md) boolean filter expression from an RQB query
 * object. Returns `""` when empty/invalid (omit the `filter` param in that case).
 *
 * NOTE: Support for the Milvus format is experimental.
 *
 * @group Export
 */
function formatQuery(
  ruleGroup: RuleGroupTypeAny,
  options: 'milvus' | (FormatQueryOptions & { format: 'milvus' })
): string;
/**
 * Generates a MongoDB query object from an RQB query object.
 *
 * This is equivalent to the "mongodb" format, but returns a JSON object
 * instead of a string.
 *
 * @group Export
 */
function formatQuery(
  ruleGroup: RuleGroupTypeAny,
  options: 'mongodb_query' | (FormatQueryOptions & { format: 'mongodb_query' })
  // oxlint-disable-next-line typescript/no-explicit-any
): Record<string, any>;
/**
 * Generates a JSON.stringify'd MongoDB query object from an RQB query object.
 *
 * This is equivalent to the "mongodb_query" format, but returns a string
 * instead of a JSON object.
 *
 * @deprecated Use the "mongodb_query" format for greater flexibility.
 *
 * @group Export
 */
function formatQuery(
  ruleGroup: RuleGroupTypeAny,
  options: 'mongodb' | (FormatQueryOptions & { format: 'mongodb' })
): string;
/**
 * Generates a Prisma ORM (version 7 or earlier) query object from an RQB query object. For
 * Prisma ORM 8+, use the "prisma_orm" format.
 *
 * @group Export
 */
function formatQuery(
  ruleGroup: RuleGroupTypeAny,
  options: 'prisma' | (FormatQueryOptions & { format: 'prisma' })
  // oxlint-disable-next-line typescript/no-explicit-any
): Record<string, any>;
/**
 * Generates a Prisma ORM 8+ query function from an RQB query object. The function can
 * be passed to the `.where()` method of a model.
 *
 * @group Export
 */
function formatQuery(
  ruleGroup: RuleGroupTypeAny,
  options: 'prisma_orm' | (FormatQueryOptions & { format: 'prisma_orm' })
): ReturnType<typeof defaultRuleGroupProcessorPrismaORM>;
/**
 * Generates a Drizzle ORM query function from an RQB query object. The function can
 * be assigned to the `where` property in the Drizzle relational queries API.
 *
 * @group Export
 */
function formatQuery(
  ruleGroup: RuleGroupTypeAny,
  options: 'drizzle' | (FormatQueryOptions & { format: 'drizzle' })
): ReturnType<typeof defaultRuleGroupProcessorDrizzle>;
/**
 * Generates a TanStack DB WhereCallback from an RQB query object. The callback can
 * be passed directly to TanStack DB's `.where()` method.
 *
 * @group Export
 */
function formatQuery(
  ruleGroup: RuleGroupTypeAny,
  options: 'tanstack_db' | (FormatQueryOptions & { format: 'tanstack_db' })
): ReturnType<typeof defaultRuleGroupProcessorTanStackDB>;
/**
 * be assigned to the `where` property in the Sequelize query functions.
 *
 * @group Export
 */
function formatQuery(
  ruleGroup: RuleGroupTypeAny,
  options: 'sequelize' | (FormatQueryOptions & { format: 'sequelize' })
): ReturnType<typeof defaultRuleGroupProcessorSequelize>;
/**
 * Generates a JSONata query string from an RQB query object.
 *
 * NOTE: Either `parseNumbers: "strict-limited"` or `parseNumbers: true`
 * are recommended for this format.
 *
 * @group Export
 */
function formatQuery(
  ruleGroup: RuleGroupTypeAny,
  options: 'jsonata' | (FormatQueryOptions & { format: 'jsonata' })
): string;
/**
 * Generates an LDAP query string from an RQB query object.
 *
 * @group Export
 */
function formatQuery(
  ruleGroup: RuleGroupTypeAny,
  options: 'ldap' | (FormatQueryOptions & { format: 'ldap' })
): string;
/**
 * Generates a {@link DiagnosticsResult} from a query object, containing an annotated
 * query tree, a flat diagnostics array, aggregate stats, and a per-field summary.
 *
 * @group Export
 */
function formatQuery(
  ruleGroup: RuleGroupTypeAny,
  options: 'diagnostics' | (FormatQueryOptions & { format: 'diagnostics' })
): DiagnosticsResult;
/**
 * Generates a formatted (indented two spaces) JSON string from a query object.
 *
 * @group Export
 */
function formatQuery(ruleGroup: RuleGroupTypeAny, options: FormatQueryOptions): string;
/**
 * Generates a query string in the requested format.
 *
 * @group Export
 */
function formatQuery(
  ruleGroup: RuleGroupTypeAny,
  options: Exclude<ExportFormat, ExportObjectFormats>
): string;
/**
 * Generates a query string in the requested format.
 *
 * @group Export
 */
function formatQuery(
  ruleGroup: RuleGroupTypeAny,
  options: FormatQueryOptions & { format: Exclude<ExportFormat, ExportObjectFormats> }
): string;
function formatQuery(
  ruleGroup: RuleGroupTypeAny,
  optionParam: FormatQueryOptions | ExportFormat = {}
) {
  const options = typeof optionParam === 'string' ? { format: lc(optionParam) } : optionParam;

  const optObj: MostFormatQueryOptions = {
    ...defaultFormatQueryOptions,
    ...(!options.format || sqlFormats.has(options.format)
      ? (sqlDialectPresets[options.preset ?? 'ansi'] ?? null)
      : null),
    ...options,
    ...(!options.format &&
      (Object.keys(sqlDialectPresets).includes(options.preset ?? '') ? { format: 'sql' } : null)),
  };

  const format = lc(optObj.format);

  const {
    fallbackExpression: fallbackExpression_option,
    getOperators: getOperators_option,
    operatorProcessor: operatorProcessor_option,
    parseNumbers,
    quoteFieldNamesWith: quoteFieldNamesWith_option,
    ruleGroupProcessor: ruleGroupProcessor_option,
    ruleProcessor: ruleProcessor_option,
    validator,
    valueProcessor: valueProcessor_option,
    context,
  } = optObj;

  const getParseNumberBoolean = (inputType?: InputType | null): boolean | undefined => {
    const parseNumberMethod = getParseNumberMethod({ parseNumbers, inputType });
    return typeof parseNumberMethod === 'string'
      ? true
      : typeof parseNumbers === 'boolean'
        ? parseNumbers
        : undefined;
  };

  const operatorProcessor =
    typeof operatorProcessor_option === 'function'
      ? operatorProcessor_option
      : (defaultOperatorProcessors[format] ?? defaultOperatorProcessor);

  const valueProcessor: ValueProcessorByRule =
    typeof valueProcessor_option === 'function'
      ? isValueProcessorLegacy(valueProcessor_option)
        ? r => valueProcessor_option(r.field, r.operator, r.value, r.valueSource)
        : valueProcessor_option
      : format === 'natural_language'
        ? defaultValueProcessorNL
        : valueProcessorCanActAsRuleProcessor.has(format)
          ? (ruleProcessor_option ?? defaultRuleProcessors[format])
          : defaultValueProcessorByRule;

  const ruleProcessor =
    (typeof ruleProcessor_option === 'function' ? ruleProcessor_option : null) ??
    (valueProcessorCanActAsRuleProcessor.has(format) &&
    typeof ruleProcessor_option !== 'function' &&
    valueProcessor_option
      ? valueProcessor
      : null) ??
    defaultRuleProcessors[format] ??
    defaultRuleProcessorSQL;

  const quoteFieldNamesWith = getQuoteFieldNamesWithArray(quoteFieldNamesWith_option);
  const fields = toFullOptionList(optObj.fields);
  const getOperators: FormatQueryOptions['getOperators'] = (f, m) =>
    toFullOptionList(
      getOperators_option(f, m) ??
        /* v8 ignore start -- @preserve */ [] /* v8 ignore stop -- @preserve */
    );

  const fallbackExpression =
    fallbackExpression_option ??
    defaultFallbackExpressions[format] ??
    defaultFallbackExpressions.sql!;

  // #region Validation
  let validationMap: ValidationMap = {};

  // v8 ignore else
  if (typeof validator === 'function') {
    const validationResult = validator(ruleGroup);
    if (typeof validationResult === 'boolean') {
      // v8 ignore else
      if (!validationResult) {
        // The "diagnostics" format still annotates the full tree
        // when the validator returns `false`.
        if (format !== 'diagnostics') {
          return format === 'parameterized'
            ? { sql: fallbackExpression, params: [] }
            : format === 'parameterized_named'
              ? { sql: fallbackExpression, params: {} }
              : format === 'mongodb'
                ? `{${fallbackExpression}}`
                : format === 'mongodb_query'
                  ? mongoDbFallback
                  : format === 'prisma'
                    ? prismaFallback
                    : format === 'prisma_orm'
                      ? prismaORMFallback
                      : format === 'jsonlogic'
                        ? false
                        : format === 'elasticsearch' ||
                            format === 'pinecone' ||
                            format === 'chroma' ||
                            format === 'qdrant' ||
                            format === 'weaviate'
                          ? {}
                          : format === 'drizzle' ||
                              format === 'sequelize' ||
                              format === 'tanstack_db'
                            ? undefined
                            : format === 'natural_language' &&
                                typeof optObj.nlPostProcessor === 'function'
                              ? optObj.nlPostProcessor(fallbackExpression)
                              : fallbackExpression;
        }
      }
    } else {
      validationMap = validationResult;
    }
  }

  const validatorMap: Record<string, RuleValidator> = {};
  const uniqueFields = toFlatOptionArray(fields) satisfies FullField[];
  for (const f of uniqueFields) {
    // v8 ignore else
    if (typeof f.validator === 'function') {
      validatorMap[
        f.value ?? /* v8 ignore start -- @preserve */ f.name /* v8 ignore stop -- @preserve */
      ] = f.validator as RuleValidator;
    }
  }

  const validateRule = (rule: RuleType, fieldName = rule.field) => {
    let validationResult: boolean | ValidationResult | undefined;
    let fieldValidator: RuleValidator | undefined;
    if (rule.id) {
      validationResult = validationMap[rule.id];
    }
    if (uniqueFields.length > 0) {
      const fieldArr = uniqueFields.filter(f => f.name === rule.field);
      if (fieldArr.length > 0) {
        const field = fieldArr[0];
        // v8 ignore else
        if (typeof field.validator === 'function') {
          fieldValidator = field.validator as RuleValidator;
        }
      }
    }
    // Invalidate rules referencing an unknown named parameter
    if (rule.valueSource === 'parameter' && typeof optObj.getParameters === 'function') {
      const fieldData = (getOption(fields, rule.field) ??
        getOption(fields, fieldName)) as FullField;
      const validParamNames = new Set(
        toFlatOptionArray(
          toFullOptionList(optObj.getParameters(fieldName, rule.operator, { fieldData }))
        ).map(p => stripParamPrefix(p.value, optObj.paramPrefix))
      );
      if (!validParamNames.has(stripParamPrefix(rule.value, optObj.paramPrefix))) {
        validationResult = false;
      }
    }
    // Invalidate regex rules w/ invalid patterns
    if (isRegexRuleInvalid(rule)) {
      validationResult = false;
    }
    return [validationResult, fieldValidator] as const;
  };
  // #endregion

  const finalOptions: FormatQueryFinalOptions = {
    ...optObj,
    fallbackExpression,
    fields,
    format,
    getOperators,
    getParseNumberBoolean,
    quoteFieldNamesWith,
    operatorProcessor,
    ruleProcessor,
    valueProcessor,
    validateRule,
    validationMap,
    context,
  };

  if (typeof ruleGroupProcessor_option === 'function') {
    return ruleGroupProcessor_option(ruleGroup, finalOptions);
  }

  switch (format) {
    case 'json':
    case 'json_without_ids': {
      const rg = parseNumbers ? numerifyValues(ruleGroup, finalOptions) : ruleGroup;
      if (format === 'json_without_ids') {
        return JSON.stringify(rg, (key, value) =>
          // Remove `id` and `path` keys; leave everything else unchanged.
          key === 'id' || key === 'path' ? undefined : bigIntJsonStringifyReplacer(key, value)
        );
      }
      return JSON.stringify(rg, bigIntJsonStringifyReplacer, 2);
    }

    case 'sql':
      return defaultRuleGroupProcessorSQL(ruleGroup, finalOptions);

    case 'parameterized':
    case 'parameterized_named':
      return defaultRuleGroupProcessorParameterized(ruleGroup, finalOptions);

    case 'mongodb':
      return defaultRuleGroupProcessorMongoDB(ruleGroup, finalOptions);

    case 'mongodb_query':
      return defaultRuleGroupProcessorMongoDBQuery(ruleGroup, finalOptions);

    case 'cel':
      return defaultRuleGroupProcessorCEL(ruleGroup, finalOptions);

    case 'spel':
      return defaultRuleGroupProcessorSpEL(ruleGroup, finalOptions);

    case 'jsonata':
      return defaultRuleGroupProcessorJSONata(ruleGroup, finalOptions);

    case 'jsonlogic':
      return defaultRuleGroupProcessorJsonLogic(ruleGroup, finalOptions);

    case 'elasticsearch':
      return defaultRuleGroupProcessorElasticSearch(ruleGroup, finalOptions);

    case 'natural_language':
      return defaultRuleGroupProcessorNL(ruleGroup, finalOptions);

    case 'ldap':
      return defaultRuleGroupProcessorLDAP(ruleGroup, finalOptions);

    case 'prisma':
      return defaultRuleGroupProcessorPrisma(ruleGroup, finalOptions);

    case 'prisma_orm':
      return defaultRuleGroupProcessorPrismaORM(ruleGroup, finalOptions);

    case 'drizzle':
      return defaultRuleGroupProcessorDrizzle(ruleGroup, finalOptions);

    case 'tanstack_db':
      return defaultRuleGroupProcessorTanStackDB(ruleGroup, finalOptions);

    case 'sequelize':
      return defaultRuleGroupProcessorSequelize(ruleGroup, finalOptions);

    case 'cypher':
    case 'gql':
      return defaultRuleGroupProcessorCypher(ruleGroup, finalOptions);

    case 'sparql':
      return defaultRuleGroupProcessorSPARQL(ruleGroup, finalOptions);

    case 'gremlin':
      return defaultRuleGroupProcessorGremlin(ruleGroup, finalOptions);

    case 'pinecone':
      return defaultRuleGroupProcessorPinecone(ruleGroup, finalOptions);

    case 'chroma':
      return defaultRuleGroupProcessorChroma(ruleGroup, finalOptions);

    case 'qdrant':
      return defaultRuleGroupProcessorQdrant(ruleGroup, finalOptions);

    case 'weaviate':
      return defaultRuleGroupProcessorWeaviate(ruleGroup, finalOptions);

    case 'milvus':
      return defaultRuleGroupProcessorMilvus(ruleGroup, finalOptions);

    case 'diagnostics':
      return defaultRuleGroupProcessorDiagnostics(ruleGroup, finalOptions);

    default:
      return '';
  }
}

export { formatQuery };
