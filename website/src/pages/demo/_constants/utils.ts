// oxlint-disable-next-line unicorn/prefer-node-protocol
import { Buffer } from 'buffer';
// @ts-expect-error !!raw-loader!
import fieldsCode from '!!raw-loader!@site/src/pages/demo/_constants/fields';
// @ts-expect-error !!raw-loader!
import musicalInstrumentsCode from '!!raw-loader!@site/src/pages/demo/_constants/musicalInstruments';
// @ts-expect-error !!raw-loader!
import nlPostProcessorEsCode from '!!raw-loader!@site/src/pages/demo/_constants/nlPostProcessors/es';
// @ts-expect-error !!raw-loader!
import nlPostProcessorJaCode from '!!raw-loader!@site/src/pages/demo/_constants/nlPostProcessors/ja';
// @ts-expect-error !!raw-loader!
import nlPostProcessorKoCode from '!!raw-loader!@site/src/pages/demo/_constants/nlPostProcessors/ko';
import demoStylesCSS from '!!raw-loader!@site/src/pages/demo/_styles/demo.css';
import { datetimeRuleProcessorJsonLogic } from '@react-querybuilder/datetime';
import {
  datetimeRuleProcessorCEL,
  datetimeRuleProcessorCypher,
  datetimeRuleProcessorDrizzle,
  datetimeRuleProcessorElasticSearch,
  datetimeRuleProcessorGremlin,
  datetimeRuleProcessorPinecone,
  datetimeRuleProcessorChroma,
  datetimeRuleProcessorQdrant,
  datetimeRuleProcessorWeaviate,
  datetimeRuleProcessorMilvus,
  datetimeRuleProcessorJSONata,
  datetimeRuleProcessorLDAP,
  datetimeRuleProcessorMongoDB,
  datetimeRuleProcessorMongoDBQuery,
  datetimeRuleProcessorNL,
  datetimeRuleProcessorParameterized,
  datetimeRuleProcessorPrisma,
  datetimeRuleProcessorPrismaORM,
  datetimeRuleProcessorSequelize,
  datetimeRuleProcessorSPARQL,
  datetimeRuleProcessorSpEL,
  datetimeRuleProcessorSQL,
} from '@react-querybuilder/datetime/dayjs';
import {
  expressionRuleProcessorJsonLogic,
  expressionRuleProcessorParameterized,
  expressionRuleProcessorSQL,
  expressionRuleProcessorCEL,
  expressionRuleProcessorSpEL,
  expressionRuleProcessorJSONata,
  expressionRuleProcessorCypher,
  expressionRuleProcessorDrizzle,
  expressionRuleProcessorElasticSearch,
  expressionRuleProcessorMongoDB,
  expressionRuleProcessorMongoDBQuery,
  expressionRuleProcessorNL,
  expressionRuleProcessorPrismaORM,
  expressionRuleProcessorSequelize,
  expressionRuleProcessorSPARQL,
} from '@react-querybuilder/expr';
import clsx from 'clsx';
import * as pako from 'pako';
import prettierPluginEstree from 'prettier/plugins/estree';
import * as parserPostCSS from 'prettier/plugins/postcss.js';
import * as parserTypeScript from 'prettier/plugins/typescript.js';
import * as prettier from 'prettier/standalone.js';
import type {
  ExportFormat,
  FormatQueryOptions,
  RuleGroupTypeAny,
  RuleProcessor,
} from 'react-querybuilder';
import {
  bigIntJsonParseReviver,
  bigIntJsonStringifyReplacer,
  defaultOperators,
  formatQuery,
  standardClassnames,
} from 'react-querybuilder';
import { defaultOptions, optionOrder } from './index';
import { nlLanguageConfigs } from './nlLanguageConfigs';
import type { DemoOption, DemoOptions, DemoOptionsHash, DemoState, StyleName } from './types';

type OptionsAction =
  | { type: 'all' }
  | { type: 'reset' }
  | {
      type: 'update';
      payload: {
        optionName: DemoOption;
        value: boolean;
      };
    }
  | {
      type: 'replace';
      payload: DemoOptions;
    };

export const getHashFromState = (s: DemoState) =>
  Buffer.from(pako.deflate(JSON.stringify(s, bigIntJsonStringifyReplacer))).toString('base64');

export const unzip = (b64string: string) => {
  const buff = Buffer.from(b64string, 'base64');
  const result = pako.inflate(buff, { toText: true });
  return JSON.parse(result, bigIntJsonParseReviver);
};

export const getStateFromHash = ({ s, ...hash }: DemoOptionsHash): DemoState => {
  let state: DemoState | null = null;
  if (s) {
    state = unzip(s);
  }
  const hashOptions = Object.fromEntries(
    Object.entries(hash).map(([opt, val]) => [opt, val === 'true'])
  );
  return { ...state, options: { ...state?.options, ...hashOptions } };
};

export const optionsReducer = (state: DemoOptions, action: OptionsAction): DemoOptions => {
  switch (action.type) {
    case 'reset': {
      return defaultOptions;
    }
    case 'all': {
      const allSelected: DemoOptions = { ...defaultOptions };
      for (const opt of optionOrder) {
        allSelected[opt] =
          opt !== 'disabled' &&
          opt !== 'independentCombinators' &&
          opt !== 'suppressStandardClassnames';
      }
      return allSelected;
    }
    case 'replace': {
      return action.payload;
    }
  }
  const { optionName, value } = action.payload;
  return { ...state, [optionName]: value };
};

// Cache for expensive formatting operations
const formatQueryCache = new Map();

const stringify = (o: unknown) =>
  JSON.stringify(o, bigIntJsonStringifyReplacer, 2).replaceAll(
    /\{\s*"\$bigint":\s*"(\d+)"\s*\}/gm,
    '$1n'
  );

export const getFormatQueryString = (query: RuleGroupTypeAny, options: FormatQueryOptions) => {
  const cacheKey = JSON.stringify([query, options], bigIntJsonStringifyReplacer);

  if (formatQueryCache.has(cacheKey)) {
    return formatQueryCache.get(cacheKey);
  }

  const result = formatQueryUncached(query, options);

  // Limit cache size to prevent memory leaks
  if (formatQueryCache.size > 50) {
    const firstKey = formatQueryCache.keys().next().value;
    formatQueryCache.delete(firstKey);
  }

  formatQueryCache.set(cacheKey, result);
  return result;
};

// Rename existing function
const formatQueryUncached = (query: RuleGroupTypeAny, options: FormatQueryOptions) => {
  const formatQueryResult = formatQuery(
    query,
    options.format === 'jsonata'
      ? { ...options, parseNumbers: true }
      : options.format === 'natural_language'
        ? { ...options, parseNumbers: true, getOperators: () => defaultOperators }
        : options
  );

  switch (options.format) {
    case 'json':
    case 'json_without_ids':
    case 'ldap':
    case 'mongodb':
    case 'natural_language': {
      return `\`${JSON.stringify(formatQueryResult)
        .replaceAll(String.raw`\n`, '\n')
        .replaceAll(String.raw`\"`, '"')
        .replaceAll('`', '\\`')
        .slice(1, -1)}\``;
    }
    case 'mongodb_query':
    case 'parameterized':
    case 'parameterized_named':
    case 'jsonlogic':
    case 'elasticsearch':
    case 'pinecone':
    case 'chroma':
    case 'qdrant':
    case 'weaviate':
    case 'prisma':
      return stringify(formatQueryResult);
  }

  return formatQueryResult;
};

export const datetimeRuleProcessorMap: Partial<Record<ExportFormat, RuleProcessor>> = {
  sql: datetimeRuleProcessorSQL,
  parameterized: datetimeRuleProcessorParameterized,
  parameterized_named: datetimeRuleProcessorParameterized,
  mongodb: datetimeRuleProcessorMongoDB,
  mongodb_query: datetimeRuleProcessorMongoDBQuery,
  cel: datetimeRuleProcessorCEL,
  jsonlogic: datetimeRuleProcessorJsonLogic,
  spel: datetimeRuleProcessorSpEL,
  elasticsearch: datetimeRuleProcessorElasticSearch,
  jsonata: datetimeRuleProcessorJSONata,
  natural_language: datetimeRuleProcessorNL,
  ldap: datetimeRuleProcessorLDAP,
  drizzle: datetimeRuleProcessorDrizzle,
  prisma: datetimeRuleProcessorPrisma,
  prisma_orm: datetimeRuleProcessorPrismaORM,
  sequelize: datetimeRuleProcessorSequelize,
  cypher: datetimeRuleProcessorCypher,
  gql: datetimeRuleProcessorCypher,
  sparql: datetimeRuleProcessorSPARQL,
  gremlin: datetimeRuleProcessorGremlin,
  pinecone: datetimeRuleProcessorPinecone,
  chroma: datetimeRuleProcessorChroma,
  qdrant: datetimeRuleProcessorQdrant,
  weaviate: datetimeRuleProcessorWeaviate,
  milvus: datetimeRuleProcessorMilvus,
};

// Ready-made expression processors (built-in functions). Only the formats expr
// supports are mapped; other formats fall back to the default processor.
export const expressionRuleProcessorMap: Partial<Record<ExportFormat, RuleProcessor>> = {
  sql: expressionRuleProcessorSQL,
  parameterized: expressionRuleProcessorParameterized,
  parameterized_named: expressionRuleProcessorParameterized,
  jsonlogic: expressionRuleProcessorJsonLogic,
  cel: expressionRuleProcessorCEL,
  spel: expressionRuleProcessorSpEL,
  jsonata: expressionRuleProcessorJSONata,
  mongodb: expressionRuleProcessorMongoDB,
  mongodb_query: expressionRuleProcessorMongoDBQuery,
  elasticsearch: expressionRuleProcessorElasticSearch,
  natural_language: expressionRuleProcessorNL,
  drizzle: expressionRuleProcessorDrizzle,
  prisma_orm: expressionRuleProcessorPrismaORM,
  sequelize: expressionRuleProcessorSequelize,
  cypher: expressionRuleProcessorCypher,
  gql: expressionRuleProcessorCypher,
  sparql: expressionRuleProcessorSPARQL,
};

const nlPostProcessorSources = new Map<unknown, string>([
  [nlLanguageConfigs.es.nlPostProcessor, nlPostProcessorEsCode],
  [nlLanguageConfigs.ja.nlPostProcessor, nlPostProcessorJaCode],
  [nlLanguageConfigs.ko.nlPostProcessor, nlPostProcessorKoCode],
]);

export const getExportCall = async (
  {
    format,
    parseNumbers,
    preset,
    placeholderValueName,
    wordOrder,
    operatorMap,
    translations,
    nlPostProcessor,
  }: FormatQueryOptions,
  { validateQuery }: Pick<DemoOptions, 'validateQuery'>
) => {
  const rqbImports = ['formatQuery'];
  if (format === 'natural_language') {
    rqbImports.push('defaultOperators');
  }
  const fqOpts: FormatQueryOptions = { format };

  if (
    (format === 'sql' || format === 'parameterized' || format === 'parameterized_named') &&
    preset !== 'ansi'
  ) {
    fqOpts.preset = preset;
  }

  if (parseNumbers || format === 'jsonata') {
    fqOpts.parseNumbers = true;
  }

  if (placeholderValueName !== undefined) {
    fqOpts.placeholderValueName = placeholderValueName;
  }

  let optionsString: string;
  // Inline the post-processor source so the snippet is self-contained
  const nlPostProcessorCode =
    format === 'natural_language' && nlPostProcessor
      ? `${(nlPostProcessorSources.get(nlPostProcessor) ?? '').replaceAll(/^export /gmu, '')}\n`
      : '';

  if (format === 'natural_language') {
    const parts: string[] = [`format: '${format}'`];
    if (parseNumbers) parts.push('parseNumbers: true');
    if (placeholderValueName !== undefined) {
      parts.push(`placeholderValueName: '${placeholderValueName}'`);
    }
    parts.push('fields');
    parts.push('getOperators: () => defaultOperators');
    if (wordOrder) parts.push(`wordOrder: '${wordOrder}'`);
    if (operatorMap) parts.push(`operatorMap: ${JSON.stringify(operatorMap)}`);
    if (translations) parts.push(`translations: ${JSON.stringify(translations)}`);
    if (nlPostProcessor) parts.push('nlPostProcessor');
    optionsString = `{ ${parts.join(', ')} }`;
  } else {
    if (Object.keys(fqOpts).length > 1 || validateQuery) {
      const parts = Object.entries(fqOpts)
        .filter(([k]) => k !== 'format')
        .map(([k, v]) => `${k}: ${JSON.stringify(v)}`);
      if (validateQuery) parts.push('fields');
      optionsString = `{ format: '${format}'${parts.length ? `, ${parts.join(', ')}` : ''} }`;
    } else {
      optionsString = `'${format}'`;
    }
  }

  return prettier.format(
    `import { ${rqbImports.join(', ')} } from 'react-querybuilder';
${validateQuery || format === 'natural_language' ? `import { fields } from './fields';\n` : ''}${nlPostProcessorCode}
formatQuery(query, ${optionsString})`,
    {
      filepath: 'exportCall.ts',
      plugins: [parserTypeScript, prettierPluginEstree],
      singleQuote: true,
    }
  );
};

export const getExportDisplayLanguage = (format: ExportFormat) => {
  switch (format) {
    case 'sql':
    case 'cel':
    case 'spel':
    case 'jsonata':
    case 'cypher':
    case 'gql':
    case 'sparql':
    case 'gremlin':
      return format;

    case 'mongodb_query':
      return 'mongodb';

    case 'json':
    case 'json_without_ids':
    case 'ldap':
    case 'mongodb':
    case 'natural_language':
      return 'js';
  }

  return 'json';
};

const getCompatWrapper = (style?: StyleName): [string, string, string] => {
  switch (style) {
    case 'antd': {
      return [
        `import { QueryBuilderAntD } from '@react-querybuilder/antd';`,
        '<QueryBuilderAntD>',
        '</QueryBuilderAntD>',
      ];
    }
    case 'bootstrap':
      return [
        `import { QueryBuilderBootstrap } from '@react-querybuilder/bootstrap';
import 'bootstrap-icons/font/bootstrap-icons.scss';
import 'bootstrap/scss/bootstrap.scss';`,
        '<QueryBuilderBootstrap>',
        '</QueryBuilderBootstrap>',
      ];
    case 'bulma':
      return [
        `import { QueryBuilderBulma } from '@react-querybuilder/bulma';
import 'bulma/bulma.sass';`,
        '<QueryBuilderBulma>',
        '</QueryBuilderBulma>',
      ];
    case 'chakra':
      return [
        `import { QueryBuilderChakra } from '@react-querybuilder/chakra';
import { ChakraProvider, extendTheme } from '@chakra-ui/react';

const chakraTheme = extendTheme();`,
        '<ChakraProvider theme={chakraTheme}>\n<QueryBuilderChakra>',
        '</QueryBuilderChakra>\n</ChakraProvider>',
      ];
    case 'fluent':
      return [
        `import { QueryBuilderFluent } from '@react-querybuilder/fluent';
import { FluentProvider, webLightTheme } from '@fluentui/react-components';`,
        '<FluentProvider theme={webLightTheme}>\n<QueryBuilderFluent>',
        '</QueryBuilderFluent>\n</FluentProvider>',
      ];
    case 'material':
      return [
        `import { createTheme, ThemeProvider } from '@mui/material/styles';
import { QueryBuilderMaterial } from '@react-querybuilder/material';

const muiTheme = createTheme();
`,
        '<ThemeProvider theme={muiTheme}>\n<QueryBuilderMaterial>',
        '</QueryBuilderMaterial>\n</ThemeProvider>',
      ];
    case 'mantine':
      return [
        `import { MantineProvider } from '@mantine/core';
import { QueryBuilderMantine } from '@react-querybuilder/mantine';
import '@mantine/core/styles.css';`,
        '<MantineProvider>\n<QueryBuilderMantine>',
        '</QueryBuilderMantine>\n</MantineProvider>',
      ];
    case 'tremor':
      return [
        `import { QueryBuilderTremor } from '@react-querybuilder/tremor';`,
        '<QueryBuilderTremor>',
        '</QueryBuilderTremor>',
      ];
    case 'prime':
      return [
        `import { QueryBuilderPrime } from '@react-querybuilder/prime';
import 'primeicons/primeicons.css';`,
        '<QueryBuilderPrime>',
        '</QueryBuilderPrime>',
      ];
  }
  return ['', '', ''];
};

export const getCodeString = (
  options: DemoOptions,
  style?: StyleName,
  styleLanguage: 'css' | 'scss' = 'scss'
) => {
  const queryType = `RuleGroupType${options.independentCombinators ? 'IC' : ''}`;
  const dndIndent = options.enableDragAndDrop ? '  ' : '';
  const styleIndent = style && style !== 'default' ? '  ' : '';
  const [styleImport, styleWrapperPrefix, styleWrapperSuffix] = getCompatWrapper(style);

  const getPropText = (prop: keyof DemoOptions) =>
    prop === 'autoSelectField' ||
    prop === 'autoSelectOperator' ||
    prop === 'autoSelectValue' ||
    prop === 'resetOnFieldChange'
      ? options[prop]
        ? ''
        : `${prop}={false}`
      : prop === 'parseNumbers'
        ? options[prop]
          ? `${prop}="strict-limited"`
          : ''
        : options[prop]
          ? prop
          : '';

  const props = [
    'fields={fields}',
    'query={query}',
    'onQueryChange={setQuery}',
    getPropText('addRuleToNewGroups'),
    getPropText('autoSelectField'),
    getPropText('autoSelectOperator'),
    getPropText('autoSelectValue'),
    getPropText('debugMode'),
    getPropText('disabled'),
    options.inferOperators ? 'inferOperators={{ labels: true }}' : '',
    getPropText('listsAsArrays'),
    getPropText('parseNumbers'),
    getPropText('resetOnFieldChange'),
    getPropText('resetOnOperatorChange'),
    getPropText('showCloneButtons'),
    getPropText('showUngroupButtons'),
    getPropText('showCombinatorsBetweenRules'),
    getPropText('showLockButtons'),
    getPropText('showNotToggle'),
    getPropText('showShiftActions'),
    getPropText('showUndoRedo'),
    getPropText('suppressStandardClassnames'),
    options.validateQuery ? 'validator={defaultValidator}' : '',
    options.enableExpressions
      ? `getValueSources={(field) => { const configured = fields.find((f) => f.name === field)?.valueSources; const base = Array.isArray(configured) && configured.length > 0 ? configured : ['value']; return base.includes('expression') ? base : [...base, 'expression']; }}`
      : '',
    options.showBranches || options.justifiedLayout || options.responsiveLayout
      ? `controlClassnames={{ queryBuilder: '${clsx({
          [standardClassnames.branches]: options.showBranches,
          [standardClassnames.justified]: options.justifiedLayout,
          [standardClassnames.responsive]: options.responsiveLayout,
        })}' }}`
      : '',
  ]
    .filter(Boolean)
    .map(opt => `\n      ${dndIndent}${styleIndent}${opt}`)
    .join('');

  const rawCode = `import { useState } from 'react';
${
  options.enableDragAndDrop
    ? `import { combine } from '@atlaskit/pragmatic-drag-and-drop/combine';
import { draggable, dropTargetForElements, monitorForElements } from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
import { QueryBuilderDnD } from '@react-querybuilder/dnd';
import { createPragmaticDndAdapter } from '@react-querybuilder/dnd/pragmatic-dnd';
`
    : ''
}import type { ${queryType} } from 'react-querybuilder';
import {${
    options.validateQuery ? 'defaultValidator, ' : ''
  } QueryBuilder } from 'react-querybuilder';
import { fields } from './fields';
import 'react-querybuilder/dist/query-builder.${styleLanguage}';
import './styles.${styleLanguage}';${styleImport ? `\n${styleImport}` : ''}${
    options.useDateTimePackage
      ? `\nimport { QueryBuilderDateTime } from '@react-querybuilder/datetime/ui';`
      : ''
  }${
    options.showUndoRedo
      ? `\nimport { QueryBuilderHistory } from 'react-querybuilder/history';`
      : ''
  }${
    options.enableExpressions
      ? `\nimport { QueryBuilderExpressions } from '@react-querybuilder/expr/ui';`
      : ''
  }
${
  options.enableDragAndDrop
    ? `
const dnd = createPragmaticDndAdapter({ draggable, dropTargetForElements, monitorForElements, combine });
`
    : ''
}const initialQuery: ${queryType} = {${
    options.independentCombinators ? '' : ` combinator: 'and',`
  } rules: [] };

export const App = () => {
  const [query, setQuery] = useState(initialQuery);

  return (${options.enableDragAndDrop ? '<QueryBuilderDnD dnd={dnd}>' : ''}${styleWrapperPrefix}${
    options.useDateTimePackage ? '<QueryBuilderDateTime>' : ''
  }${options.showUndoRedo ? '<QueryBuilderHistory>' : ''}${
    options.enableExpressions ? '<QueryBuilderExpressions allowFunctionsOnLHS>' : ''
  }<QueryBuilder ${props} />${
    options.enableExpressions ? '</QueryBuilderExpressions>' : ''
  }${options.showUndoRedo ? '</QueryBuilderHistory>' : ''}${
    options.useDateTimePackage ? '</QueryBuilderDateTime>' : ''
  }${styleWrapperSuffix}${options.enableDragAndDrop ? '</QueryBuilderDnD>' : ''}
  );
}`;

  return prettier.format(rawCode, {
    filepath: 'App.tsx',
    plugins: [parserTypeScript, prettierPluginEstree],
    singleQuote: true,
  });
};

export const extraStyles = () =>
  prettier.format(demoStylesCSS, {
    filepath: 'styles.css',
    plugins: [parserPostCSS],
    printWidth: 100,
  });

export const fieldsTsString = prettier.format(fieldsCode, {
  filepath: 'fields.ts',
  plugins: [parserTypeScript, prettierPluginEstree],
  singleQuote: true,
});

export const musicalInstrumentsTsString = prettier.format(musicalInstrumentsCode, {
  filepath: 'musicalInstrumentsCode.ts',
  plugins: [parserTypeScript, prettierPluginEstree],
  singleQuote: true,
});
