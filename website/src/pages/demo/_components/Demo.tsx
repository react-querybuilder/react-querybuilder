import { combine } from '@atlaskit/pragmatic-drag-and-drop/combine';
import {
  draggable,
  dropTargetForElements,
  monitorForElements,
} from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
import Link from '@docusaurus/Link';
import { useLocation } from '@docusaurus/router';
// TODO: Find out why this is necessary
import type { TabItemProps, TabsProps } from '@docusaurus/theme-common/lib/internal';
import { QueryBuilderDateTime } from '@react-querybuilder/datetime/ui';
import { QueryBuilderDnD } from '@react-querybuilder/dnd';
import { createPragmaticDndAdapter } from '@react-querybuilder/dnd/pragmatic-dnd';
import {
  expressionParserCEL,
  expressionParserJSONata,
  expressionParserJsonLogic,
  expressionParserMongoDB,
  expressionParserSpEL,
  expressionParserSQL,
} from '@react-querybuilder/expr';
import { QueryBuilderExpressions } from '@react-querybuilder/expr/ui';
import CodeBlock from '@theme/CodeBlock';
import Details from '@theme/Details';
import TabItem from '@theme/TabItem';
import Tabs from '@theme/Tabs';
import { clsx } from 'clsx';
import queryString from 'query-string';
import type { KeyboardEvent } from 'react';
import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type {
  ExportFormat,
  FormatQueryOptions,
  RuleGroupType,
  RuleGroupTypeIC,
  SQLPreset,
  ValueSources,
} from 'react-querybuilder';
import {
  convertToIC,
  defaultPlaceholderValueName,
  defaultValidator,
  formatQuery,
  QueryBuilder,
  standardClassnames,
} from 'react-querybuilder';
import { QueryBuilderHistory } from 'react-querybuilder/history';
import rqbPkgJson from 'react-querybuilder/package.json';
import { parseCEL } from 'react-querybuilder/parseCEL';
import { parseCypher } from 'react-querybuilder/parseCypher';
import { parseGremlin } from 'react-querybuilder/parseGremlin';
import { parseJSONata } from 'react-querybuilder/parseJSONata';
import { parseJsonLogic } from 'react-querybuilder/parseJsonLogic';
import { parseMongoDB } from 'react-querybuilder/parseMongoDB';
import { parseSPARQL } from 'react-querybuilder/parseSPARQL';
import { parseSpEL } from 'react-querybuilder/parseSpEL';
import { parseSQL } from 'react-querybuilder/parseSQL';
import {
  initialQuery as defaultInitialQuery,
  initialQueryIC as defaultInitialQueryIC,
  defaultOptions,
  demoDefaultOverrides,
  formatMap,
  optionOrderByLabel,
  optionsMetadata,
  peerDependencies,
} from '../_constants';
import { fields } from '../_constants/fields';
import type { NLLanguageCode } from '../_constants/nlLanguageConfigs';
import { nlLanguageCodes, nlLanguageConfigs } from '../_constants/nlLanguageConfigs';
import type { CommonRQBProps, StyleName } from '../_constants/types';
import {
  datetimeRuleProcessorMap,
  expressionRuleProcessorMap,
  extraStyles,
  fieldsTsString,
  getCodeString,
  getExportCall,
  getExportDisplayLanguage,
  getFormatQueryString,
  getHashFromState,
  getStateFromHash,
  musicalInstrumentsTsString,
  optionsReducer,
} from '../_constants/utils';
import styles from './Demo.module.css';
import { demoAboutId } from './DemoAbout';
import ImportTab from './ImportTab';
import Nav from './Nav';
import { ThemeBuilder } from './ThemeBuilder';
declare module '@theme/TabItem' {
  // oxlint-disable-next-line no-shadow
  export default function TabItem(props: TabItemProps): React.JSX.Element;
}
declare module '@theme/Tabs' {
  // oxlint-disable-next-line no-shadow
  export default function Tabs(props: TabsProps): React.JSX.Element;
}

const { version: rqbVersion } = rqbPkgJson;

const dnd = createPragmaticDndAdapter({
  draggable,
  dropTargetForElements,
  monitorForElements,
  combine,
});

const infoChar = 'ⓘ';

// const getDocsPreferredVersionDefault = () => localStorage.getItem('docs-preferred-version-default');

// Initialize options from URL hash
const initialStateFromHash = getStateFromHash(queryString.parse(location.hash));
const initialOptionsFromHash = initialStateFromHash.options;
const initialQuery = initialStateFromHash.query ?? defaultInitialQuery;
const initialQueryIC = initialStateFromHash.queryIC ?? defaultInitialQueryIC;

const initialSQL = `SELECT *\n  FROM my_table\n WHERE ${formatQuery(initialQuery, 'sql')};`;
const initialMongoDB = JSON.stringify(
  { firstName: { $regex: '^Stev' }, age: { $gt: 28 } },
  null,
  2
);
const initialSpEL = `firstName matches "^Stev" && age > 28`;
const initialCEL = `firstName.startsWith("Stev") && age > 28`;
const initialJSONata = `$contains(firstName, "Stev") and age > 28`;
const initialJsonLogic = JSON.stringify(formatQuery(initialQuery, 'jsonlogic'), null, 2);
const initialCypher = `firstName STARTS WITH 'Stev' AND age > 28`;
const initialSPARQL = `CONTAINS(firstName, "Stev") && age > 28`;
const initialGremlin = `.has('firstName', TextP.startingWith('Stev')).has('age', P.gt(28))`;

interface DemoProps {
  variant?: StyleName;
  queryWrapper?: React.ComponentType<{ children: React.ReactNode; useDateTimePackage?: boolean }>;
}

const notesSQL = (enableExpressions: boolean) => (
  <>
    <em>
      SQL can either be the full <code>SELECT</code> statement or the <code>WHERE</code> clause by
      itself. Trailing semicolon is optional.
    </em>
    <br />
    <em>
      In this demo, <code>parseParameters</code> is always <code>true</code>, so parameter
      placeholders are parsed into rules with <code>valueSource: 'parameter'</code>.
    </em>
    <CodeBlock language="ts">
      {enableExpressions
        ? `import { parseSQL } from 'react-querybuilder/parseSQL';
import { expressionParserSQL } from '@react-querybuilder/expr';

const query = parseSQL(sql, { getExpression: expressionParserSQL, parseParameters: true });`
        : `import { parseSQL } from 'react-querybuilder/parseSQL';

const query = parseSQL(sql, { parseParameters: true });`}
    </CodeBlock>
  </>
);
const notesMongoDB = (enableExpressions: boolean) => (
  <>
    <em>
      Input must conform to the <a href="https://www.json.org/">JSON specification</a>. MongoDB
      queries support an extended JSON format, so you may need to pre-parse query strings with a
      library like{' '}
      <a href="https://www.npmjs.com/package/mongodb-query-parser">
        <code>mongodb-query-parser</code>
      </a>
      before submitting them here or passing them to <code>parseMongoDB</code>.
    </em>
    {enableExpressions && (
      <CodeBlock language="ts">
        {`import { parseMongoDB } from 'react-querybuilder/parseMongoDB';
import { expressionParserMongoDB } from '@react-querybuilder/expr';

const query = parseMongoDB(mongoDB, { getExpression: expressionParserMongoDB });`}
      </CodeBlock>
    )}
  </>
);
const notesSpEL = (enableExpressions: boolean) =>
  enableExpressions ? (
    <>
      <em>
        Only arithmetic expressions (<code>+</code>, <code>-</code>, <code>*</code>, <code>/</code>,{' '}
        <code>%</code>) are parsed into expression trees. Function/method calls like{' '}
        <code>T(java.lang.Math).abs(...)</code> or <code>name.toUpperCase()</code> cannot be
        inverted and are dropped.
      </em>
      <CodeBlock language="ts">
        {`import { parseSpEL } from 'react-querybuilder/parseSpEL';
import { expressionParserSpEL } from '@react-querybuilder/expr';

const query = parseSpEL(spel, { getExpression: expressionParserSpEL });`}
      </CodeBlock>
    </>
  ) : (
    ''
  );
const notesCEL = (enableExpressions: boolean) =>
  enableExpressions ? (
    <CodeBlock language="ts">
      {`import { parseCEL } from 'react-querybuilder/parseCEL';
import { expressionParserCEL } from '@react-querybuilder/expr';

const query = parseCEL(cel, { getExpression: expressionParserCEL });`}
    </CodeBlock>
  ) : (
    ''
  );
const notesJSONata = (enableExpressions: boolean) =>
  enableExpressions ? (
    <CodeBlock language="ts">
      {`import { parseJSONata } from 'react-querybuilder/parseJSONata';
import { expressionParserJSONata } from '@react-querybuilder/expr';

const query = parseJSONata(jsonata, { getExpression: expressionParserJSONata });`}
    </CodeBlock>
  ) : (
    ''
  );
const notesCypher = (
  <em>
    Cypher can be a full <code>MATCH...WHERE</code> query or the <code>WHERE</code> clause by
    itself.
  </em>
);
const notesSPARQL = (
  <em>
    SPARQL can be a full <code>SELECT...WHERE</code> query or the <code>FILTER</code> expression by
    itself.
  </em>
);
const notesGremlin = (
  <em>
    Gremlin input should be the traversal steps (e.g. <code>.has(...)</code> chains).
  </em>
);
const notesJsonLogic = (enableExpressions: boolean) => (
  <>
    <em>
      Only strings that evaluate to JavaScript objects when processed with <code>JSON.parse</code>{' '}
      will translate into queries.
    </em>
    {enableExpressions && (
      <CodeBlock language="ts">
        {`import { parseJsonLogic } from 'react-querybuilder/parseJsonLogic';
import { expressionParserJsonLogic } from '@react-querybuilder/expr';

const query = parseJsonLogic(jsonLogic, { getExpression: expressionParserJsonLogic });`}
      </CodeBlock>
    )}
  </>
);

const defaultQueryWrapper = (props: {
  children: React.ReactNode;
  useDateTimePackage?: boolean;
}) => <>{props.children}</>;

// Wraps the live query builder with the date/time context provider (which supplies the
// relative-capable value editor) when the "Use date/time package" option is enabled.
const DateTimeWrapper = ({ enabled, children }: { enabled?: boolean; children: React.ReactNode }) =>
  enabled ? <QueryBuilderDateTime>{children}</QueryBuilderDateTime> : <>{children}</>;

// Wraps the live query builder with the expressions context provider (overriding the field
// selector and value editor to host arithmetic/function expressions) when the "Enable
// expressions" option is on. Nested inside DateTimeWrapper so non-expression rules still
// inherit the date/time editors when both options are active.
const ExpressionsWrapper = ({
  enabled,
  children,
}: {
  enabled?: boolean;
  children: React.ReactNode;
}) =>
  enabled ? (
    <QueryBuilderExpressions allowFunctionsOnLHS>{children}</QueryBuilderExpressions>
  ) : (
    <>{children}</>
  );

// With expressions enabled, every field also accepts the `expression` value source (appended
// to its own configured sources) so the right-hand side can hold an expression tree.
const getExpressionValueSources = (field: string): ValueSources => {
  const configured = fields.find(f => f.name === field)?.valueSources;
  const base: ValueSources =
    Array.isArray(configured) && configured.length > 0 ? (configured as ValueSources) : ['value'];
  return base.includes('expression') ? base : [...base, 'expression'];
};

const inferOperatorsOptions = { labels: true } as const;

const ExportInfoLinks = ({ format }: { format: ExportFormat }) => {
  const [_0, _1, formatInfo, exportDocsAnchorName] = formatMap.find(([fmt]) => fmt === format)!;
  return (
    <>
      <Link href={`/docs/utils/export#${exportDocsAnchorName}`}>Documentation</Link>
      <Link href={formatInfo}>Format info</Link>
    </>
  );
};

const dependenciesSummary = <summary>Dependencies</summary>;
const stylesSummary = <summary>Styles</summary>;
const otherFilesSummary = <summary>Other files</summary>;

export default function Demo({
  variant = 'default',
  queryWrapper: QueryWrapper = defaultQueryWrapper,
}: DemoProps) {
  // const docsPreferredVersionDefault = useRef(getDocsPreferredVersionDefault());
  const siteLocation = useLocation();
  const [query, setQuery] = useState(initialQuery);
  const [queryIC, setQueryIC] = useState(initialQueryIC);
  const [format, setFormat] = useState<ExportFormat>(
    (queryString.parse(siteLocation.search).exportFormat as ExportFormat) || 'json_without_ids'
  );
  const [sqlDialect, setSQLDialect] = useState<SQLPreset>('ansi');
  const [options, setOptions] = useReducer(optionsReducer, {
    ...defaultOptions,
    ...initialOptionsFromHash,
  });
  const [parseNumbersInExport, setParseNumbersInExport] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [nlLanguage, setNLLanguage] = useState<NLLanguageCode>('en');
  const [sql, setSQL] = useState(initialSQL);
  const [sqlParseError, setSQLParseError] = useState('');
  const [mongoDB, setMongoDB] = useState(initialMongoDB);
  const [mongoDbParseError, setMongoDbParseError] = useState('');
  const [jsonLogic, setJsonLogic] = useState(initialJsonLogic);
  const [jsonLogicParseError, setJsonLogicParseError] = useState('');
  const [spel, setSpEL] = useState(initialSpEL);
  const [spelParseError, setSpELParseError] = useState('');
  const [cel, setCEL] = useState(initialCEL);
  const [celParseError, setCELParseError] = useState('');
  const [jsonata, setJSONata] = useState(initialJSONata);
  const [jsonataParseError, setJSONataParseError] = useState('');
  const [cypher, setCypher] = useState(initialCypher);
  const [cypherParseError, setCypherParseError] = useState('');
  const [sparql, setSPARQL] = useState(initialSPARQL);
  const [sparqlParseError, setSPARQLParseError] = useState('');
  const [gremlin, setGremlin] = useState(initialGremlin);
  const [gremlinParseError, setGremlinParseError] = useState('');

  const [exportCall, setExportCall] = useState('');
  const [codeStringState, setCodeStringState] = useState('');
  const [extraStylesState, setExtraStylesState] = useState('');
  const [fieldsTsStringState, setFieldsTsStringState] = useState('');
  const [musicalInstrumentsTsStringState, setMusicalInstrumentsTsStringState] = useState('');

  const permalinkHash = useMemo(() => `#${queryString.stringify(options)}`, [options]);

  useEffect(() => {
    Promise.all([extraStyles(), fieldsTsString, musicalInstrumentsTsString]).then(
      ([es, fs, ms]) => {
        setExtraStylesState(es);
        setFieldsTsStringState(fs);
        setMusicalInstrumentsTsStringState(ms);
        return;
      }
    );
  }, []);

  useEffect(() => {
    getCodeString(options, variant, 'css').then(cs => setCodeStringState(cs));
  }, [options, variant]);

  const nlConfig = nlLanguageConfigs[nlLanguage];

  useEffect(() => {
    getExportCall(
      {
        format,
        parseNumbers: parseNumbersInExport,
        preset: sqlDialect,
        ...(options.autoSelectValue ? null : { placeholderValueName: defaultPlaceholderValueName }),
        ...(format === 'natural_language' && nlConfig),
      },
      { validateQuery: options.validateQuery }
    ).then(ec => setExportCall(ec));
  }, [
    format,
    nlConfig,
    options.autoSelectValue,
    options.validateQuery,
    parseNumbersInExport,
    sqlDialect,
  ]);

  const optionsInfo = useMemo(
    () =>
      optionOrderByLabel.map(opt =>
        Object.assign({}, optionsMetadata[opt], {
          name: opt,
          default: defaultOptions[opt],
          checked: options[opt],
          setter: (v: boolean) =>
            setOptions({
              type: 'update',
              payload: { optionName: opt, value: v },
            }),
        })
      ),
    [options]
  );

  const baseFormatOptions = useMemo(
    () => ({
      format,
      parseNumbers: parseNumbersInExport,
      preset: sqlDialect,
      ...(options.autoSelectValue ? null : { placeholderValueName: defaultPlaceholderValueName }),
    }),
    [format, parseNumbersInExport, sqlDialect, options.autoSelectValue]
  );

  const formatOptions = useMemo(
    (): FormatQueryOptions => ({
      ...baseFormatOptions,
      fields:
        options.validateQuery || format === 'natural_language' || options.useDateTimePackage
          ? fields
          : undefined,
      ...(options.useDateTimePackage ? { ruleProcessor: datetimeRuleProcessorMap[format] } : null),
      // Expressions win the single ruleProcessor slot for the formats they support; other
      // formats keep the date/time (or default) processor.
      ...(options.enableExpressions && expressionRuleProcessorMap[format]
        ? { ruleProcessor: expressionRuleProcessorMap[format] }
        : null),
      ...(format === 'natural_language' && nlConfig),
    }),
    [
      baseFormatOptions,
      options.validateQuery,
      options.useDateTimePackage,
      options.enableExpressions,
      format,
      nlConfig,
    ]
  );

  const timerRG = useRef(setTimeout(() => {}));
  const timerRGIC = useRef(setTimeout(() => {}));
  const onQueryChangeRG = useCallback((newQuery: RuleGroupType) => {
    clearTimeout(timerRG.current);
    timerRG.current = setTimeout(() => {
      setQuery(newQuery);
    }, 300);
  }, []);
  const onQueryChangeRGIC = useCallback((newQuery: RuleGroupTypeIC) => {
    clearTimeout(timerRGIC.current);
    timerRGIC.current = setTimeout(() => {
      setQueryIC(newQuery);
    }, 300);
  }, []);

  const q = useMemo(
    () => (options.independentCombinators ? queryIC : query),
    [options.independentCombinators, queryIC, query]
  );

  const formatString = useMemo(
    () =>
      queryString.parse(siteLocation.search).outputMode === 'export'
        ? getFormatQueryString(q, formatOptions)
        : '',
    [q, formatOptions, siteLocation.search]
  );

  const getExportTabAttributes = useCallback(
    (fmt: ExportFormat, others: ExportFormat[] = []) => {
      let func = () => setFormat(fmt);
      if (others.length > 0) {
        func = () => {
          if (format === fmt || others.includes(format)) {
            return;
          }
          setFormat(fmt);
        };
      }
      return {
        onMouseUp: func,
        onKeyUp: (e: KeyboardEvent<HTMLLIElement>) => {
          if (e.key === 'Enter') {
            func();
          }
        },
      };
    },
    [format]
  );

  const exportPresentation = useMemo(
    () => (
      <>
        <h4>Call</h4>
        <CodeBlock language="typescript">{exportCall}</CodeBlock>
        <h4>Return</h4>
        <CodeBlock language={getExportDisplayLanguage(format)} className={styles.wsPreWrap}>
          {formatString}
        </CodeBlock>
      </>
    ),
    [exportCall, format, formatString]
  );

  const parseNumbersOption = (
    <>
      <span>&nbsp;</span>
      <div className={styles.demoOption}>
        <label title="Parse numbers">
          <input
            type="checkbox"
            disabled={options.disabled}
            checked={parseNumbersInExport}
            onChange={e => !options.disabled && setParseNumbersInExport(e.target.checked)}
          />
          {` Parse numbers `}
          <Link
            href="/docs/utils/export#parse-numbers"
            title="Click for documentation"
            style={{ textDecoration: 'none' }}>
            {infoChar}
          </Link>
        </label>
      </div>
    </>
  );

  const packageNames = useMemo(
    () => [
      'react-querybuilder',
      ...(options.enableDragAndDrop
        ? ['@react-querybuilder/dnd', '@atlaskit/pragmatic-drag-and-drop']
        : []),
      ...(options.useDateTimePackage ? ['@react-querybuilder/datetime'] : []),
      ...(options.enableExpressions ? ['@react-querybuilder/expr'] : []),
      ...(variant === 'default'
        ? []
        : [`@react-querybuilder/${variant}`, ...peerDependencies[variant]]),
    ],
    [options.enableDragAndDrop, options.useDateTimePackage, options.enableExpressions, variant]
  );

  const loadFromSQL = useCallback(() => {
    try {
      const exprOpt = options.enableExpressions
        ? { getExpression: expressionParserSQL, parseParameters: true }
        : { parseParameters: true };
      const qLocal = parseSQL(sql, exprOpt);
      const qIC = parseSQL(sql, { independentCombinators: true, ...exprOpt });
      setQuery(qLocal);
      setQueryIC(qIC);
      setSQLParseError('');
    } catch (err) {
      setSQLParseError((err as Error).message);
    }
  }, [sql, options.enableExpressions]);
  const loadFromMongoDB = useCallback(() => {
    try {
      const exprOpt = options.enableExpressions ? { getExpression: expressionParserMongoDB } : {};
      const qLocal = parseMongoDB(mongoDB, exprOpt);
      const qIC = convertToIC(qLocal);
      setQuery(qLocal);
      setQueryIC(qIC);
      setMongoDbParseError('');
    } catch (err) {
      setMongoDbParseError((err as Error).message);
    }
  }, [mongoDB, options.enableExpressions]);
  const loadFromJsonLogic = useCallback(() => {
    try {
      const exprOpt = options.enableExpressions ? { getExpression: expressionParserJsonLogic } : {};
      const qLocal = parseJsonLogic(jsonLogic, exprOpt);
      const qIC = convertToIC(qLocal);
      setQuery(qLocal);
      setQueryIC(qIC);
      setJsonLogicParseError('');
    } catch (err) {
      setJsonLogicParseError((err as Error).message);
    }
  }, [jsonLogic, options.enableExpressions]);
  const loadFromSpEL = useCallback(() => {
    try {
      const exprOpt = options.enableExpressions ? { getExpression: expressionParserSpEL } : {};
      const qLocal = parseSpEL(spel, exprOpt);
      const qIC = parseSpEL(spel, { ...exprOpt, independentCombinators: true });
      setQuery(qLocal);
      setQueryIC(qIC);
      setSpELParseError('');
    } catch (err) {
      setSpELParseError((err as Error).message);
    }
  }, [spel, options.enableExpressions]);
  const loadFromCEL = useCallback(() => {
    try {
      const exprOpt = options.enableExpressions ? { getExpression: expressionParserCEL } : {};
      const qLocal = parseCEL(cel, exprOpt);
      const qIC = parseCEL(cel, { ...exprOpt, independentCombinators: true });
      setQuery(qLocal);
      setQueryIC(qIC);
      setCELParseError('');
    } catch (err) {
      setCELParseError((err as Error).message);
    }
  }, [cel, options.enableExpressions]);
  const loadFromJSONata = useCallback(() => {
    try {
      const exprOpt = options.enableExpressions ? { getExpression: expressionParserJSONata } : {};
      const qLocal = parseJSONata(jsonata, exprOpt);
      const qIC = parseJSONata(jsonata, { ...exprOpt, independentCombinators: true });
      setQuery(qLocal);
      setQueryIC(qIC);
      setJSONataParseError('');
    } catch (err) {
      setJSONataParseError((err as Error).message);
    }
  }, [jsonata, options.enableExpressions]);
  const loadFromCypher = useCallback(() => {
    try {
      const qLocal = parseCypher(cypher);
      const qIC = parseCypher(cypher, { independentCombinators: true });
      setQuery(qLocal);
      setQueryIC(qIC);
      setCypherParseError('');
    } catch (err) {
      setCypherParseError((err as Error).message);
    }
  }, [cypher]);
  const loadFromSPARQL = useCallback(() => {
    try {
      const qLocal = parseSPARQL(sparql);
      const qIC = parseSPARQL(sparql, { independentCombinators: true });
      setQuery(qLocal);
      setQueryIC(qIC);
      setSPARQLParseError('');
    } catch (err) {
      setSPARQLParseError((err as Error).message);
    }
  }, [sparql]);
  const loadFromGremlin = useCallback(() => {
    try {
      const qLocal = parseGremlin(gremlin);
      const qIC = convertToIC(qLocal);
      setQuery(qLocal);
      setQueryIC(qIC);
      setGremlinParseError('');
    } catch (err) {
      setGremlinParseError((err as Error).message);
    }
  }, [gremlin]);

  const _getPermalinkUncompressed = () =>
    `${location.origin}${siteLocation.pathname}${permalinkHash}`;

  const getCompressedState = () =>
    encodeURIComponent(
      getHashFromState({
        query,
        queryIC,
        options,
        style: variant,
      })
    );

  const commonRQBProps = useMemo((): CommonRQBProps => {
    const { independentCombinators: _ic, ...opts } = options;
    return {
      fields,
      ...opts,
      validator: opts.validateQuery ? defaultValidator : undefined,
      parseNumbers: opts.parseNumbers ? 'strict-limited' : false,
      getValueSources: options.enableExpressions ? getExpressionValueSources : undefined,
      inferOperators: opts.inferOperators ? inferOperatorsOptions : false,
    };
  }, [options]);

  const qbWrapperId = `rqb-${variant}`;
  const qbWrapperClassName = useMemo(
    () =>
      clsx(
        {
          validateQuery: options.validateQuery,
          [standardClassnames.justified]: options.justifiedLayout,
          [standardClassnames.branches]: options.showBranches,
          [standardClassnames.responsive]: options.responsiveLayout,
        },
        variant === 'default' ? '' : qbWrapperId,
        'donut-hole'
      ),
    [
      options.justifiedLayout,
      options.showBranches,
      options.responsiveLayout,
      options.validateQuery,
      qbWrapperId,
      variant,
    ]
  );

  const queryWrapperKey = useMemo(() => `${query.id}-${queryIC.id}`, [query.id, queryIC.id]);

  return (
    <div className={styles.demoLayout}>
      <div>
        <h3>
          <Link
            href={'/docs/components/querybuilder'}
            title={'Boolean props on the QueryBuilder component (click for documentation)'}
            className={styles.demoSidebarHeader}>
            <span>Options</span>
            <span>{infoChar}</span>
          </Link>
        </h3>
        <div className={styles.demoSidebar}>
          {optionsInfo.map(({ checked, label, link, name, setter, title }) => (
            <div key={label} className={styles.demoOption}>
              <label>
                <input type="checkbox" checked={checked} onChange={e => setter(e.target.checked)} />
                {` ${label}`}
                {demoDefaultOverrides.has(name) && (
                  <a
                    href={`#${demoAboutId}`}
                    title="Default differs from base QueryBuilder (see About this demo)"
                    onClick={() => setAboutOpen(true)}
                    className={styles.demoDefaultMarker}>
                    *
                  </a>
                )}
              </label>
              {link ? (
                <Link
                  href={`${link}`}
                  title={`${title} (click for documentation)`}
                  style={{ textDecoration: 'none' }}>
                  {infoChar}
                </Link>
              ) : (
                <span title={title} style={{ cursor: 'pointer' }}>
                  {infoChar}
                </span>
              )}
            </div>
          ))}
        </div>
        <div className={styles.demoOptionCommands}>
          <div
            title={`Enable all features except "${optionsMetadata.disabled.label}", "${optionsMetadata.independentCombinators.label}", and "${optionsMetadata.suppressStandardClassnames.label}"`}>
            <button type="button" onClick={() => setOptions({ type: 'all' })}>
              Select all
            </button>
          </div>
          <div title="Reset the options above to their default values">
            <button type="button" onClick={() => setOptions({ type: 'reset' })}>
              Reset to defaults
            </button>
          </div>
        </div>
        <div>
          <code style={{ fontSize: '8pt', marginBottom: 'var(--ifm-global-spacing)' }}>
            react-querybuilder@{rqbVersion}
          </code>
        </div>
      </div>
      <div className={styles.demoResponsiveContent}>
        <div
          style={{ display: 'flex', flexDirection: 'column', rowGap: 'var(--ifm-global-spacing)' }}>
          <div id={qbWrapperId} className={qbWrapperClassName}>
            <QueryWrapper key={queryWrapperKey} useDateTimePackage={options.useDateTimePackage}>
              <DateTimeWrapper enabled={options.useDateTimePackage}>
                <QueryBuilderDnD dnd={dnd}>
                  <QueryBuilderHistory>
                    <ExpressionsWrapper enabled={options.enableExpressions}>
                      {options.independentCombinators ? (
                        <QueryBuilder
                          key="queryIC"
                          {...commonRQBProps}
                          defaultQuery={queryIC}
                          onQueryChange={onQueryChangeRGIC}
                        />
                      ) : (
                        <QueryBuilder
                          key="query"
                          {...commonRQBProps}
                          defaultQuery={query}
                          onQueryChange={onQueryChangeRG}
                        />
                      )}
                    </ExpressionsWrapper>
                  </QueryBuilderHistory>
                </QueryBuilderDnD>
              </DateTimeWrapper>
            </QueryWrapper>
          </div>
          <Tabs
            queryString="outputMode"
            defaultValue="code"
            values={[
              { value: 'code', label: 'Code' },
              { value: 'export', label: 'Export' },
              { value: 'import', label: 'Import' },
              { value: 'theme', label: 'Theme builder' },
            ]}>
            <TabItem value="code" label="Code">
              <Details summary={dependenciesSummary}>
                <Tabs>
                  <TabItem value="npm" label="npm">
                    <CodeBlock language="shell">npm install {packageNames.join(' ')}</CodeBlock>
                  </TabItem>
                  <TabItem value="bun" label="Bun">
                    <CodeBlock language="shell">bun add {packageNames.join(' ')}</CodeBlock>
                  </TabItem>
                  <TabItem value="yarn" label="Yarn">
                    <CodeBlock language="shell">yarn add {packageNames.join(' ')}</CodeBlock>
                  </TabItem>
                  <TabItem value="pnpm" label="pnpm">
                    <CodeBlock language="shell">pnpm add {packageNames.join(' ')}</CodeBlock>
                  </TabItem>
                </Tabs>
              </Details>
              <CodeBlock language="tsx" title="App.tsx">
                {codeStringState}
              </CodeBlock>
              <Details summary={stylesSummary}>
                <CodeBlock language="css" title="styles.css">
                  {extraStylesState}
                </CodeBlock>
              </Details>
              <Details summary={otherFilesSummary}>
                <CodeBlock language="ts" title="fields.ts">
                  {fieldsTsStringState}
                </CodeBlock>
                <CodeBlock language="ts" title="musicalInstruments.ts">
                  {musicalInstrumentsTsStringState}
                </CodeBlock>
              </Details>
            </TabItem>
            <TabItem value="export" label="Export">
              <Tabs
                queryString="exportFormat"
                defaultValue="json"
                values={[
                  {
                    value: 'json',
                    label: 'JSON',
                    attributes: getExportTabAttributes('json_without_ids', ['json']),
                  },
                  {
                    value: 'sql',
                    label: 'SQL',
                    attributes: getExportTabAttributes('sql', [
                      'parameterized',
                      'parameterized_named',
                    ]),
                  },
                  {
                    value: 'mongodb_query',
                    label: 'MongoDB',
                    attributes: getExportTabAttributes('mongodb_query'),
                  },
                  { value: 'cel', label: 'CEL', attributes: getExportTabAttributes('cel') },
                  { value: 'spel', label: 'SpEL', attributes: getExportTabAttributes('spel') },
                  {
                    value: 'jsonlogic',
                    label: 'JsonLogic',
                    attributes: getExportTabAttributes('jsonlogic'),
                  },
                  {
                    value: 'elasticsearch',
                    label: 'ElasticSearch',
                    attributes: getExportTabAttributes('elasticsearch'),
                  },
                  {
                    value: 'pinecone',
                    label: 'Pinecone',
                    attributes: getExportTabAttributes('pinecone'),
                  },
                  {
                    value: 'chroma',
                    label: 'Chroma',
                    attributes: getExportTabAttributes('chroma'),
                  },
                  {
                    value: 'qdrant',
                    label: 'Qdrant',
                    attributes: getExportTabAttributes('qdrant'),
                  },
                  {
                    value: 'weaviate',
                    label: 'Weaviate',
                    attributes: getExportTabAttributes('weaviate'),
                  },
                  {
                    value: 'milvus',
                    label: 'Milvus',
                    attributes: getExportTabAttributes('milvus'),
                  },
                  {
                    value: 'prisma',
                    label: 'Prisma ORM (≤7)',
                    attributes: getExportTabAttributes('prisma'),
                  },
                  {
                    value: 'jsonata',
                    label: 'JSONata',
                    attributes: getExportTabAttributes('jsonata'),
                  },
                  {
                    value: 'ldap',
                    label: 'LDAP',
                    attributes: getExportTabAttributes('ldap'),
                  },
                  {
                    value: 'cypher',
                    label: 'Cypher',
                    attributes: getExportTabAttributes('cypher'),
                  },
                  {
                    value: 'gql',
                    label: 'GQL',
                    attributes: getExportTabAttributes('gql'),
                  },
                  {
                    value: 'sparql',
                    label: 'SPARQL',
                    attributes: getExportTabAttributes('sparql'),
                  },
                  {
                    value: 'gremlin',
                    label: 'Gremlin',
                    attributes: getExportTabAttributes('gremlin'),
                  },
                  {
                    value: 'natural_language',
                    label: 'Natural language',
                    attributes: getExportTabAttributes('natural_language'),
                  },
                ]}>
                <TabItem value="json">
                  <div className={styles.exportOptions}>
                    <ExportInfoLinks format="json" />
                    <span>&nbsp;</span>
                    <label key="json_without_ids">
                      <input
                        type="radio"
                        checked={format === 'json_without_ids'}
                        onChange={() => setFormat('json_without_ids')}
                      />{' '}
                      Without <code>id</code> or <code>path</code>
                    </label>
                    <label key="json">
                      <input
                        type="radio"
                        checked={format === 'json'}
                        onChange={() => setFormat('json')}
                      />{' '}
                      Full query object
                    </label>
                    {parseNumbersOption}
                  </div>
                  {exportPresentation}
                </TabItem>
                <TabItem value="sql">
                  <div className={styles.exportOptions}>
                    <ExportInfoLinks format="sql" />
                    <span>&nbsp;</span>
                    <label key="sql">
                      <input
                        type="radio"
                        checked={format === 'sql'}
                        onChange={() => setFormat('sql')}
                      />{' '}
                      Inline
                    </label>
                    <label key="parameterized">
                      <input
                        type="radio"
                        checked={'parameterized' === format}
                        onChange={() => setFormat('parameterized')}
                      />{' '}
                      Parameterized
                    </label>
                    <label key="parameterized_named">
                      <input
                        type="radio"
                        checked={'parameterized_named' === format}
                        onChange={() => setFormat('parameterized_named')}
                      />{' '}
                      Named parameters
                    </label>
                    <div>
                      <label>
                        Dialect{' '}
                        <Link
                          href="/docs/utils/export#presets"
                          title="Click for documentation"
                          style={{ textDecoration: 'none' }}>
                          {infoChar}
                        </Link>{' '}
                        <select
                          value={sqlDialect}
                          onChange={e => setSQLDialect(e.target.value as SQLPreset)}>
                          <option value="ansi">ANSI (default)</option>
                          <option value="mssql">SQL Server</option>
                          <option value="mysql">MySQL</option>
                          <option value="oracle">Oracle</option>
                          <option value="postgresql">PostgreSQL</option>
                          <option value="sqlite">SQLite</option>
                        </select>
                      </label>
                    </div>
                    {parseNumbersOption}
                  </div>
                  {exportPresentation}
                </TabItem>
                <TabItem value="mongodb_query">
                  <div className={styles.exportOptions}>
                    <ExportInfoLinks format="mongodb_query" />
                    {parseNumbersOption}
                  </div>
                  {exportPresentation}
                </TabItem>
                <TabItem value="cel">
                  <div className={styles.exportOptions}>
                    <ExportInfoLinks format="cel" />
                    {parseNumbersOption}
                  </div>
                  {exportPresentation}
                </TabItem>
                <TabItem value="spel">
                  <div className={styles.exportOptions}>
                    <ExportInfoLinks format="spel" />
                    {parseNumbersOption}
                  </div>
                  {exportPresentation}
                </TabItem>
                <TabItem value="jsonlogic">
                  <div className={styles.exportOptions}>
                    <ExportInfoLinks format="jsonlogic" />
                    {parseNumbersOption}
                  </div>
                  {exportPresentation}
                </TabItem>
                <TabItem value="elasticsearch">
                  <div className={styles.exportOptions}>
                    <ExportInfoLinks format="elasticsearch" />
                    {parseNumbersOption}
                  </div>
                  {exportPresentation}
                </TabItem>
                <TabItem value="pinecone">
                  <div className={styles.exportOptions}>
                    <ExportInfoLinks format="pinecone" />
                    {parseNumbersOption}
                  </div>
                  {exportPresentation}
                </TabItem>
                <TabItem value="chroma">
                  <div className={styles.exportOptions}>
                    <ExportInfoLinks format="chroma" />
                    {parseNumbersOption}
                  </div>
                  {exportPresentation}
                </TabItem>
                <TabItem value="qdrant">
                  <div className={styles.exportOptions}>
                    <ExportInfoLinks format="qdrant" />
                    {parseNumbersOption}
                  </div>
                  {exportPresentation}
                </TabItem>
                <TabItem value="weaviate">
                  <div className={styles.exportOptions}>
                    <ExportInfoLinks format="weaviate" />
                    {parseNumbersOption}
                  </div>
                  {exportPresentation}
                </TabItem>
                <TabItem value="milvus">
                  <div className={styles.exportOptions}>
                    <ExportInfoLinks format="milvus" />
                    {parseNumbersOption}
                  </div>
                  {exportPresentation}
                </TabItem>
                <TabItem value="prisma">
                  <div className={styles.exportOptions}>
                    <ExportInfoLinks format="prisma" />
                  </div>
                  {exportPresentation}
                </TabItem>
                <TabItem value="jsonata">
                  <div className={styles.exportOptions}>
                    <ExportInfoLinks format="jsonata" />
                  </div>
                  {exportPresentation}
                </TabItem>
                <TabItem value="ldap">
                  <div className={styles.exportOptions}>
                    <ExportInfoLinks format="ldap" />
                  </div>
                  {exportPresentation}
                </TabItem>
                <TabItem value="cypher">
                  <div className={styles.exportOptions}>
                    <ExportInfoLinks format="cypher" />
                    {parseNumbersOption}
                  </div>
                  {exportPresentation}
                </TabItem>
                <TabItem value="gql">
                  <div className={styles.exportOptions}>
                    <ExportInfoLinks format="gql" />
                    {parseNumbersOption}
                  </div>
                  {exportPresentation}
                </TabItem>
                <TabItem value="sparql">
                  <div className={styles.exportOptions}>
                    <ExportInfoLinks format="sparql" />
                    {parseNumbersOption}
                  </div>
                  {exportPresentation}
                </TabItem>
                <TabItem value="gremlin">
                  <div className={styles.exportOptions}>
                    <ExportInfoLinks format="gremlin" />
                    {parseNumbersOption}
                  </div>
                  {exportPresentation}
                </TabItem>
                <TabItem value="natural_language">
                  <div className={styles.exportOptions}>
                    <ExportInfoLinks format="natural_language" />
                    <span>&nbsp;</span>
                    <label>
                      Language{' '}
                      <Link
                        href="/docs/utils/export#word-order"
                        title="Click for documentation"
                        style={{ textDecoration: 'none' }}>
                        {infoChar}
                      </Link>{' '}
                      <select
                        value={nlLanguage}
                        onChange={e => setNLLanguage(e.target.value as NLLanguageCode)}>
                        {nlLanguageCodes.map(code => (
                          <option key={code} value={code}>
                            {nlLanguageConfigs[code].label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  {exportPresentation}
                </TabItem>
              </Tabs>
            </TabItem>
            <TabItem value="import">
              <Tabs
                queryString="importFormat"
                defaultValue="sql"
                values={[
                  { value: 'sql', label: 'SQL' },
                  { value: 'mongodb', label: 'MongoDB' },
                  { value: 'jsonlogic', label: 'JsonLogic' },
                  { value: 'spel', label: 'SpEL' },
                  { value: 'cel', label: 'CEL' },
                  { value: 'jsonata', label: 'JSONata' },
                  { value: 'cypher', label: 'Cypher/GQL' },
                  { value: 'sparql', label: 'SPARQL' },
                  { value: 'gremlin', label: 'Gremlin' },
                ]}>
                <TabItem value="sql">
                  <ImportTab
                    heading="Import SQL"
                    code={sql}
                    setCode={setSQL}
                    error={sqlParseError}
                    loadQueryFromCode={loadFromSQL}
                    notes={notesSQL(options.enableExpressions)}
                  />
                </TabItem>
                <TabItem value="mongodb">
                  <ImportTab
                    heading="Import MongoDB"
                    code={mongoDB}
                    setCode={setMongoDB}
                    error={mongoDbParseError}
                    loadQueryFromCode={loadFromMongoDB}
                    notes={notesMongoDB(options.enableExpressions)}
                  />
                </TabItem>
                <TabItem value="jsonlogic">
                  <ImportTab
                    heading="Import JsonLogic"
                    code={jsonLogic}
                    setCode={setJsonLogic}
                    error={jsonLogicParseError}
                    loadQueryFromCode={loadFromJsonLogic}
                    notes={notesJsonLogic(options.enableExpressions)}
                  />
                </TabItem>
                <TabItem value="spel">
                  <ImportTab
                    heading="Import SpEL"
                    code={spel}
                    setCode={setSpEL}
                    error={spelParseError}
                    loadQueryFromCode={loadFromSpEL}
                    notes={notesSpEL(options.enableExpressions)}
                  />
                </TabItem>
                <TabItem value="cel">
                  <ImportTab
                    heading="Import CEL"
                    code={cel}
                    setCode={setCEL}
                    error={celParseError}
                    loadQueryFromCode={loadFromCEL}
                    notes={notesCEL(options.enableExpressions)}
                  />
                </TabItem>
                <TabItem value="jsonata">
                  <ImportTab
                    heading="Import JSONata"
                    code={jsonata}
                    setCode={setJSONata}
                    error={jsonataParseError}
                    loadQueryFromCode={loadFromJSONata}
                    notes={notesJSONata(options.enableExpressions)}
                  />
                </TabItem>
                <TabItem value="cypher">
                  <ImportTab
                    heading="Import Cypher/GQL"
                    code={cypher}
                    setCode={setCypher}
                    error={cypherParseError}
                    loadQueryFromCode={loadFromCypher}
                    notes={notesCypher}
                  />
                </TabItem>
                <TabItem value="sparql">
                  <ImportTab
                    heading="Import SPARQL"
                    code={sparql}
                    setCode={setSPARQL}
                    error={sparqlParseError}
                    loadQueryFromCode={loadFromSPARQL}
                    notes={notesSPARQL}
                  />
                </TabItem>
                <TabItem value="gremlin">
                  <ImportTab
                    heading="Import Gremlin"
                    code={gremlin}
                    setCode={setGremlin}
                    error={gremlinParseError}
                    loadQueryFromCode={loadFromGremlin}
                    notes={notesGremlin}
                  />
                </TabItem>
              </Tabs>
            </TabItem>
            <TabItem value="theme">
              <ThemeBuilder />
            </TabItem>
          </Tabs>
        </div>
        <Nav
          variant={variant}
          compressedState={getCompressedState()}
          aboutOpen={aboutOpen}
          onAboutToggle={setAboutOpen}
        />
      </div>
    </div>
  );
}
