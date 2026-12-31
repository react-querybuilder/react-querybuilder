# React Query Builder Development Guide

**COMMUNICATION STYLE**: Be aggressively concise. Prioritize brevity over grammar. Examples:

- "Build failed" not "The build has failed"
- "Fixed type error" not "I have fixed the type error"
- "Run tests" not "I will run the tests for you"

This guide covers React Query Builder development: code style, workflow, and other patterns.

## Project Overview

React Query Builder monorepo contains:

- **Core package**: `@react-querybuilder/core` - Non-React utilities, parsers, formatters
- **Main package**: `react-querybuilder` - React components and hooks
- **UI integrations**: Ant Design, Bootstrap, Bulma, Chakra UI, Fluent UI, Mantine, MUI, Tremor
- **Extensions**: Drag-and-drop (`@react-querybuilder/dnd`), date/time processing (`@react-querybuilder/datetime`), React Native (`@react-querybuilder/native`), expression-related features (`@react-querybuilder/expr`)
- **Documentation**: Docusaurus website

## Development Workflow

### Setup

```bash
bun install
bun run build
```

### Commands

**Development:**

- `bun start` - Hot-reload dev server (all packages, Bun server)
- `bun start:rqb` - Main package dev (Vite server)
- `bun start:antd`, `bun start:material`, etc. - UI packages (Vite server)

**Quality:**

- `bun test ...` when React and DOM not involved (much faster than Vitest)
- `bun test:bun:dom` - Quick local check: all DOM-centric tests except `native` run with Bun (no coverage; not run in CI)
- `bunx vitest run --coverage` - Run Vitest tests with 100% coverage check
- `bun lint` - Type-aware linting and typechecking
- `bun fmt` - Format (run after changes)
- `bun check:all` - Full CI check (run before submitting a PR)
- `bun typecheck` - TypeScript check (usually unnecessary — `lint` covers typechecking)

**Documentation:**

- `bun web` - Serve documentation website locally
- `bun web:skiptypedoc` - Skip TypeDoc generation for faster startup
- `bun website:build:lite` - Build w/o API docs (`RQB_SKIP_API_DOCS=true`; lower memory)

**Docs versions:**

- `website/docs/` = "Next"; `website/versioned_docs/version-8/` (+ `versioned_sidebars/version-8-sidebars.json`) = latest (served at `/docs/`)
- Behavior/feature changes: update both `docs/` and `version-8/` (unless releasing a new major)
- No v7 docs: v7 merged into v8 (v8 only broke `@react-querybuilder/chakra`); explained in "What happened to v7?" (`version-8/migrate.mdx`)
- Dropdown: v3–v6, v8, Next. v3–v5 built only w/ `RQB_ALL_VERSIONS=true` (`bun website:build:full`)
- `utils/vector-format-tables.ts` and `utils/recipes.ts` write into both `docs/` and latest versioned docs

### Build

- `bun run build` - All packages (concurrent via Bun CLI filter)
- `bun run build:sequential` - Sequential (better for debugging)
- Individual packages: `bun build:rqb`, `bun build:antd`, etc.

## Pre-PR review (required for every behavior change)

Before declaring work done, try to break it. Passing tests + 100% coverage ≠ done.

1. **Input matrix**: test each applicable case, or state why N/A:
   - `valueSource`: `value`, `field`, `parameter`
   - Standard + independent combinators; uppercase combinators; nested, negated, muted, empty groups
   - Match modes, incl. nested subqueries/subproperties
   - Values: `''`, `null`, `undefined`, `NaN`, `±Infinity`, `bigint`, numeric strings, `[]`, comma-separated strings, reversed bounds
   - Strings: quotes, backslashes, newlines, `%`/`_`, `$`, Unicode
   - Options: `parseNumbers` variants, `preserveValueOrder`, `escapeLikeWildcards`, custom processors, presets
   - Lookups keyed by user strings: own properties only (`constructor`)
2. **Siblings**: grep for the same pattern in other formatters, parsers, and `datetime`/`expr` processors. Fix or report.
3. **Parsers**: never broaden or narrow meaning silently. If part of an `OR`/`NOT` is unsupported, drop the whole expression. Test round trips.
4. **Target semantics**: verify against the spec or real engine, not memory.
5. **Reuse logic**: don't reimplement another module's parsing/coercion; extract and share it. Prefer existing parsers over new regexes.
6. **React/state**: test same-tick calls, pre-mount/post-unmount calls, Strict Mode, inline callbacks, missing/duplicate `id`s. Memoize; avoid direct DOM manipulation.
7. **Tests**: assert exact output. Confirm new tests fail without the fix.
8. **Docs**: examples must compile and show actual output. Check "all"/"every"/"only" claims against code.
9. **Fresh review**: have a subagent review the diff with only the requirements, not the implementation reasoning. Ask for reproducible counterexamples. Fix valid ones before finishing.

### Addressing review feedback

- Treat each comment as an example of a bug class. State the root cause, then search for other instances.
- Two comments on the same mechanism: stop patching, reconsider the design.
- Rerun steps 1–9 on the fix itself.
- Batch fixes into one push.

## Code Style

### Structure

```txt
packages/core/src/           # Non-React utilities
packages/react-querybuilder/src/
├── components/        # React components (PascalCase.tsx)
├── hooks/             # Hooks (useHookName.ts)
├── types/             # TypeScript defs
├── utils/             # Utilities (camelCase.ts)
├── styles/            # SCSS
├── redux/             # Redux
└── barrel.ts          # Export aggregator
```

### Naming

- **Components**: PascalCase (`QueryBuilder.tsx`)
- **Hooks**: camelCase with `use` (`useHookName.ts`)
- **Utilities**: camelCase (`generateID.ts`)
- **Types**: PascalCase identifiers (`RuleGroupType`), camelCase filenames (`basic.ts`)
- **Debug versions**: `*.debug.ts`
- **Tests**: `*.test.ts[x]`

### TypeScript

- Heavy use of generics with constraints
- Conditional types for API flexibility
- Branded types
- React/non-React type separation (core package enables server usage)

```typescript
// Generic component with constraints
export interface QueryBuilderProps<
  RG extends RuleGroupTypeAny,
  F extends FullField,
  O extends FullOperator,
  C extends FullCombinator,
> {
  // Component props
}

// Type-only imports
import type { RuleGroupType } from '../types';
```

### tsconfig / typecheck perf

- Package `tsconfig.json`s include only `src/` (+ `dev/`); tool configs (`packages/*/*.{ts,mts}`) are checked by root `tsconfig.json` (`bun typecheck:configs`)
- `tsconfig.base.json` maps `drizzle-orm`/`sequelize`/`@tanstack/db` to `any` stubs in `utils/typestubs/`; projects using real ORM types (core, expr, datetime, root) extend `tsconfig.base.orm.json` (keep its `paths` in sync)
- No `type-fest` imports in src; use `packages/core/src/types/typeUtils.ts` (guarded by `typeUtils.test-d.ts`) or a local copy
- Profile w/ `tsc -p <pkg> --extendedDiagnostics` / `--generateTrace` + `bunx @typescript/analyze-trace`

### Components

- Composition over inheritance
- Heavy memoization (`React.memo()`)
- Custom hooks for logic
- Context for state

```typescript
export const ComponentName = React.memo(function ComponentName(props: PropsType) {
  const hookResult = useCustomHook(props);
  const memoizedValue = useMemo(() => computation, [dependencies]);

  return <div className={clsx(baseClassNames.component, customClass)} />;
});
```

### Imports/Exports

- Use `index.ts` for aggregation
- `barrel.ts` for exports that don't have a "debug" version
- React/non-React separation

```typescript
import * as React from 'react';
import type { ComponentProps } from '../types';
import { generateID, isRuleGroup } from '../utils';
```

### Styling

- SCSS + CSS custom properties
- BEM-like (`.queryBuilder-rule`)
- SCSS variables for tokens
- Custom `clsx` utility for conditional classes

### State Management

- Immer for immutable updates
- Path-based updates `[0, 1, 2]`
- Custom Redux context to avoid prop drilling

## Bun APIs

This project runs on Bun. Prefer Bun-native APIs over Node.js equivalents in scripts and utilities:

- `Bun.file(path).text()` / `.json()` instead of `fs.readFileSync`
- `Bun.write(path, content)` instead of `fs.writeFileSync`
- `Bun.spawnSync(...)` / `Bun.spawn(...)` instead of `child_process.execSync` / `exec`
- `Bun.serve(...)` instead of `http.createServer`

Only fall back to `node:*` APIs when no Bun equivalent exists.

## Testing

- Vitest + Testing Library
- Helpers in `utils/testing/`
- 100% coverage required
  - Use scoped `bun test:[pkg]` for granular coverage checking
  - Use `bunx vitest run --coverage` to test for full coverage

- Test files: `ComponentName.test.tsx`
- Describe blocks: component/function name
- Test cases: Descriptive behavior

### Database integration tests (`dbquery.*`)

PostgreSQL dbquery tests use a shared in-process PGlite instance exposed via a loopback socket.
Use `getSharedSQL()` from `@rqb-dbpool` (not `getSharedPGlite`) to obtain a `Bun.SQL` handle:

```typescript
import { getSharedSQL, createSchema, dropSchema, reserveSchema } from '@rqb-dbpool';

const schema = reserveSchema('my_test');
beforeAll(async () => {
  const db = await createSchema(schema);
  await db.exec(setupSQL(schema));
});
afterAll(async () => { await dropSchema(schema); });

test('example', async () => {
  const sql = await getSharedSQL();
  const rows = await sql.unsafe('SELECT * FROM ...');
  expect(rows).toEqual(...);
});
```

The native `getSharedPGlite` is marked `@internal` — only the Drizzle adapter uses it directly.

`Bun.SQL` is also used for SQLite dbquery tests (`new SQL({ adapter: 'sqlite', filename: ':memory:' })`).

Harnesses live in `utils/testing/dbpool/` (`@rqb-dbpool` → `index.ts`): `memo.ts` (shared `memo`/`reserveSchema`), `pglite.ts`, `mssql.ts`, `oracle.ts`, `mysql.ts`. Drivers load lazily on first use; `bunTestSetup.ts` closes whichever booted.

**SQL Server / Oracle / MySQL / MariaDB (CI-only):** `dbquery.*{mssql,oracle,mysql}*` files use `describe.skipIf(!mssqlEnabled)` / `describe.skipIf(!oracleEnabled)` / `describe.skipIf(!mysqlEnabled)` / `describe.skipIf(!mariadbEnabled)`, so they skip unless env vars are set. They run in the `DBIntegration` job (`bun run test:dbintegration`).

- MSSQL: `RQB_MSSQL_URL=mssql://sa:<pw>@localhost:1433`. One shared `rqb` DB, one schema per suite: `createMSSQLSchema`/`dropMSSQLSchema`, `mssqlQuery(sql, params?)` (array params bind as `@1`, `@2`, ...; object params bind by name).
- Oracle: `RQB_ORACLE_ADMIN_URL=oracle://system:<pw>@localhost:1521/FREEPDB1` and `RQB_ORACLE_URL=oracle://rqb_app:<pw>@localhost:1521/FREEPDB1` (app user auto-created). One user (= schema) per suite: `createOracleUser`/`dropOracleUser` (pass `reserveSchema(...).toUpperCase()`), `oracleQuery(sql, binds?)`, `oracleExecMany(stmts)` (no `;` batches in Oracle).
- MySQL/MariaDB: `RQB_MYSQL_URL=mysql://root:<pw>@127.0.0.1:3306`, `RQB_MARIADB_URL=mysql://root:<pw>@127.0.0.1:3307` (`Bun.SQL` mysql adapter, no extra driver). One database (= schema, `utf8mb4_bin`) per suite: `create{MySQL,MariaDB}Schema`/`drop{MySQL,MariaDB}Schema`, `{mysql,mariadb}Query(sql, params?)` (positional `?` only), `{mysql,mariadb}ExecMany(sql)` (no `;` batches). Each `dbquery.*mysql*` file has separate MySQL and MariaDB `describe` blocks; use `dbqueryTestUtils` helpers w/ the `mysql` platform (backtick identifiers).
- Local Docker:

```bash
docker run -d -p 1433:1433 -e ACCEPT_EULA=Y -e 'MSSQL_SA_PASSWORD=Rqb_Test_1234!' --platform linux/amd64 mcr.microsoft.com/mssql/server:2022-CU27-ubuntu-22.04
docker run -d -p 1521:1521 -e ORACLE_PASSWORD=rqb_sys gvenzl/oracle-free:23.26.3-slim-faststart
docker run -d -p 3306:3306 -e MYSQL_ROOT_PASSWORD=rqb_root mysql:8.4.11
docker run -d -p 3307:3306 -e MARIADB_ROOT_PASSWORD=rqb_root mariadb:11.4.13
RQB_MSSQL_URL='mssql://sa:Rqb_Test_1234!@localhost:1433' \
  RQB_ORACLE_ADMIN_URL=oracle://system:rqb_sys@localhost:1521/FREEPDB1 \
  RQB_ORACLE_URL=oracle://rqb_app:rqb_app@localhost:1521/FREEPDB1 \
  RQB_MYSQL_URL=mysql://root:rqb_root@127.0.0.1:3306 \
  RQB_MARIADB_URL=mysql://root:rqb_root@127.0.0.1:3307 \
  bun run test:dbintegration
```

**Vector DBs (CI-only, `DBIntegrationVector` job, `bun run test:dbintegration:vector`):** `dbquery.{qdrant,chroma,weaviate,milvus,pinecone}*` files use `describe.skipIf(!<db>Enabled)`. Harnesses use `fetch` only (no vendor SDKs). Non-Qdrant suites share `vectorDbCommonTests` (`vectorDbqueryTestUtils.ts`): `dbTests` filtered through `formatCapabilities` (unsupported → `format-check` diagnostic), empty filter, RAG query.

- Qdrant: `RQB_QDRANT_URL=http://localhost:6333`. One collection per suite (`reserveSchema`): `createQdrantCollection`/`dropQdrantCollection`, `qdrantInsert(name, payloads)` (sequential int ids, dummy 2-dim vectors), `qdrantFilter(name, filter)` → payloads via `scroll` (`{}` omits `filter`). Unordered; compare sorted ids. Filter `dbTests` through `formatCapabilities` (unsupported → assert `format-check` diagnostic).
- Chroma: `RQB_CHROMA_URL=http://localhost:8000`. REST v2, `default_tenant`/`default_database`. `createChromaCollection`/`dropChromaCollection`, `chromaInsert(name, metadatas)` (`null`/object values omitted), `chromaFilter(name, where)` (`{}` omits `where`; Chroma rejects `{}`).
- Weaviate: `RQB_WEAVIATE_URL=http://localhost:8080` (anon access, no vectorizer). Class per suite: `weaviateClassName(reserveSchema(...))` (capitalized), `createWeaviateClass(name, props)` (`indexNullState: true`, `field` tokenization), `weaviateInsert`, `weaviateFilter(name, where)` via GraphQL `Get` (core-internal `toGraphQLLiteral`).
- Milvus: `RQB_MILVUS_URL=http://localhost:19530` (standalone, embedded etcd). `createMilvusCollection(name, fields)` (explicit scalar schema, dummy `vec`, AUTOINDEX, `Strong` consistency), `milvusInsert`, `milvusFilter(name, expr)` (`''` = all). Errors come back in-body w/ HTTP 200.
- Pinecone (opt-in, **not** in CI; Pinecone Local is EOL): `RQB_PINECONE_URL=https://<index-host>` (existing dimension-2 index) + `RQB_PINECONE_API_KEY`. Namespace per suite: `pineconeNamespace(reserveSchema(...))`, `pineconeInsert` (polls stats until visible), `pineconeFilter`.

```bash
docker run -d -p 6333:6333 qdrant/qdrant:v1.19.2
docker run -d -p 8000:8000 chromadb/chroma:1.5.9
docker run -d -p 8080:8080 -e AUTHENTICATION_ANONYMOUS_ACCESS_ENABLED=true -e DEFAULT_VECTORIZER_MODULE=none -e PERSISTENCE_DATA_PATH=/var/lib/weaviate -e CLUSTER_HOSTNAME=node1 cr.weaviate.io/semitechnologies/weaviate:1.40.1
# Milvus: see `DBIntegrationVector` in .github/workflows/main.yml (needs embedEtcd.yaml)
RQB_QDRANT_URL=http://localhost:6333 RQB_CHROMA_URL=http://localhost:8000 \
  RQB_WEAVIATE_URL=http://localhost:8080 RQB_MILVUS_URL=http://localhost:19530 \
  bun run test:dbintegration:vector
```

## Generated Files

**Never edit:**

- `packages/core/src/utils/parseCEL/celParser.js`
- `packages/core/src/utils/parseSQL/sqlParser.js`
- Examples (except `_template`)

**Regeneration commands:**

- `bun generate-parsers` - Regenerate CEL and SQL parsers
- `bun generate-examples` - Regenerate example projects
- `bun update-mantine-css` - Sync `website/src/pages/demo/_styles/rqb-mantine.css` from `node_modules/@mantine/core/styles.css`; run after updating any `@mantine/*` dependencies

## Performance

- Aggressive memoization
- Lazy loading parsers
- Path-based updates
- Context prevents prop drilling

## Accessibility

- ARIA attributes
- `data-testid` attributes
- Keyboard navigation
- Screen reader support

## Internationalization (i18n)

- `Translations` type
- JSX/string translations
- UI framework integration

## Packages

### Core (`@react-querybuilder/core`)

- Non-React utilities, parsers, formatters
- No React dependencies

### Main (`react-querybuilder`)

- React components/hooks
- Backward compatibility required
- No breaking changes without major version bump

### UI Packages

- Follow base package's component structure
- Implement all required control elements
- Maintain consistent theming with UI framework
- Include examples and documentation

### Extensions (`dnd`, `datetime`, `native`)

- Extend core functionality without breaking changes
- Provide clear integration instructions
- Maintain feature parity where applicable

## Release process

1. `bun version`
2. `bun check:all`
3. Update documentation
4. Push release commit
5. Lerna handles package publishing

## IDE

**Extensions:** Oxc, TypeScript, SCSS IntelliSense
**Settings:** Format on save, TypeScript strict mode, inline type hints

## Quick Reference

**Commands:**

- `bun check:all` - Full CI
- `bun start` - Dev server
- `bun run test` - Tests
- `bun fmt` - Format
- `bun generate-examples` - Update examples

**Directories:**

- `packages/core/src/` - Non-React utilities
- `packages/react-querybuilder/src/` - React components
- `examples/` - Demos and starter templates
- `website/` - Documentation site
- `utils/` - Build and dev utilities
