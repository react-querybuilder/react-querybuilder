# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/)
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- [#1188] `formatQuery` supports all match modes in the "cypher" format, using `all()`, `any()`, `none()`, and `size()`.
- [#1182] Support for Prisma ORM 8+ with the new "prisma_orm" format for `formatQuery`. It generates a function for the `.where()` method: `db.orm.public.User.where(formatQuery(query, 'prisma_orm')).all()`. The "prisma" format is unchanged and still targets Prisma 7 and earlier.
  - `@react-querybuilder/datetime`: `datetimeRuleProcessorPrismaORM` and `getDatetimeRuleProcessorPrismaORM`.
  - `@react-querybuilder/expr`: `expressionRuleProcessorPrismaORM`, `getExpressionRuleProcessorPrismaORM`, `defaultPrismaORMSerializers`, and `serializePrismaORM`.
- [#1174] `recordHistory`, `undoHistory`, `redoHistory`, and `clearHistory`: pure functions for managing undo/redo state, plus the `QueryHistoryState` type. Used by both `QueryManager` and `react-querybuilder/history`.
- [#1174] `validationMapsAreEqual`, which compares two validation maps by value.
- [#1174] `useReusedValue` hook, which returns the previous value, in whole or in part, when it is equivalent to the new one.
- [#1174] Documentation of the built-in methods that must be available at runtime, including in React Native.
- [#1189] `parseCEL`, `parseSpEL`, `parseJSONata`, `parseCypher`/`parseGQL`, and `parseGremlin` support the `bigIntOnOverflow` option. When `true`, integers outside the safe range of the `number` type are imported as `bigint`s. They are still rounded by default.
- [#1189] `stringifyWithBigInts`, which is like `JSON.stringify` but writes `bigint` values as JSON numbers with all of their digits.
- [#1231] `formatQuery` supports the `bigIntOnOverflow` option. When `true` and numbers are parsed, integer strings outside the safe range of the `number` type become `bigint`s instead of being rounded in the "parameterized", "parameterized_named", "mongodb", "mongodb_query", "prisma", "prisma_orm", "jsonlogic", "elasticsearch", "drizzle", "sequelize", "tanstack_db", "json", and "json_without_ids" formats, and in `@react-querybuilder/expr` rule processors. See #1280 for vector database formats.
  - Added `parseNumberForFormat`, `toCELNumber`, and `toSpELNumber` to `@react-querybuilder/core`.

### Fixed

- [#1258] `parseSQL` drops `IN`/`NOT IN` conditions with lists that mix literals and field names, or contain anything else (function calls, arithmetic, unresolved parameters), instead of silently removing list items. `NOT IN` lists containing `NULL` are also dropped, as are negated or "xor" conditions with `NULL` in an `IN` list.
- [#1259] `parseSQL` imports hexadecimal literals as numbers instead of strings.
- [#1272] `parseSQL` no longer drops the negation of `NOT LIKE` between two fields.
- [#1274] `parseJSONata` no longer ignores path predicates, grouping, variable bindings, `[]`, or extra function arguments. Conditions containing them are now ignored, also by `expressionParserJSONata`.
- [#1293] `parseJSONata` imports field-to-field "beginsWith", "endsWith", and their negations, as exported by `formatQuery`.
- [#1310] `parseSQL` is no longer slow with very long number literals.
- [#1260] `parseCEL` no longer validates fields within subqueries against the top-level `fields`. `matches` within a subquery is only imported if `parseRegex` is `true`. Negated method calls on the alias's properties, like `!i.name.contains("x")`, are no longer imported with a leading `.` in the field name. Aliases are also removed within lists, maps, conditionals, and function and method arguments. Subquery rules referring to an outer alias, or using bracket notation on the current alias, are ignored.
- [#1261] `parseCEL` imports identifier keys of maps used with `in` as fields (`valueSource: 'field'`), subject to validation, instead of as literal strings. Maps with both literal and identifier keys are ignored.
- [#1273] `parseCEL` no longer drops the negation of expressions handled by `customExpressionHandler`, including handler results with operators beginning with `doesNot`.
- [#1275] `parseCEL` parses empty lists, like `b in []`, and calls without arguments, like `x.size()`, instead of rejecting the entire string.
- [#1267] Import parsers no longer change the meaning of ranges with reversed bounds. Bounds are only combined into "between" or "notBetween" rules if both are non-`null`, non-empty, of the same type, and in order (numeric strings both as text and as numbers). Otherwise they're imported as two rules, or ignored if they come from a native range (like SQL's `BETWEEN`) and either operator is disallowed. This affects `parseMongoDB`, `parseSQL`, `parseSpEL` (which used to swap them), `parseJSONata`, `parseJsonLogic`, `parseCypher`/`parseGQL`, and `parseGremlin`.
- [#1271] The custom operators example for `parseMongoDB` uses the correct form. Custom `$gte`, `$lte`, `$lt`, and `$gt` handlers are no longer bypassed when both bounds of a range are present.
- [#1295] `parseMongoDB` no longer keeps half of a `$gte`/`$lte` range when either operator is disallowed.
- [#1269] `formatQuery` with the "json" and "json_without_ids" formats applies `parseNumbers` to the subqueries of rules with a match mode.
- [#1276] `@react-querybuilder/datetime`'s "drizzle" rule processor passes strings instead of `Date` objects to string-mode columns (the default for `date` in PostgreSQL): date-only strings for date fields, otherwise ISO 8601 in UTC. Outside subqueries, date-only values compared with timestamp and datetime columns are local midnight. Columns without a time zone are compared in UTC, as Drizzle's date-mode columns are, and MySQL and SingleStore columns get `YYYY-MM-DD HH:mm:ss.SSS`.
  - Comma-separated lists for "between" and "in" rules no longer throw an error with date-mode columns, nor are they passed on unconverted by the "prisma", "sequelize", and "tanstack_db" rule processors.
- [#1277] `@react-querybuilder/expr` rule processors no longer emit numbers as the literal operand of "contains", "beginsWith", and "endsWith" rules (and their negations). The operand is always a string, regardless of `parseNumbers` and the value node's `valueType`.
- [#1278] `formatQuery` with the "jsonlogic" and "natural_language" formats no longer rewrites "beginsWith" and "endsWith" strings (e.g. `'007'` as `7`) when `parseNumbers` is set. "contains" strings are only parsed when the number prints the same as the string.
- [#1279] `formatQuery` with the "qdrant", "weaviate", and "milvus" formats no longer omits "contains", "beginsWith", and "endsWith" rules (and their negations) with array values ("qdrant" still doesn't support "endsWith"). They're joined with commas, and numbers, booleans, and `bigint`s are converted to strings.
- [#1280] `formatQuery` with the "milvus" format no longer rounds large integers. The "qdrant", "weaviate", "pinecone", and "chroma" formats generate `bigint`s for them with `bigIntOnOverflow`.
- [#1281] `@react-querybuilder/expr` rule processors no longer round large integer strings in value nodes, and "between" bounds in text formats, nor in "in" lists in the "cel", "spel", "jsonata", "cypher", and "sparql" formats, even without `bigIntOnOverflow`.
- [#1282] `formatQuery` with the "prisma" format parses numeric "between"/"notBetween" bounds by default, as intended. Previously they were compared as strings unless `parseNumbers` was set.
- [#1292] `formatQuery` with the "elasticsearch" and "diagnostics" formats no longer throws a `RangeError` for values with circular references. Comparison values which serialize as non-finite numbers (e.g. `{ toJSON: () => NaN }`) are omitted by "elasticsearch", and reported by "diagnostics" when it targets that format.
- [#1255] `formatQuery` with the "prisma" format no longer ignores `not` on nested groups.
- [#1256] `formatQuery` exports negated empty groups (`{ combinator: 'and', not: true, rules: [] }`) as an expression that is always false, e.g. `NOT (1 = 1)` in the "sql" format, regardless of `fallbackExpression`. Previously most formats ignored `not`, so they matched everything, or omitted the group ("gremlin", "ldap", "jsonlogic", "elasticsearch", "drizzle", "sequelize", and "prisma_orm"). Vector database formats still omit them.
  - Prisma only recognizes `{}` ("match all") and `{ OR: [] }` ("match nothing") at the root of a query, so the "prisma" format simplifies groups containing empty groups. For example, an `and` group with a negated empty group is exported as `{ OR: [] }`, and an `or` group with an empty group is exported as `{}`. Previously Prisma ignored the empty group.
  - `parseGremlin` imports `not(__.identity())`, the output for negated empty groups, as a negated empty group.
- [#1257] `formatQuery` omits nested groups in which every rule was omitted for any reason, including invalid, muted, and placeholder rules, and rules with a match mode whose subquery has nothing left. Previously many formats exported such groups like empty ones (e.g. `(1 = 1)`), which matched everything within an `or` group. If nothing is left of the entire query, the fallback expression is still used.
  - When a rule or group is omitted from a group with independent combinators, the combinator that binds loosest is kept from either side of it. For example, `a or [omitted] and b` is exported as `a or b`. Previously the last one was kept (`a and b`) in the "sql", "parameterized", "parameterized_named", "cel", "spel", "jsonata", "sparql", "cypher", "gql", "gremlin", and "natural_language" formats.
- [#1222] `formatQuery` with the "ldap", "prisma", and "sequelize" formats omits every rule with a match mode, including invalid ones (a missing or negative `threshold`, or a `value` that isn't a rule group, e.g. `{ field: 'a', operator: '=', value: 'b', match: { mode: 'all' } }`). Previously those were exported as comparisons with `value`. "tanstack_db", which also doesn't support match modes, now omits these rules too.
- [#1224] `@react-querybuilder/datetime` rule processors no longer treat the subquery of a rule with a match mode as a date. Rules within the subquery are processed individually, except that the "mongodb" and "mongodb_query" formats don't apply date handling to them.
  - With the "jsonlogic" format, a custom `ruleProcessor` now receives the rule of a single-rule subquery. Previously the default one always processed it.
- [#1225] `formatQuery` no longer omits rules with a match mode if the `operator` is "matches" or "doesNotMatch". The subquery was being validated as a regular expression, and diagnostics reported it as an invalid one.
- [#1238] `formatQuery` with the "jsonlogic" format no longer drops the negation of a subquery with a single rule.
- [#1246] `formatQuery` omits nested groups in which every rule was omitted because of its match mode (unsupported by the format, or invalid), and rules whose subquery has nothing left for the same reason. Previously many formats exported such groups like empty ones (e.g. `(1 = 1)`), which matched everything within an `or` group, and "drizzle" generated invalid SQL for such subqueries. This affects the "sql", "parameterized", "parameterized_named", "mongodb", "mongodb_query", "cel", "spel", "jsonata", "jsonlogic", "natural_language", "ldap" (with a custom `fallbackExpression`), "prisma", "drizzle", and "tanstack_db" formats. "drizzle" also omits rules whose subquery is empty instead of generating invalid SQL.
- [#1223] `formatQuery` ignores rules with a placeholder field in the subqueries of rules with a match mode. Previously they were exported with the array element's alias (e.g. `elem_alias.~ == "y"`) in the "sql", "parameterized", "parameterized_named", "mongodb", "mongodb_query", "cel", "jsonata", "elasticsearch", and "drizzle" formats.
  - With the "jsonlogic" format, the rule of a single-rule subquery is now validated and ignored if it has a placeholder field, operator, or value. If a subquery has no rules left, or never had any, the rule with the match mode is omitted, as in the other formats without a fallback expression ("elasticsearch", "drizzle", and "qdrant"). Previously the condition was `false` (e.g. `{ none: [{ var: 'f' }, false] }`, which matches everything).
- [#1245] `formatQuery` calls `getParameters` and validators with the original field name for rules in the subqueries of rules with a match mode. Previously the name included the array element's alias (e.g. `elem_alias.x` instead of `x`) in the "sql", "parameterized", "parameterized_named", "mongodb", "mongodb_query", "cel", "jsonata", "elasticsearch", "cypher", and "drizzle" formats, so rules with valid parameters were omitted.
- [#1226] `formatQuery` uses the configuration of fields within the subqueries of rules with a match mode, including `validator`, `inputType` (which determines how `parseNumbers` applies), and `datatype` (used by `@react-querybuilder/datetime`). The field is looked up in the `subproperties` of the outer rule's field, then in `fields` by its full name (e.g. `parent.child`), then by its own name. This applies to every format that supports match modes.
  - Previously `subproperties` were ignored except by "natural_language" and "cypher" (and neither used `validator`), and formats differed in which names they looked up in `fields`. A field in `fields` with the same name as a subproperty no longer takes precedence over it.
  - Rules without a field name (for arrays of primitive values) use the configuration of the array field, except for its `validator`, which only applies to the rule with the match mode. Previously the "mongodb", "mongodb_query", and "elasticsearch" formats also applied it to those rules.
  - The "jsonlogic" format no longer applies the `inputType` of the array field to the fields within single-rule subqueries.
  - Custom rule processors should use `fieldData` for the configuration of fields in subqueries. In formats that prefix the rule's `field` (e.g. `elem_alias.x`, including "cypher"), `getOption(options.fields, rule.field)` returns `undefined`, and `fieldData.value` is the original name (`x`).
  - `@react-querybuilder/datetime`: dates in subqueries are passed to the driver as strings in the "drizzle" format, since they aren't compared to a column. Date/times are converted to ISO 8601 in UTC.
  - The "natural_language" format uses the labels of outer fields when they're the value of a rule within a subquery.
  - The "diagnostics" format checks for non-finite values accordingly.
- `formatQuery` with the "postgresql" preset no longer reuses parameters across subqueries. With the "parameterized" format, placeholders in subqueries are numbered along with the rest of the query (e.g. `"a" = $1 and exists (... $2) and "a" = $3`). Previously numbering restarted at `$1` in each subquery, so values were bound to the wrong placeholders. With the "parameterized_named" format, names are unique across subqueries. Previously values from one subquery could overwrite those from another.
- [#1283] `formatQuery` with the "elasticsearch" and "qdrant" formats now increments `subqueryDepth` for the rules of a subquery.
- [#1227] `formatQuery` with the "prisma" format no longer rounds `bigint` values outside the safe range of the `number` type; they remain `bigint`s in the generated object. Those within the safe range are converted to `number`s, including "between" bounds. `JSON.stringify` throws an error on objects containing `bigint`s, so use `stringifyWithBigInts` if values may be outside the safe range.
- [#1228] `@react-querybuilder/expr`'s "mongodb_query" and "mongodb" rule processors, and `serializeMongoAgg`, convert `bigint`s to `number`s like other rules do, unless they're outside the safe range of the `number` type but fit in a 64-bit integer. Previously they were passed through, and the MongoDB driver silently wrapped those too large for a 64-bit integer (e.g. `2n ** 70n` became `0`).
  - The "mongodb" rule processors from `@react-querybuilder/expr` and `@react-querybuilder/datetime` omit rules with non-finite numbers (e.g. `bigint`s too large for a `number`), like the default one. Previously they were exported as `null`.
  - Added `isInt64Only` and `stringifyFinite` to `@react-querybuilder/core`.
- [#1231] `@react-querybuilder/expr` rule processors render large integers in expressions as valid literals in the "cel", "spel", and "elasticsearch" formats, even without `bigIntOnOverflow`. "spel" and "elasticsearch" add an `L` suffix to integers outside the range of a 32-bit integer, and integers outside the 64-bit range are rendered as `new java.math.BigInteger('…')` or with `.0` ("spel"), `.0` ("elasticsearch"), or `u` or `.0` ("cel").
- [#1232] `formatQuery` with the "cypher", "gql", "gremlin", and "sparql" formats always quotes values for the "contains", "beginsWith", and "endsWith" operators and their negations. Previously numbers, numeric strings with `parseNumbers`, booleans, and `bigint`s were unquoted, as were IRIs and prefixed names (like `a:b` or `:30`) in "sparql". Only variables remain unquoted. "sparql" also joins array values with commas for these operators instead of exporting them as JSON.
- [#1233] `formatQuery` with the "prisma" and "jsonlogic" formats joins array values with commas for the "contains", "beginsWith", and "endsWith" operators and their negations (e.g. `['a']` is exported as `'a'`), like other formats. "prisma" also converts numbers, booleans, and `bigint`s to strings for these operators, since its string filters do not accept them. Objects, like field references, are unchanged, as are arrays containing `null`, `undefined`, objects, or arrays (except "jsonlogic" field references).
- [#1186] `parseCypher`/`parseGQL` import `1 = 1` (the default output of `formatQuery` for empty groups) as an empty group. Previously the entire query was dropped.
- [#1190] Comparisons between fields are imported with `valueSource: "field"`, and are validated per the `fields` and `getValueSources` options:
  - `parseCypher`/`parseGQL`: property references to the right of an operator, including dotted ones (e.g. `n.a = m.b`, which previously caused the entire query to be dropped), all items in a list, or both bounds of `between`. Lists with both properties and literal values are ignored. Previously property names were imported as strings.
  - `parseSPARQL`: variables to the right of an operator, or all items in an `IN` list. Previously they were imported as strings.
  - `parseGremlin`: bare identifiers (e.g. `.has('f1', f2)`). Previously they were ignored.
  - `parseMongoDB`: comparisons without `$expr` (e.g. `{ $eq: ["$f1", "$f2"] }`), as generated by `formatQuery`, and `$ne` within `$expr`. Previously they were ignored. Fields in `$in` lists are also validated individually, and `$and`/`$or` clauses consisting of only a lower and an upper bound are ignored if only one of the bounds is valid. If both are valid but `getValueSources` doesn't allow fields for `between`/`notBetween`, the bounds are imported as separate rules.
- [#1190] `parseMongoDB` ignores `$or`, `$not`, and clauses of `$nor` containing unsupported conditions, including unsupported operators (e.g. `$where` or `{ f1: { $size: 2 } }`), unsupported values (e.g. `{ f1: [1, 2] }`), and `$expr` operands rejected by `getExpression`. Previously only the unsupported condition was dropped, which changed the meaning of the query. The same applies to `$not` within a field's conditions (e.g. `{ f1: { $not: { $gt: 1, $size: 2 } } }`). Variables within `$expr` (e.g. `$$NOW`) are no longer imported as fields, including by `expressionParserMongoDB` from `@react-querybuilder/expr`.
- [#1234] `parseMongoDB` imports conditions within `$or` that match everything (e.g. `{}` or `{ $expr: true }`, the default output of `formatQuery` for empty groups) as empty groups. Previously they were dropped, so the imported query matched fewer records. They're also recognized when accompanied by `$comment`, including within `$nor`. `$not` with such a condition (e.g. `{ $not: {} }`) is imported as a negated group containing an empty group. Previously it was dropped.
- [#1190] `parseSPARQL` ignores `IN` lists containing both variables and other terms when the `fields` option is provided, since the variables can't be validated.
- [#1194] `parseSpEL` only unescapes doubled quotes that match the string's delimiter (e.g. `'a""b'` is imported as `a""b`), and accepts NUL characters in strings. Previously `''` and `""` were both unescaped in every string, and NUL characters caused the entire query to be dropped.
- [#1200] `parseGremlin` ignores `and()`, `or()`, and `not()` steps with missing arguments (e.g. `or(__.has('a', 1), )`), and `not()` steps with more than one argument. Previously missing arguments were skipped and extra ones were dropped. If an ignored step is within an `or()` or `not()` step, the outer step is also ignored.
- [#1189] `formatQuery` with the "mongodb_query" format no longer rounds `bigint` values outside the safe range of the `number` type. They remain `bigint`s in the generated object (unless they don't fit in a 64-bit integer), so use `stringifyWithBigInts` instead of `JSON.stringify` if the object might contain them. The "mongodb" format writes the same values with all of their digits. Both formats still round values that don't fit in a 64-bit integer.
- [#1189] `parseMongoDB` no longer ignores `bigint` values.
- [#1189] `parseSQL` with `bigIntOnOverflow`, `parseNumber` with `bigIntOnOverflow`, and `coerceBigIntValue` no longer round large non-integers to a `bigint` (e.g. `9007199254740992.5` became `9007199254740993n`). They're parsed as `number`s instead (`coerceBigIntValue` returns the original string if no parsing method is provided).
- [#1199] `formatQuery` with `parseNumbers` exports numeric strings like `"1,234"`, `"1_234"`, and `"1 1/2"` as the parsed number in the "sql", "cypher", "gql", "gremlin", "sparql", "cel", "spel", "jsonata", "ldap", and "natural_language" formats. Previously they were exported verbatim, so `in ('1,234')` became `in (1,234)`.
  - Strings with a leading `+`, `.`, or `0` (e.g. `"+5"`, `".5"`, `"010"`) are also normalized since some of these languages reject or misinterpret them. Other plain numbers like `"1.50"` and `"1e3"` are unchanged.
  - "cypher", "gql", "gremlin", and "sparql" order "between" values that contain separators or fractions.
  - "sql", "cel", "spel", "jsonata", "ldap", and "natural_language" no longer round large integers in "between" values.
  - `shouldRenderAsNumber` returns `false` for strings that can't be parsed (`"0/0"`), so they're exported as strings.
- [#1196] `formatQuery` with the "parameterized" and "parameterized_named" formats:
  - `LIKE` wildcards are added to arrays and other non-string values (except `null` and `undefined`), matching the "sql" format (e.g. `['50%']` with the "contains" operator is bound as `'%50%%'`). Numeric strings also get wildcards when `parseNumbers` is set. Previously these values were bound without wildcards.
  - Strings containing line breaks are no longer bound with extra quotes around them.
- [#1193] `toArray` no longer trims strings in arrays (elements of comma-separated strings are still trimmed). This affects list values in all `formatQuery` formats: `value: [' c ']` with the "in" operator is now exported as `' c '` instead of `'c'`. With `listsAsArrays`, it also allows typing spaces in "between" value editors.
  - Field and parameter names in arrays aren't trimmed either, and "between" rules with whitespace-only strings in an array are no longer ignored.
- [#1188] `formatQuery` omits rules with match modes in the "gql", "gremlin", and "sparql" formats, which don't support them. Previously the subquery was exported as a string (e.g. `f = '[object Object]'`).
- [#1188] `@react-querybuilder/datetime`: the Cypher/GQL and SPARQL rule processors handle match modes on date fields the same way as `formatQuery`. Previously the rule was always omitted or, with duration operators, the subquery was exported as a string.
- [#1215] `parseJsonLogic` fixes:
  - `in` operations with two fields (e.g. `{ in: [{ var: 'f2' }, { var: 'f1' }] }`) use the second operand as the `field` and the first as the `value`, matching the output of `formatQuery` for `contains` and `doesNotContain` rules. Previously they were swapped.
  - `in` lists containing a mix of strings, numbers, `bigint`s, and booleans are imported. Previously the rule was ignored.
  - `between` rules with `bigint` bounds are imported. Previously they were ignored.
  - Exclusive ranges (e.g. `{ '<': [1, { var: 'f1' }, 5] }`) are ignored if `fields` is provided (and not empty) and doesn't include the field. Previously they were imported as empty groups, including within `all`/`none`/`some` operations, where fields aren't validated and the rules are now retained.
  - Ranges are ignored if only one of the bounds is valid per `fields`/`getValueSources` (e.g. `{ '<=': [{ var: 'f2' }, { var: 'f1' }, { var: 'missing' }] }`). Previously the invalid bound was dropped and the other was kept, except for inclusive ranges with `listsAsArrays`.
  - Inclusive ranges between fields are imported if "field" is the only value source allowed for the field. Previously they were ignored.
  - Exclusive ranges are imported correctly when a custom `and` operation returns a rule. Previously the negation was lost for `!`, and the result was a rule instead of a group if the range was outermost.
  - An outermost `!!` operation always produces a group. Previously the result could be a rule.
  - Negations of negated groups (e.g. `{ '!': { '!': { and: [...] } } }`) are preserved. Previously one of the negations was dropped, which inverted the meaning.
  - Groups with independent combinators returned from `jsonLogicOperations` are converted to standard groups unless `independentCombinators` is `true`. Previously they were left as is, which could produce invalid queries.
- [#1212] `parseSpEL` ignores `between` expressions with more than two values (e.g. `a between {1,2,3}`), which are invalid in SpEL. Previously the extra values were dropped.
- [#1197] `parseGremlin` ignores predicates with the wrong number of arguments (e.g. `between(1, )` or `gt(1, 2)`). Previously missing arguments were skipped and extra ones were dropped.
- [#1185] `formatQuery` with the "sparql", "gremlin", and "milvus" formats escapes line feeds and carriage returns in strings as `\n` and `\r`. Previously they were emitted verbatim, which is invalid in SPARQL, Groovy, and Milvus string literals.
- [#1185] `parseGremlin` fixes:
  - `\n`, `\r`, `\t`, `\b`, `\f`, and `\uXXXX` are decoded. Previously only the backslash was removed (e.g. `\n` became `n`). Line continuations (a backslash before a line break) are removed, and other unknown escape sequences still lose their backslash.
  - Strings containing unescaped line terminators no longer cause the rule to be ignored.
- [#1185] `parseCypher`/`parseGQL` decode the same escape sequences in `=~` patterns.
- [#1185] `parseJSONata`, `parseSpEL`, and `parseMongoDB` decode line terminators in patterns imported as `beginsWith`, `endsWith`, and similar operators. Previously they were imported as escape sequences (e.g. a backslash followed by `n`).
- [#1185] `@react-querybuilder/expr`: string values within expressions are always escaped. Previously, quotes were not escaped in rules with `valueSource` "expression" or "parameter" for several formats, including "sql", "sequelize", "cel", "spel", "cypher", "gql", "sparql", "jsonata", and "natural_language", so a value could break out of its string literal. The "cel" and "sparql" formats also escape newlines.
- [#1185] `@react-querybuilder/datetime`: values of `olderThanDuration` and `withinDuration` rules are escaped in the "sparql", "cypher", and "gql" formats. Previously a value could break out of its string literal.
- [#1185] `formatQuery` escapes array values that are exported as a single string, such as `value: ["it's"]` with the "=" operator, in the "sql", "cel", "spel", "cypher", "gql", "gremlin", "jsonata", and "natural_language" formats. Previously a value could break out of its string literal.
- [#1185] `formatQuery` escapes parameter names (`valueSource: "parameter"`) in formats that export them as string literals: "cypher", "gql", "gremlin", "sparql", "jsonata", and "natural_language".
- [#1184] `@react-querybuilder/dnd` fixes:
  - With `updateWhileDragging`, moving over several targets in one drag no longer drops the item in the wrong place, and returning it to its original position restores the original query.
  - With `updateWhileDragging`, dragging no longer affects other query builders within the same `QueryBuilderDnD`. Dropping on a different query builder cancels the drag.
  - With `updateWhileDragging`, `copyModeModifierKey` and `groupModeModifierKey` are respected. Previously the copy key was ignored and the group key was always <kbd>Ctrl</kbd>. Pressing or releasing either key right before dropping also takes effect, and disabled rules are never grouped.
  - With `updateWhileDragging`, dropping on a target rejected by `canDrop` cancels the drag. Previously the last valid preview was applied.
  - With `updateWhileDragging`, the `hovering` object passed to `canDrop` has the contents of the target in the original query, not the live preview.
  - With `updateWhileDragging`, the preview updates when a modifier key is pressed or released, or a hover timer fires, without moving the pointer.
  - With `updateWhileDragging` and `@dnd-kit/core`, the preview updates when the pointer moves between the upper and lower edges of the same rule.
  - The `copyModeAfterHoverMs` and `groupModeAfterHoverMs` timers restart when moving to a different query builder or (with `@atlaskit/pragmatic-drag-and-drop`) to an inline combinator, and no longer restart when the live preview shifts the current target.
  - The `onDragMove` callback is now called. Previously it was ignored.
  - `computeShadowQuery` returns the correct `previewPath` for nested destinations, independent combinators, and group mode.
  - Dropping on an inline combinator in a different query builder is no longer rejected when its path is close to that of the dragged item.
  - Dropping on an inline combinator after `groupModeAfterHoverMs` has elapsed inserts the item instead of creating a group.
- [#1182] `@react-querybuilder/datetime` rule processors now respect the `preserveValueOrder` option for `between`/`notBetween`. The option has no effect on "jsonlogic", which orders the dates during evaluation.
- [#1182] `formatQuery` handles `and`/`or` combinators case-insensitively in all formats. Previously `"OR"` was treated as "and" by "drizzle", "ldap", and "tanstack_db", and uppercase combinators produced invalid output for "cel", "cypher", "gql", "sparql", "jsonata", and "jsonlogic".
- [#1181] `parseGremlin` fixes:
  - `.and()`, `.or()`, and `.not()` steps are imported as groups (previously ignored, losing the rules within them), so nested, negated, and "or" groups from `formatQuery` round-trip. `.or()` and `.not()` steps are ignored entirely if any part can't be represented.
  - Predicates prefixed with `P.` or `TextP.` (e.g. `P.gt(30)`) and numbers with type suffixes (e.g. `30L`) are parsed correctly.
  - Values that aren't literals (e.g. variables or `1 + 2`) are ignored instead of being imported as strings.
- [#1176] `formatQuery` with the "cel" and "spel" formats no longer quotes number and boolean values in `in`/`notIn` rules when `parseNumbers` isn't set, and "jsonata" no longer quotes boolean values.
- [#1177] Non-finite values (`NaN` and `±Infinity`, including numeric strings like `"1e999"` when `parseNumbers` is set) no longer produce invalid or misleading output:
  - "cel", "spel", "jsonata", and "sparql" use each language's expression for the value, which `parseCEL`, `parseSpEL`, `parseJSONata`, and `parseSPARQL` can import.
  - "sql" quotes them (e.g. `'Infinity'`).
  - "mongodb", "elasticsearch", and the vector database formats skip the rule.
  - "diagnostics" reports a `NON_FINITE_VALUE` warning, including for rules nested in match-mode subqueries.
- [#1177] `formatQuery` with the "spel" format adds the `L` suffix to integers outside the `int` range, and renders `bigint` values outside the `long` range as `new java.math.BigInteger('...')`. `parseSpEL` imports the latter as `bigint`.
- [#1177] `formatQuery` with the "cel" format adds the `u` suffix or `.0` to integers outside the `int64` range, which are otherwise invalid.
- [#1177] `formatQuery` with the vector database formats no longer truncates numeric strings containing separators (e.g. `"1_000"`) when parsing numbers.
- [#1177] `parseSPARQL` no longer returns no rules when a prefixed name (e.g. `xsd:double`) follows a `<` or `<=` operator.
- [#1179] `parseSPARQL` imports `IN`/`NOT IN` as `in`/`notIn` rules (previously ignored), keeps `&&` conditions within `||` in their own "and" group, and imports prefixed `xsd:boolean` literals as booleans.
- [#1180] `formatQuery` with the "sparql" format only leaves string values unquoted if the entire value is a variable, an IRI in angle brackets, or a prefixed name. Previously any value starting with `?` or `<`, or containing `:`, was emitted verbatim (e.g. `10:30`, `http://example.org`), producing invalid output.
- [#1180] `parseSPARQL` fixes:
  - String literals that look like numbers (e.g. `"001"`) are no longer converted to numbers. Only literals with a numeric XSD datatype are.
  - Full IRIs keep their angle brackets (`<http://example.org>` instead of `http://example.org`), so they round-trip. If the `fields` option includes full IRIs, add the brackets to their names.
  - Comparisons with a literal on the left are flipped (`20 < ?age` → `?age > 20`) instead of using the literal as the field.
  - Conditions with operands that can't be represented (e.g. `STRLEN(?a) = 1`, `1 IN (?a, ?b)`) are ignored instead of producing rules with an empty or incorrect `field` or `value`. `||` expressions, negations, and `UNION`s containing such conditions are ignored entirely.
  - `FILTER`s within `OPTIONAL`, and `UNION`s in which only some branches have conditions, are ignored instead of producing rules that exclude valid results.
  - The `bigIntOnOverflow` option is now supported.
  - Undeclared prefixed names no longer cause the entire query to be ignored when the prefix or local name starts with a non-ASCII character (e.g. `éx:b`, `ex:été`), the local name is empty or starts with an escape, or the prefix is `http`, `https`, or `urn`.
- [#1174] Unnecessary re-renders in large queries:
  - Event callback props (`onQueryChange`, `onAddRule`, `onAddGroup`, `onRemove`, `onMoveRule`, `onMoveGroup`, `onGroupRule`, `onGroupGroup`, `onUngroup`, `onLog`) no longer need a stable reference. Defining them inline used to re-render every rule on every change.
  - Adding or removing a rule or group no longer re-renders siblings that haven't moved, unless their position-dependent props change (e.g. `shiftDownDisabled` for the previously last rule). `usePathsMemo` reuses entries that haven't changed.
  - A `validator` that returns a new but equal validation map no longer causes every rule to re-render. `schema.validationMap` keeps its previous reference in that case.
  - `useMergedContext` returns the same object when nothing has changed, so consumers of `QueryBuilderContext` no longer re-render every time the parent does.
- [#1174] `@react-querybuilder/rules-engine`: `onRulesEngineChange`, `onAddCondition`, `onRemoveCondition`, and `onMoveCondition` no longer need a stable reference, and adding or removing a condition no longer re-renders siblings that haven't moved, unless their position-dependent props change.
- [#1174] The mute button for a subquery group now stops event propagation like the other action buttons.
- [#1174] `signatureOf` identifies rules and groups without `id`s by path, so consecutive edits to different ones are no longer merged into a single undo step.
- [#1173] `@react-querybuilder/rules-engine`:
  - Controlled `RulesEngineBuilder` with a rules engine lacking `id`s no longer generates new `id`s on every render, which caused an infinite loop in React 18.
  - Conditions lacking `id`s are now assigned them even if the rules engine itself has an `id`.
  - Multiple updates in the same tick no longer overwrite each other, including those made with `onChange` and `onDefaultConsequentChange` from `useRulesEngineBuilder`.
  - `addCondition`, `removeCondition`, `moveCondition`, and `updateCondition` from `schema` apply to the condition rendered at the given path even if it was moved or its `id` was updated earlier in the same tick. If it was removed, they are ignored unless a newly added condition is now at that path.
  - `updateCondition` no longer triggers `onRulesEngineChange` when the value is unchanged.
  - Changes made with `schema` methods from a custom component's layout effect on mount are no longer ignored or overwritten, and `getRulesEngine` no longer returns `undefined` there.
  - Updates dispatched from a custom component's layout effect no longer revert a newly supplied `rulesEngine` prop.
  - `onRulesEngineChange` is called once on mount instead of once more per condition, and not at all on mount when `enableMountRulesEngineChange` is `false`.
  - State is removed from the internal store when `RulesEngineBuilder` unmounts.
  - The `getConsequentTypes` prop is no longer ignored. It takes precedence over `consequentTypes`, which is the fallback when it returns `null` or `undefined`.
- [#1173] Rule groups with a missing `combinator` are no longer deep cloned during render, which threw an error if a rule contained a function.
- [#1173] `prepareRule` and `prepareRuleGroup` return the same object when a rule with a match mode is already prepared.
- [#1173] Undo/redo history from `react-querybuilder/history` no longer merges a change into the previous undo step when the system clock has moved backwards, matching `QueryManager`.
- [#1213] `parseJSONata` no longer sets `valueSource: "field"` on rules with an empty list (e.g. `f in []`), and validates the field against the `fields` option.
- [#1219] `parseJsonLogic` no longer checks subquery rules against the `fields` option, which dropped `in` lists, inclusive `between` ranges, and expressions within `some`, `all`, and `none`.
- [#1229] `parseCEL` supports hexadecimal integers (e.g. `0x5`, `-0x5`, and `0x5u`). Previously the entire query was dropped.
- [#1235] `parseCEL` validates each field in a list (e.g. `a in [b, c]`) individually when the `fields` option is provided. Previously the whole list was validated as a single field name, so the rule was usually dropped. `parseSQL` and `parseJsonLogic` now ignore such a rule if any field in the list is invalid, instead of removing that field from the list (which could broaden `notIn`).
- [#1237] `parseSQL` (e.g. `not (not (a = 1 and b = 2))`) and `parseMongoDB` (a `$not` within another `$not` inside a field) keep both of two nested negations by wrapping the negated group. Previously one was dropped, which inverted the query. `parseCEL` likewise no longer negates `all`/`exists` calls with an even number of `!`s.
- [#1239] `parseJsonLogic` no longer ignores `!` and `!!` when the operand is wrapped in an array, e.g. `{ "!": [{ "==": [{ "var": "a" }, 1] }] }`.
- [#1234] `parseSQL`, `parseCEL`, `parseSpEL`, `parseJSONata`, and `parseSPARQL` import match-all conditions like `1 = 1` or `1 == 1` (the default output of `formatQuery` for empty groups) as empty groups, and negated ones as negated groups containing an empty group. Previously they were dropped (`parseSPARQL` dropped the whole `||`), so the imported query could match different records. This also applies to hand-written conditions, e.g. `WHERE 1 = 1 AND a = 2` now includes an empty group.
- [#1234] `parseJSONata` ignores parenthesized blocks with multiple expressions (e.g. `(a = 1; false)`) or modifiers (e.g. `(a = 1)[false]`). Previously only the first expression was imported.
- [#1234] `parseSQL`, `parseSpEL`, `parseJSONata`, `parseCEL`, and `parseJsonLogic` drop nested `and` groups (and `parseJsonLogic` nested `or` groups) containing only unsupported conditions. Previously they were imported as empty groups, which match everything.
- [#1253] `parseMongoDB` validates the field of `{ $gte, $lte }` ranges against the `fields` and `getValueSources` options. Previously such ranges were always imported as "between" rules. If only "between" is disallowed, the bounds are imported as separate rules. If a range can't be imported as "between" (or "notBetween") and either bound is disallowed, the whole range is ignored, including `$and`/`$or` pairs of bounds.
- [#1254] `parseMongoDB` treats regular expressions compared with `$eq`, `$gt`, etc., non-primitive items in `$in`/`$nin` lists (e.g. `{ f1: { $in: [/^x/] } }`), and arrays, objects, or regular expressions used as operands within `$expr` (including nested arrays) as unsupported conditions. Previously they were converted to strings or imported with field paths as literal values. Without the `listsAsArrays` option, list items like `null`, `ObjectId`s, and `Date`s are also unsupported since they would be converted to strings; use `listsAsArrays: true` to keep them. `$gte`/`$lte` pairs with such values are imported as separate rules instead of "between". `expressionParserMongoDB` from `@react-querybuilder/expr` rejects regular expressions and nested arrays. Also, `null` bounds are no longer replaced with `undefined` in ranges.
- [#1230] `parseMongoDB` supports the `bigIntOnOverflow` option for string input. When `true`, integers outside the safe range of the `number` type are imported as `bigint`s instead of being rounded.
- [#1236] All `parse*` functions ignore "or" and "xor" groups, and anything that's negated, if any part of them can't be imported. Previously only that part was dropped, which changed the meaning of the query (`a = 1 or z = 2` became `a = 1`). "and" groups still keep the rest of their conditions.
  - **This is a noticeable behavior change if you use the `fields` option to filter out rules.** Rules that are invalid per `fields` or `getValueSources` now take the entire "or" group or negation with them. With `fields` consisting of only `a`, `a = 1 or z = 2` is imported as an empty group, which matches everything.
  - The same applies to conditions rejected by `getExpression`, `customExpressionHandler` (`parseCEL`), `jsonLogicOperations` (`parseJsonLogic`), and `additionalOperators` (`parseMongoDB`), and to JsonLogic's `none`. Clauses of MongoDB's `$nor` are still dropped individually.
  - `parseSpEL` validates the field to the right of `matches` per `fields` and `getValueSources`. Previously `a matches z` was imported even if `z` was invalid, and ignored if "field" was the only value source allowed for `a`.
  - `parseJsonLogic` imports `in` operations with an empty list (the output of `formatQuery` for "in" rules with an empty array). Previously they were ignored. Lists and `between` bounds containing strings that are empty or have leading/trailing whitespace are imported as arrays even without the `listsAsArrays` option, since comma-separated strings would alter them. `between` operations with an empty bound are ignored without that option.
  - `parseSQL`, `parseCEL`, `parseSpEL`, `parseJSONata`, and `parseJsonLogic` skip constants that don't affect the result, like `false` or `1 = 0` within "or", without dropping the group.
  - `parseJsonLogic` drops groups in which every condition was dropped. Previously they were imported as empty groups.
  - `parseJSONata` ignores `$contains` calls with unsupported arguments (e.g. `$contains(a, 1)`). Previously they were imported as "contains" rules with an empty value.
  - `parseGremlin` ignores traversals with an infix `or()` (e.g. `g.V().has('a', 1).or().has('b', 2)`). Previously the steps on either side were combined with "and".
  - `parseSPARQL` ignores `UNION`s in which a branch contains `MINUS`, `VALUES`, a subquery, or `FILTER`s within `GRAPH` or `SERVICE`.

## [v8.29.4] - 2026-12-21

### Fixed

- [#1171] `@react-querybuilder/bootstrap`: mute/unmute buttons now get the `btn-secondary` class and `bootstrap-icons` labels (`bi-volume-up`/`bi-volume-mute`), like the other action buttons.
- [#1171] Mute/unmute buttons use icons from the respective icon packages in `@react-querybuilder/antd`, `@react-querybuilder/chakra`, `@react-querybuilder/fluent`, `@react-querybuilder/material`, and `@react-querybuilder/prime`. `@react-querybuilder/material` adds `VolumeUpIcon`/`VolumeOffIcon` to `RQBMaterialComponents`.
- [#1171] `@react-querybuilder/fluent`: undo/redo buttons use `UndoIcon`/`RedoIcon`.

## [v8.29.3] - 2026-12-16

### Fixed

- [#1170] `parseSpEL` now parses negative number literals (e.g. `age > -5`, `age between {-5, 5}`) instead of dropping those rules.

## [v8.29.2] - 2026-12-15

### Fixed

- [#1168] CJS development builds no longer throw at `require` time (e.g. `require_defaults.__toESM is not a function`). Development and production builds now emit separate shared chunks instead of the minified production chunk overwriting the development one. Affected `react-querybuilder` and `@react-querybuilder/dnd` v8.29.1 when `NODE_ENV !== "production"`.

## [v8.29.1] - 2026-12-11

### Fixed

- [#1166] `parseCypher`/`parseGQL` unescape string literals (`\\`, `\'`, `\"`, `\t`, `\b`, `\n`, `\r`, `\f`, `\uXXXX`), so "cypher"/"gql" output with backslashes round-trips. Previously only `\'` was unescaped, so backslashes came back doubled (`C:\temp` → `C:\\temp`). Unknown escapes (e.g. `\d`) are kept as-is.

## [v8.29.0] - 2026-11-26

### Added

- [#1155] `parseSQL` accepts a `preset` option (`SQLPreset`, as in `formatQuery`). With `preset: "mysql"`, backslash escape sequences in string literals are unescaped (default `sql_mode`) and `\` is the default `LIKE` escape character, so `formatQuery(query, { preset: "mysql" })` output (with or without `escapeLikeWildcards`) round-trips through `parseSQL`. Substituted `params` keep their backslashes, and the preset is passed to `getExpression` handlers via `ParseSQLExpressionContext` (`expressionParserSQL` from `@react-querybuilder/expr` uses it for operand literals). Other presets don't change parsing.

### Fixed

- [#1154] `parseSQL` honors the `LIKE ... ESCAPE` clause: escaped characters are literals, and only an unescaped `%` at the start or end determines the operator. `formatQuery` output with `escapeLikeWildcards: true` now round-trips (e.g. `endsWith "50%"` was parsed as `contains "50\"`).
- [#1155] `parseSQL` treats a trailing `ESCAPE` character with nothing after it as a literal, even if it is `%`, and ignores non-literal (e.g. `escape col`) and multi-character `ESCAPE` values instead of stringifying them.
- [#1155] `parseSQL` drops `LIKE` rules that have an `ESCAPE` clause and an unescaped interior `%` or any unescaped `_`, since no string-match operator can represent them. Previously the wildcards were kept as literal characters in the value, changing the rule's meaning. `LIKE` patterns without an `ESCAPE` clause are unaffected.

## [v8.28.0] - 2026-11-20

### Added

- [#1152] `datatype` is now an official, documented `Field` property (typed `unknown` for backward compatibility; non-string values are ignored by the new utilities). Raw database types (e.g. `"VARCHAR(50)"`, `"timestamp with time zone"`, `"PgVarchar"`) are normalized to a category (`string`, `number`, `bigint`, `boolean`, `date`, `datetime`, `time`, `enum`, `array`, `object`, `unknown`) by the new `getDatatypeCategory` utility, with `inputType`/`valueEditorType`/`values`/`matchModes` hints as fallback and a `datatypeMap` option for custom types. `|` separates multiple types (`"string|number"`). New datatype-aware utilities (all opt-in; no behavior change for existing configurations):
  - `inferOperators` narrows an operator list to those compatible with a field's datatype category (`defaultInferOperatorsMap`, customizable via `map`). `getOperatorsByDatatype` returns a ready-made `getOperators` function. Optional type-specific labels (`labels: true` → `defaultDatatypeOperatorLabels`, e.g. "before"/"after" for dates) and a development-only `warn` option for fields whose `operators` conflict with their datatype.
  - `inferFieldDefaults` fills missing `inputType`/`valueEditorType` from `datatype`.
  - `datatypeCategoryComparator`, a `comparator` that lists only fields with a compatible datatype category for `valueSource: "field"` (`getDatatypeCategoryComparator` creates one with a custom `datatypeMap`). Function `comparator`s now receive an optional third `meta` argument (`{ fieldData }`, the field declaring the `comparator`).
  - `datatypeOperatorValidator` (query-level) and `datatypeRuleValidator` (field-level) flag rules whose operator (or, with `checkValues: true`, value) doesn't fit the field's datatype (reason codes `"datatype-operator-mismatch"`/`"datatype-value-mismatch"`).
- [#1153] `inferOperators` and `inferFieldDefaults` props on `QueryBuilder` (and `QueryManager` options) enable the utilities above without custom `getOperators`/field mapping. `inferOperators` narrows the `operators` prop list per field (precedence: `field.operators` > `getOperators` > inference > `operators`); `inferFieldDefaults` fills missing `inputType`/`valueEditorType`. Both default to `false`, and subquery builders (`subproperties`) inherit both unless overridden via `getSubQueryBuilderProps`. `resolveOperatorList` accepts an `inferOperators` option, and `inferFieldListDefaults` applies `inferFieldDefaults` to a prepared field list.
- [#1152] `toArray` accepts a `splitChar` option (default `","`).

### Changed

- [#1152] `@react-querybuilder/datetime`: `defaultIsDateField`, the `QueryBuilderDateTime` editor check, and date-only precision detection now also accept any `datatype` that `getDatatypeCategory` normalizes to `date`/`datetime` (e.g. `datetime2`, `smalldatetime`, `timestamptz`, `PgTimestamp`; the editor check also gains `datetimeoffset`). Previously matching values are unaffected, but fields with these types are now processed as dates. Use `context.isDateField` to restore the previous behavior.

### Fixed

- [#1153] `prepareOptionList`, `toFullOptionList`, and `uniqOptList` recognize option group lists containing empty groups. Previously a leading empty group caused the list to be treated as flat, dropping all subsequent groups.

## [v8.27.1] - 2026-11-18

### Fixed

- [#1145] `parseMongoDB` escapes commas in `between`/`notBetween` bounds parsed from the compact `{ f: { $gte, $lte } }` form (also under `$not`) and the `$or: [{ f: { $lt } }, { f: { $gt } }]` form, so "mongodb_query" output with comma-containing bounds round-trips. Previously `['Smith, A', 'Smith, Z']` became bounds `'Smith'` and `'A'`.
- [#1147] `joinWith` escapes backslashes that precede `\`, the join character, or the end of an element, and `splitBy` unescapes `\\` and `\<join char>`, so lists with elements ending in `\` round-trip (e.g. `['a\', 'b']` → `'a\\,b'` instead of `'a\,b'`, which split to `['a,b']`). Other backslashes (e.g. `C:\path`) are still emitted and read verbatim, so previously stored values parse the same unless they contain a literal `\\`. `splitBy` now also treats `\` + the first character of a multi-character separator (e.g. `', '`) as an escape, matching `joinWith`. With a `\` separator (or any separator starting with `\`), the escape character is `/` instead of `\`, so all lists round-trip (e.g. `['a', '', 'b']` and `['\a', 'b']`). Empty separators keep their previous behavior: `joinWith(arr, '')` concatenates and `splitBy(str, '')` splits per character.
- [#1149] "ldap" export: `>`/`<` no longer match the boundary value. LDAP filters only have `>=`/`<=`, so strict comparisons are now emitted as `(&(f>=v)(!(f=v)))`/`(&(f<=v)(!(f=v)))` instead of `(f>=v)`/`(f<=v)`. NUL characters in values are now escaped as `\00` (RFC 4515).
- [#1151] `@react-querybuilder/datetime`: the JS `Date` plugin's `toISOStringDateOnly` now formats the local calendar date, matching the other plugins. Previously, in time zones ahead of UTC, date-only values were shifted back a day (e.g. `'1957-01-01'` → `'1956-12-31'`). Its timestamp parsing also no longer drops the time when seconds are omitted (`2025-06-11T12:30`), honors explicit offsets (`Z`, `+05:30`, `-0800`) instead of ignoring them, and reads fractional seconds correctly (`.5` = 500 ms, not 5 ms). Strings with trailing characters or out-of-range offsets are now invalid, years `0000`–`0099` are no longer mapped to 1900–1999, `24:00` rolls over to the next day, and years outside `0000`–`9999` are formatted as ISO extended years (e.g. `-000001`) and parsed back. Impossible dates (e.g. `2025-02-29`) and out-of-range clock values (e.g. `25:00`, `12:60`, `24:01`) are now invalid; previously date-only values rolled forward (`'2025-02-30'` → `'2025-03-02'`), and `toISOStringDateOnly` now returns `''` for them. When both values are date-only, `isBefore`/`isAfter` compare calendar dates, and the SQL, Cypher, SPARQL, and natural language processors keep the original date-only string, so dates skipped in the local time zone (e.g. `2011-12-30` in `Pacific/Apia`) are neither shifted nor reordered.

## [v8.27.0] - 2026-11-16

### Added

- [#1134] New `formatQuery` option `nlPostProcessor` for the "natural_language" format. It receives the complete output string and returns the final result, enabling context-dependent grammar that static translations can't express (e.g. Korean particle allomorphs like 이/가 and 을/를, or Spanish `y` → `e` and `o` → `u`). Called once per `formatQuery` call, including when match-mode subqueries are present.
- [#1140] New `formatQuery` option `escapeLikeWildcards` for "sql", "parameterized", and "parameterized_named" formats. When `true`, `\`, `%`, and `_` (plus `[` for the "mssql" preset) in `contains`/`beginsWith`/`endsWith` (and negated) values are escaped with a backslash and an `escape '\'` clause is appended (`escape '\\'` for the "mysql" preset), so they match literally. Applies to inline literals and bound params, not `valueSource: "field"`/`"parameter"`. Default `false` (no output change).

### Fixed

- [#1136] `parseCEL` now gives arithmetic operators higher precedence than comparisons, as CEL does. With `getExpression` (e.g. `expressionParserCEL`), `a >= 1.5 * b` parses to the same rule as `a >= (1.5 * b)` instead of being dropped. Related grammar fixes:
  - The ternary operator (`? :`) now has the lowest precedence and groups from the right, so `a && b ? x : y` parses as `(a && b) ? x : y` and `x ? y : z ? u : v` as `x ? y : (z ? u : v)`.
  - Subtraction without spaces (`b-1`) no longer fails to parse.
  - All relation operators (`==`, `!=`, `<`, `<=`, `>`, `>=`, `in`) share one left-associative precedence level, so `a == b in [x]` parses as `(a == b) in [x]`.
  - With `getExpression`, `expr in [literals]` (e.g. `(a * 2) in [1, 2]`) imports as an `in` rule with `lhs` set.
- [#1137] `@react-querybuilder/expr`: rule processors no longer ignore a rule's `lhs` for `between`/`notBetween` with plain-value (or field) bounds. For example, the "cel" format now produces `((a * 2) >= 1 && (a * 2) <= 5)` instead of `(a >= 1 && a <= 5)`. Applies to every expression rule processor. The "cel", "spel", "cypher", "sparql", and "jsonata" processors also apply `lhs` to `in`/`notIn`. Other operators that a processor doesn't support still fall back to the stock processor, which ignores `lhs`.
- [#1140] `formatQuery` export fixes:
  - "elasticsearch": `contains`/`beginsWith`/`endsWith` (and negated) values are escaped for Lucene `regexp`, so metacharacters like `.` and `*` match literally.
  - "jsonata": `number`/`bigint` elements of `in`/`notIn` and `between`/`notBetween` values are emitted unquoted even without `parseNumbers` (previously `n in ["5", "6"]` never matched and `n >= "4"` threw).
  - "parameterized", "parameterized_named", "cypher", "gremlin", and "sparql" sort numeric `between`/`notBetween` bounds ascending unless `preserveValueOrder` is set, matching "sql".
  - "gremlin": top-level `combinator: "or"`, `not: true`, and independent combinators (at any level) are no longer ignored. Such groups now emit nested `.or()`/`.not()`/`.and()` steps. Plain top-level AND groups still emit the `.has().has()` chain.
- [#1141] `parseSQL` no longer throws on string literals that start with `'%'` followed by an escaped quote (e.g. `(s like '%''s%')` from `formatQuery`'s `contains "'s"`). Plain `s = '%'` also parses now.
- [#1141] `parseCEL` handles string escapes: `\"` no longer ends a string early (dropping the rule), escape sequences (`\\`, `\n`, `\xHH`, `\uHHHH`, octal, etc.) are unescaped per the CEL spec, raw strings (`r"..."`) are returned verbatim, and triple-quoted strings may contain quotes. The "cel" format now encodes CR/LF in string values, so values with `"`, `\`, and newlines round-trip.
- [#1142] `parseCypher` parses literal-on-left comparisons (`20 < age` → `age > 20`) instead of returning no rules, and `a <= f AND f <= b` / `NOT (a <= f AND f <= b)` (the "cypher" format's `between`/`notBetween` output) parse as `between`/`notBetween`.
- [#1142] `parseMongoDB` no longer drops `$nor` clauses. They import as negated groups, so `not: true` groups from "mongodb_query" round-trip. Empty `$nor` is treated as match-all.
- [#1142] `parseGremlin` respects quotes and escapes when splitting steps and arguments, so values containing `,`, `(`, `)`, or `.` (e.g. `within('a,b', 'c')`) parse correctly. String literals and property names are unescaped, and double-quoted strings are accepted.
- `@react-querybuilder/dnd`: With the pragmatic-drag-and-drop adapter, drops no longer get handled more than once when several `QueryBuilderDnD` providers are on the same page. Before, each drop was applied once per provider, so moves could cancel each other out.

## [v8.26.0] - 2026-10-26

### Added

- [#1119] Experimental vector DB export formats for `formatQuery` (and `QueryManager#format`): "pinecone", "chroma", "qdrant", and "weaviate" (metadata filter objects; `{}` when empty/invalid, so omit the filter param) and "milvus" (boolean filter expression string). Each has a `defaultRuleProcessor*`/`defaultRuleGroupProcessor*` pair. Milvus field-to-field comparisons are limited to comparison and `between` operators.
  - `@react-querybuilder/datetime`: date/time rule processors for the Pinecone, Chroma, Qdrant, Weaviate, and Milvus formats, plus a new `getEpochMs` util.
  - `@react-querybuilder/mcp`: `format_query` supports the vector formats, and `validate_query` accepts a `targetFormat` argument to warn about rules that format can't express.
  - New `formatCapabilities` map and `getUnsupportedRuleFeature` helper describe which operators, value sources, and match modes each vector format supports.
- [#1119] "diagnostics" format: new `diagnosticsTargetFormat` option reports rules the target format can't express as `"format-check"` entries, including rules nested in match-mode subqueries. New optional `severity` (`"error"`/`"warning"`) on diagnostic entries; warnings never affect validity.
- [#1122] Opt-in regular expression operators `matches`/`doesNotMatch` (not in `defaultOperators`; use `defaultOperatorsWithRegex` or `defaultRegexOperators`). The rule `value` is the pattern string and flags go in the new optional `regexFlags` rule property.
  - `formatQuery` emits native regex matching where the target supports it (JSONata, MongoDB, SpEL, CEL, ElasticSearch, SQL presets "postgresql"/"mysql"/"oracle"/"sqlite", Sequelize, JsonLogic via the new `jsonLogicRegexOperator`, Cypher/GQL, Gremlin, SPARQL, natural language) with unanchored "find" semantics everywhere. Other formats fall back to `contains`/`doesNotContain`.
  - Rules with invalid patterns are skipped; the "diagnostics" format reports them as `INVALID_VALUE`.
  - Parsers import regexes as `matches`/`doesNotMatch` when the new `parseRegex` option is `true`, or when it's `undefined` and the field's `operators` include a regex operator. Otherwise parser output is unchanged.
  - New helpers: `regexOperators`, `isRegexOperator`, `sanitizeRegexFlags`, `toRegExpSource`, `isValidRegex`, `toInlineFlagsRegex`, `regexFallbackRule`, `isRegexRuleInvalid`.

### Fixed

- [#1118] `formatQuery` SQL dialect presets now produce SQL the target database accepts. These output changes are bug fixes; the old output failed to run.
  - `"mssql"` preset: the "parameterized" format emits numbered placeholders (`@1`, `@2`, ...) instead of `?`, which SQL Server can't bind. The "sql" format renders boolean values as `1`/`0` instead of `TRUE`/`FALSE`.
  - `"oracle"` preset: the "parameterized" format emits numbered placeholders (`:1`, `:2`, ...) instead of `?`.
  - `"mysql"` preset: field names are quoted with backticks (and `fieldIdentifierSeparator` is `"."`), so reserved words and special characters work. With `escapeQuotes` on, backslashes in string values are doubled, since MySQL/MariaDB treat `\` as an escape character and an unescaped trailing backslash would escape the closing quote.
- [#1118] `@react-querybuilder/expr`: the `mod` function serializes as `MOD(a, b)` for the `"oracle"` preset, since Oracle has no `%` operator.
- [#1124] Importing `Rule` (or anything else) from `react-querybuilder` no longer throws "Cannot access 'Rule' before initialization" when a bundler loads individual ESM modules in a different order (via `sideEffects`).

## [v8.25.0] - 2026-10-12

### Added

- [#1114] New `@react-querybuilder/mcp` package: a local (stdio) [Model Context Protocol](https://modelcontextprotocol.io) server that gives coding agents the library's real query tooling and docs matching the installed version. Run it with `npx -y @react-querybuilder/mcp` (requires Node.js 20+). Setup for Claude Code, opencode, Cursor, and VS Code is on the [AI](https://react-querybuilder.js.org/docs/ai) docs page.
  - **Tools:** `format_query`, `parse_query`, `convert_query` (parse + format in one step, also returning the intermediate query), `validate_query` (checks a query against a `fields` config), `get_query_schema` (`getQueryJsonSchema` output), `search_docs`, and `get_doc` (a page or `#anchor` section as markdown).
  - **Resources:** `rqb://docs/{slug}` (every docs page) and `rqb://types/{name}` (key type declarations, e.g. `RuleGroupType`, `FormatQueryOptions`, `QueryBuilderProps`).
  - **Prompts:** `setup_query_builder` and `convert_filter`.
  - **Programmatic use:** `createServer()` connects to any MCP transport, and the tool handlers (e.g. `handleConvertQuery`) are exported as plain async functions.
  - **Limits:** ORM formats (`drizzle`, `prisma`, `sequelize`, `tanstack_db`) aren't available, because they need live ORM objects. `fields` input accepts only the JSON-serializable subset of `Field`, so function props like `validator` aren't supported.
- [#1113] New `getQueryJsonSchema(fields, options?)` utility generates a JSON Schema describing valid queries for a `fields` config, for use as LLM structured-output/tool input schemas, MCP `inputSchema`, or with generic validators like Ajv. It is exported from the root of `@react-querybuilder/core` and `react-querybuilder`, from `@react-querybuilder/core/derivations`, and from a new `/getQueryJsonSchema` subpath in both packages.
  - **Output:** only keywords that mean the same thing in draft-07 and 2020-12. No `$schema` unless `includeSchemaDeclaration: true`.
  - **Full mode** (default) constrains each field's operators and values. Values are typed from `values`, `valueEditorType`, and `inputType`, and `between`/`in` values become lists. When the `"field"` value source is allowed, the value must name a comparable field. **Loose mode** (`mode: "loose"`) only restricts the field and operator names, for large `fields` configs.
  - **Other options:** `queryType` (`"standard"`/`"ic"`), `strict` (provider compatibility: `additionalProperties: false`, all properties required, optional ones nullable, object root), `maxDepth` (recursive `$ref` or a fully inlined fixed nesting depth), `includeIds`, `allowFieldValueSource`, `includeNot`, `combinators`, `operators`, `descriptions`, and `listsAsArrays`.
  - **Limits:** the schema can't express the alternation of rules and combinators in independent-combinator queries. Only the `"value"` and `"field"` value sources are represented.
  - New `JSONSchema` type.
- [#1113] The "diagnostics" format reports what a `getQueryJsonSchema` schema can't express. These new checks only add entries to `diagnostics`; they don't change `valid`, `stats`, or `fieldSummary`.
  - `INVALID_STRUCTURE` (new source `"structure-check"`): independent combinator groups whose `rules` don't alternate rule/group and combinator string, and standard groups whose `rules` contain combinator strings.
  - `INVALID_OPERATOR` (`"field-check"`): operator isn't in the field's `operators`. Only checked for fields that define `operators`.
  - `INVALID_VALUE_ARITY` (`"type-check"`): `between`/`notBetween` values without exactly 2 items, and empty `in`/`notIn` values.
  - `VALUE_NOT_IN_OPTIONS` (`"type-check"`): values not in the field's `values` (skipped when `valueEditorType` is `"text"`/`"textarea"`).
  - `VALUE_TYPE_MISMATCH` also covers non-boolean values for `"checkbox"`/`"switch"` value editors.
  - New checks need `fields` (except `INVALID_STRUCTURE`) and skip muted rules. Value checks skip unary operators and placeholder values.
- [#1114] The `react-querybuilder` agent skill now tells agents to use the MCP server's tools when it's available.
- [#1112] `parseCypher`, `parseGQL`, `parseGremlin`, and `parseSPARQL` accept `fields` and `getValueSources` options. When `fields` is provided, rules with unknown fields are dropped (and empty groups pruned), matching the other parsers. Field names are matched as emitted (e.g. `n.age` for Cypher, `?age` for SPARQL).

### Fixed

- [#1112] **Security** ([GHSA-g9qh-gcxj-jf82](https://github.com/react-querybuilder/react-querybuilder/security/advisories/GHSA-g9qh-gcxj-jf82)): `formatQuery` string-value escaping allowed query injection in several formats.
  - "cypher"/"gql", "gremlin", "cel", and "sparql" escaped quotes with a backslash but did not escape the backslash itself, so a value containing `\'` (or `\"`) closed the string literal early, leaving the rest of the value to run as query code. Backslashes are now escaped too (`\` → `\\`). Output changes only for values that contain a backslash.
  - "spel" escaped `'` as `\'`, which SpEL doesn't support: SpEL treats backslashes as literal characters, so any value containing `'` closed the literal (or failed to parse). Quotes are now doubled (`'` → `''`) and backslashes are left alone, matching Spring SpEL's string-literal syntax. Output changes for values that contain `'`.
  - The `@react-querybuilder/expr` Cypher, CEL, SPARQL, JSONata, and ElasticSearch processors now escape backslashes in quoted values, and the SpEL processor doubles quotes. `quoteLeaf` accepts an optional fourth argument, `style` (`'backslash'` by default, or `'double'`/`'quote-only'`).
- [#1112] `formatQuery` now escapes the closing quote character inside quoted field names by doubling it (`"` → `""`, `]` → `]]`, `` ` `` → ` `` `) for "sql", "parameterized", and "parameterized_named" formats, including `valueSource: "field"` values and each part split by `fieldIdentifierSeparator`. Previously, field names containing the closing quote produced invalid or injectable SQL. `getQuotedFieldName` accepts a new third argument `escape` (default `true`). "jsonata" and "natural_language" output is unchanged (JSONata has no identifier escape syntax; NL is not executable). Unquoted field names (the default) can't be escaped and are still emitted verbatim.
- [#1112] "parameterized" and "parameterized_named" formats now honor `fieldIdentifierSeparator` (including the "mssql" preset) for both rule fields and `valueSource: "field"` values, matching "sql" output (e.g. `[t].[a]` instead of `[t.a]`).
- [#1112] `formatQuery` now escapes field names in non-SQL formats that have an escape mechanism: "cypher"/"gql" (backtick-quotes non-identifier segments), "gremlin" (escapes `'`/`\` in property keys), "elasticsearch" (escapes `'`/`\` in `in`/`between` field-to-field Painless scripts; other script paths already did), and "mongodb_query"/"mongodb" `$where` expressions (bracket notation for non-identifier segments). Output is unchanged for plain identifiers. The `@react-querybuilder/expr` Cypher/ElasticSearch processors and `@react-querybuilder/datetime` Cypher processor do the same. New exported helpers: `quoteCypherIdentifier`, `escapeSingleQuotedString`, `getJSPropertyAccessor`. "cel", "spel", "sparql", "ldap", and "jsonata" still emit field names verbatim (no escape syntax).
- [#1112] `parseSQL` (`IN`/`NOT IN` and `BETWEEN`/`NOT BETWEEN` with literal values), `parseMongoDB` (`$and`→`between` and `$or`→`notBetween` shortcuts), and `parseJsonLogic` (`in` with literal values) now drop rules whose field isn't in the `fields` option, consistent with all other rule types.
- [#1112] Parser `fields` option (`ParserCommonOptions['fields']`) now accepts the same shapes as the `QueryBuilder` `fields` prop (`FlexibleOptionList<FullField> | BaseOptionMap<FullField>`), so `Field[]` without `value` typechecks. Fields are normalized with `toFullOptionList` before validation.
- [#1112] "diagnostics" export format: rules flagged `UNDEFINED_FIELD` are now marked invalid (`valid: false`, counted in `stats.invalidRules` and `fieldSummary[...].invalidCount`, invalidating ancestor groups). Rules with `valueSource: "field"` are no longer checked for `VALUE_TYPE_MISMATCH` against the field's `inputType`; instead, each referenced field name is checked against `fields` and flagged `UNDEFINED_FIELD` (rule marked invalid) if absent. List values (arrays, or comma-separated strings for `in`/`notIn`/`between`/`notBetween`) are type-checked per element, so e.g. `between` `[18, 65]` on a numeric field no longer reports `VALUE_TYPE_MISMATCH`.
- [#1112] "parameterized_named" format: generated param names replace non-word characters in the field name with `_` (e.g. `t.a` → `t_a_1` instead of `t.a_1`), since dots, spaces, etc. are invalid in named params. Names already taken by another field (e.g. `t_a`) are skipped. Output for plain-identifier field names is unchanged, but `params` keys change for other field names.
- [#1112] `quoteCypherIdentifier` normalizes `\u0060` escape sequences to backticks before doubling, since Neo4j decodes them inside quoted identifiers.
- [#1112] `parseCypher`/`parseGQL` no longer split identifiers that begin with a keyword (e.g. `notes` → `NOT es`, `order` → `OR der`, `index` → `IN dex`), which previously produced wrong rules or an empty result. `true`/`false`/`null` literals are now case-insensitive, `match`/`where`/`return` are accepted as field names, and `NOT x IN [...]` (as emitted by `formatQuery`'s "cypher" format) parses as `notIn`, so "cypher" output round-trips.
- [#1112] `parseSPARQL` no longer returns an empty result for queries using the empty (default) prefix (e.g. `?p :age ?age`), blank nodes (`_:b`), or prefix names containing `-`/`.` (e.g. `my-ns:a`), or for prefixes differing only in case from a declared one (prefix names are case-sensitive). Prefixed names using the empty prefix are now emitted as `:foo` (previously `foo`).
- [#1112] `parseJSONata` no longer imports regular expression literals (e.g. `$contains(f1, /Te.st/i)` or `f1 = /Te.st/`) as `RegExp` objects, which serialized to `{}` (`JSON.stringify`, "parameterized" `params`, "mongodb_query", "jsonlogic") or were stringified with slashes and flags (`"/Te.st/gi"`) by other export formats. In `$contains`, anchored patterns produced by `formatQuery`'s "jsonata" format now round-trip (`/^x/` → `beginsWith`, `/x$/` → `endsWith`, `/^x$/` → `=`, unanchored → `contains`, and `!=`/`doesNot*` under `$not`), with escaped metacharacters unescaped. Other regexes are imported as their pattern string (`"Te.st"`), consistent with `parseMongoDB` and `parseJsonLogic`. Regex flags are not retained.
- [#1112] "spel" export format now escapes regex metacharacters in `contains`/`beginsWith`/`endsWith` (and negated) values, so e.g. `contains "a.b"` no longer matches `"axb"`. As before, `beginsWith` values starting with `^` and `endsWith` values ending with `$` are emitted as raw regexes.
- [#1112] `parseSpEL` now reverses the "spel" export format's full-string `matches` patterns, so string-match rules round-trip: `'.*x.*'` → `contains`, `'^x.*'` → `beginsWith`, `'.*x$'` → `endsWith` (previously `contains ".*x.*"`, `beginsWith "x.*"`, etc.), with escaped metacharacters unescaped. Since `matches` must match the whole string, unanchored, unwrapped patterns (`f matches 'x'`) and `'^x$'` now parse as `=` (`!=` when negated) instead of `contains`. `'^x'` and `'x$'` are still parsed as `beginsWith`/`endsWith`.
- [#1112] "mongodb_query" and "mongodb" export formats now escape regex metacharacters in `contains`/`beginsWith`/`endsWith` (and negated) `$regex`/`$regexMatch` values, so e.g. `contains "a.b"` no longer matches `"axb"`. Values intended as raw regexes are now matched literally.
- [#1112] `parseMongoDB` now reverses those `$regex` patterns, so string-match rules round-trip: escaped metacharacters are unescaped, and `^x$` parses as `=` (`!=` under `$not`) instead of `beginsWith "x$"`. Other patterns are imported as before.
- [#1112] "jsonata" export format now escapes backslashes in string values (previously a value ending in `\` produced an unterminated string literal, and `\"` broke quoting).

## [v8.24.4] - 2026-10-06

### Fixed

- [#1109] Improved tree-shaking for ESM builds. Module-level calls are annotated `/* @__PURE__ */`, `sideEffects` in `react-querybuilder`'s `package.json` now lists only the files that really have side effects, and the `parseCypher` lexer/parser is built on first use rather than at import time. `react-querybuilder`'s development ESM build (`.mjs`) is now emitted as one file per module, and the `/async` and `/history` entry points share those files with the main entry instead of duplicating its code.
- [#1109] Every package's `package.json` now declares `"type": "commonjs"`. This matches how Node.js already treated them and doesn't change module resolution.

## [v8.24.3] - 2026-09-25

### Fixed

- [#1103] `configureRqbStore`'s `addSlice` (used by `injectSlice`) no longer calls `crypto.randomUUID()` directly, instead using `generateID` and its fallbacks. Fixes errors in environments where `crypto` is undefined or lacks `randomUUID` (e.g., React Native/Hermes, insecure browser contexts).

## [v8.24.2] - 2026-09-25

### Fixed

- [#1101] Implemented missing `NativeUndoRedoActions` component for `@react-querybuilder/native`, assigned to the `undoRedoActions` control element by `QueryBuilderNative` so undo/redo works in React Native with the same setup as the web. The controls render whenever `showUndoRedo` is enabled, either explicitly or by a `QueryBuilderHistory` ancestor (from `react-querybuilder/history`); pass `controlElements={{ undoRedoActions: null }}` to opt out. The container is styled with the new `undoRedoActions` key of the `styles` prop.
- [#1101] Accessibility improvements for `@react-querybuilder/native` components. Action elements, not toggles, value editors, and value selectors now expose an `accessibilityRole`, an `accessibilityLabel` derived from their `title`, and an `accessibilityState` reflecting `disabled`. Rule groups expose `role="group"` with their accessible description, and text-based value editors and selectors are no longer editable while disabled.

## [v8.24.1] - 2026-09-20

### Added

- Documented offical [SolidJS](https://www.npmjs.com/package/solid-querybuilder), [Svelte](https://www.npmjs.com/package/svelte-querybuilder), and [Vue.js](https://www.npmjs.com/package/@react-querybuilder/vue) ports in `react-querybuilder` README.md.

## [v8.24.0] - 2026-09-15

### Added

- [#1099] New "ungroup" operation, which replaces a group with its own rules in the parent group.
  - Set `showUngroupButtons` on `QueryBuilder` to display an "Ungroup" button on each non-root group header. The button renders with the new `ungroupAction` control element (defaults to `ActionElement`), the `ruleGroup-ungroup` standard classname, and the `ungroupRuleGroup` translation (default label `⊟`). Compatibility packages ship with matching icons where possible.
  - The new `onUngroup` prop is invoked before the operation is applied, receiving the group, its path, the current query, and the prospective next query. Return `false` to cancel or a query object to apply instead—useful for intercepting groups with `not: true`, since ungrouping discards that property.
  - New `ungroup`/`ungroupInPlace` query tools and a `QueryManager#ungroup(pathOrID, options?)` method. Independent combinator queries keep their alternation, and an empty group is removed along with its adjacent combinator. The new `"target-not-a-group"` abort reason reports a target that is a rule rather than a group.
  - `createQueryActions` gains an `ungroupRuleGroup` handler, and `QueryActions` (passed to every subcomponent) gains a method of the same name.

### Fixed

- The pragmatic-drag-and-drop adapter no longer re-registers drag/drop targets when a rule or group's path changes, which could reset hover state mid-drag.

## [v8.23.1] - 2026-08-19

### Fixed

- [#1092] `parseSpEL` no longer drops parentheses around an `or` group on the left side of an `and` (e.g. `(a or b) and (c or d)`).

## [v8.23.0] - 2026-08-14

### Changed

- Minor `QueryManager` behavior changes:
  - `subscribe` listeners now receive a `SubscriptionChange` object (`{ query, config }`, both booleans, at least one `true`) describing what changed. Zero-argument listeners (including `useSyncExternalStore`'s `onStoreChange`) are unaffected.
  - `reconfigure` inside a `batch` defers its notification into the batch's single notification (one `{ query: true, config: true }` instead of two). Options still apply immediately—`getConfigVersion()` increments right away and the change survives a rollback, as does the deferred notification.
  - `reconfigure` is now a no-op when the resolved configuration is unchanged: nothing re-derived, no version bump, no notification. Equality is structural for data, by identity for functions (see `optionsEqual` below), so options objects rebuilt each render no longer force a reconfigure—memoize callbacks to benefit. The gate compares the _merged_ options (or the replacement, under `{ replace: true }`).
  - `QueryManager` instances can now be wrapped in a `Proxy`. Internal state moved from `#private` fields (unreachable through a proxy, throwing `TypeError: Cannot read private member`) to a single symbol-keyed, non-enumerable own property. Public contract unchanged: `Object.keys()`, spread, and `JSON.stringify()` behave as before. The state bag is unexported, undocumented, and **not** a supported access path; its contents may change in any release. It also carries a non-enumerable `__v_skip` property so Vue's `reactive()` leaves manager internals unproxied—core's only framework-specific concession, and it avoids a Vue peer dependency.

### Added

- New `@react-querybuilder/core` query management utilities
  - `optionsEqual(a, b)` reports whether two `QueryManagerOptions` objects describe the same configuration, and `valuesEqual(a, b)` is the underlying comparison—arrays and plain objects by value (descending into nested objects like `history` and `translations`), everything else, functions included, by identity. `QueryManager#reconfigure` uses it to gate itself; it is exported for adapters that want to decide whether to call `reconfigure` at all.
  - `SubscriptionChange`, the payload type passed to `QueryManager#subscribe` listeners.
  - `QueryManager#getRuleDefaultOperator(field)`, `QueryManager#getRuleDefaultValue(rule)`, and `QueryManager#getFieldMap()` expose derivations that were previously private.
  - `shouldCoalesce(prevSig, nextSig, prevAt, now, coalesceMs?)` is the history-coalescing predicate `QueryManager` applies internally. `QueryManager` now calls it rather than duplicating the rule.
  - `controlKeys`, `controlPropKeys`, and `controlKind` describe the query builder's controls as runtime data. `controlPropKeys` lists every prop each control receives. `controlKind` reports which bulk override (`actionElement`/`valueSelector`) applies to each control, replacing name-suffix sniffing such as `key.endsWith('Action')`. Compile-time gates in `react-querybuilder` fail the build if either drifts from the React prop types or from `defaultControlElements`.
  - `DefaultFieldProp` and `DefaultOperatorProp` name the union types of `QueryManagerOptions`' `getDefaultField`/`getDefaultOperator`, so callers building those values conditionally can annotate the intermediate instead of casting. The option fields are retyped to the aliases, which is structurally identical.
  - The query tools (`add`, `update`, `remove`, `move`, `insert`, `group`) and `createQueryActions` accept `freeze: false` to skip immer's auto-freeze on the returned query, and `QueryManagerOptions` accepts the option of the same name to skip every deep freeze the manager applies—the query, the field list, the field map, and the combinator list. Both default to `true`, so nothing changes unless you opt out. Intended for frameworks that wrap objects in proxies (Vue `reactive`, Solid stores), which cannot accept frozen input. The `*InPlace` tools never freeze, so the option is inert for them. The shallow copy returned by `QueryManager#getOptions()` is frozen either way. `setAutoFreeze` is re-exported from immer as a process-wide escape hatch for consumers mixing the query tools with their own `produce` calls.
  - A new `/derivations` subpath export (`@react-querybuilder/core/derivations`) provides the pure, framework-agnostic subset of the root surface: everything except `QueryManager` and `formatQuery` (the parsers already have subpaths of their own). Every binding is identical to the root's, so the subpath is purely a bundle-size guarantee for framework adapters that own their own state and never construct a manager. A post-build check gates the exclusion against the built output.
- Documentation: a new "Framework adapter API" page lists the headless derivations that non-React ports depend on. These are semver-covered public API, and a new test locks the full export surface of `@react-querybuilder/core` against both accidental removal and accidental addition.

## [v8.22.5] - 2026-08-11

### Fixed

- [#1084] Optional peer dependencies no longer appear in published type declarations. Consumers who typecheck with `skipLibCheck: false` previously got `TS2307 Cannot find module 'drizzle-orm'` (and similar for `sequelize`, `@tanstack/db`, `json-rules-engine`, `node-rules`, and `rulepilot`) without installing packages they never used. The affected annotations now use local structural stand-ins or infer the library's types from caller-supplied arguments, so the exact types are still produced when the peer _is_ installed.
  - `@react-querybuilder/core`: `defaultRuleGroupProcessorDrizzle` is typed with the new `DrizzleWhereCallback`, which is generic over the operators object you pass it—so its result is still Drizzle's own `SQL | undefined`, derived from your installation. New exports `DrizzleOperatorsLike` and `SequelizeWhereOptionsLike`; `defaultRuleGroupProcessorSequelize` now returns the latter, which remains assignable to Sequelize's `WhereOptions`. The `"tanstack_db"` where-callback's return type is now `unknown`, matching TanStack DB's own `WhereCallback`, which returns `any`.
  - `@react-querybuilder/core` now depends on `@types/json-logic-js` (a types-only package with no runtime code), so the `JsonLogic*` types and `RQBJsonLogic` resolve without installing `json-logic-js` itself, which remains an optional peer dependency.
  - `@react-querybuilder/rules-engine`: the `"json-rules-engine"`, `"node-rules"`, and `"rulepilot"` export targets are typed with new structural equivalents—`RETopLevelCondition`, `RERuleProperties`, `REOperatorEvaluator`, `RENodeRulesRule`, `RERulePilotRule`, `RERulePilotCondition`, and friends—each assignable to its counterpart in the corresponding library.
  - `@react-querybuilder/dnd`: `UseReactDnD`/`DndProp` and the `DndKitExports`/`PragmaticDndExports` adapter parameters are typed with new structural stand-ins (`ReactDnDExports`, `RdndBackendFactory`, etc.) instead of `typeof import('react-dnd')` and friends. The real exports of `react-dnd`, `react-dnd-html5-backend`, `react-dnd-touch-backend`, `@dnd-kit/core`, and `@atlaskit/pragmatic-drag-and-drop` are still assignable to them, but `UseReactDnD` now describes only the members the adapter actually uses rather than the entire `react-dnd` module.

## [v8.22.4] - 2026-08-07

### Fixed

- `ValueEditor` now assigns the rule's `title` to each input/selector of a `between`/`notBetween` bound pair, not just their wrapper element. Previously those controls had no accessible name, failing the WCAG level A `label` and `select-name` rules.

## [v8.22.3] - 2026-08-06

### Fixed

- [#1082] `QueryManager#reconfigure(options, { replace })` updates a manager's configuration in place—propagating new `translations`, `fields`, `operators`, etc.—while keeping the current query, the undo/redo history, and all subscribers. Incoming options are shallow-merged over the current ones unless `replace` is `true`. Companion methods `getOptions()` and `getConfigVersion()` were added as well, and `useQueryManager` now re-renders when a manager is reconfigured.

## [v8.22.2] - 2026-08-05

### Fixed

- `ShiftActionsProps` includes event and context parameters for `shiftUp`/`shiftDown` methods.
- `QueryManager` accepts `translations`, enabling it to produce correct placeholder values for `fields`, `operators`, and `values` lists.

## [v8.22.1] - 2026-08-04

### Fixed

- Added missing `deriveQueryBuilderClassNames` utility in `@react-querybuilder/core`. Derives the query builder's own wrapper classname (including the conditional `disabled`/`valid`/`invalid` classes), joining the other classname derivations. `useQueryBuilderSchema` now uses it instead of composing that classname itself.

## [v8.22.0] - 2026-08-03

### Added

#### History tracking (undo/redo)

- [#1072] [Undo/redo support](https://react-querybuilder.js.org/docs/tips/undo-redo) through the new `react-querybuilder/history` entry point. Recording is opt-in, and nothing is added to the main bundle unless the entry point is imported. This works in controlled or uncontrolled mode—no need to lift the query into your own state.
  - `QueryBuilderHistory` records history for descendant query builders and supplies the undo/redo controls. The new `showUndoRedo` prop displays them at the end of the outermost group's header, rendered by the new `undoRedoActions` control element (which uses `actionElement` for the buttons themselves) and configurable via the new `undo`/`redo` translations and `undoRedoActions`/`undoRedoActions-undo`/`undoRedoActions-redo` classnames. `showUndoRedo` defaults to `true` for query builders descending from `QueryBuilderHistory` (pass `showUndoRedo={false}` on either component to opt out); it otherwise defaults to `false`. Compatibility packages use icons from their respective icon packages where appropriate.
  - `useQueryBuilderHistory(qbId)` returns `{ undo, redo, clear, canUndo, canRedo, past, future }` for custom controls. It does not need to be rendered beneath a `QueryBuilder`, so external toolbars and keyboard shortcut handlers can drive a query builder's history knowing only its `qbId`.
  - Consecutive changes to the same property of the same rule are coalesced into a single undo step, so typing a value produces one history entry instead of one per keystroke. Configurable with `coalesceMs` (default `500`; `0` disables), alongside `maxHistory` (default `50`). Structural changes—adding, removing, moving, or reordering rules and groups—never coalesce.
  - New `qbId` prop assigns a stable identifier to a query builder within the internal Redux store, making it addressable from outside its own component tree. If another _mounted_ query builder is already using the same identifier, the new one falls back to a generated identifier and logs an error in non-production modes.
  - New `preserveQueryStateOnUnmount` prop retains a query builder's query (and history) after it unmounts, so a subsequent query builder with the same `qbId` resumes where the previous one left off.
  - `schema.dispatchQuery` accepts an optional second parameter (`{ fromHistory }`) so history-originated updates can be distinguished from user edits.
  - New `getDispatchQueryById(qbId)` export returns the `dispatchQuery` function for a mounted query builder, applying a query exactly as a user edit would (including firing `onQueryChange`, so it works in both controlled and uncontrolled mode). This is how undo/redo applies restored queries, and it makes external controls possible without hoisting query state.
  - New `signatureOf(prev, next)` utility, alongside the `structuralSignature` and `unchangedSignature` constants, describes _what changed_ between two queries as a short string. It backs the coalescing logic and is exported from `@react-querybuilder/core`.

#### Query management

- [#1078]/[#1079] [`QueryManager`](https://react-querybuilder.js.org/docs/utils/query-management#query-manager), a stateful, chainable wrapper around the [query tools](https://react-querybuilder.js.org/docs/utils/query-management#query-tools). Each method takes the same arguments as its query tool counterpart minus the leading `query` parameter. Accepts the same `fields`, `operators`, `combinators`, `getDefault*`, `resetOnFieldChange`/`resetOnOperatorChange`, `maxLevels`, `getInputType`, and `getSubQueryBuilderProps` configuration as the `QueryBuilder` component, plus `respectDisabled` (default `true`) and `queryDisabled`. No React dependency.
  - **State and factories**: `getQuery`/`setQuery`, `createRule`/`createRuleGroup`, `validate`, `format`, and `clone(options?)` (an independent manager with the same configuration and query, optionally regenerating every `id`).
  - **Subscriptions and batching**: `subscribe(listener)` returns an unsubscribe function; it and `getQuery` are bound to the instance, so both can be passed directly to `useSyncExternalStore`. `batch(fn)` defers history recording and notification until `fn` returns—one undo step, one notification—and restores the pre-batch state if `fn` throws. Batches may be nested; `undo`/`redo`/`clearHistory` may be called inside one, in which case the batch records no entry of its own.
  - **Undo/redo**: opt in with the `history` option (`true` or `{ maxHistory, coalesceMs }`) for `undo`, `redo`, `canUndo`, `canRedo`, `clearHistory`, and `getHistory`. Coalescing, `maxHistory` (default `50`), and `coalesceMs` (default `500`) match the `react-querybuilder/history` entry point; `defaultMaxHistory`, `defaultCoalesceMs`, and `QueryHistoryOptions` are exported from `@react-querybuilder/core` and shared by both.
  - **Strict mode**: opt-in `strict` throws a `QueryManagerError` (carrying a `code` and the full abort `info`) when a mutation's target can't be used, instead of failing silently. `onInvalidTarget` observes aborts without changing control flow. Both are configurable on the constructor and per call.
  - **Traversal and lookup**: `walk(options?)` is a generator yielding every rule and group—depth-first, pre-order, from the root—as `QueryNode` objects (`{ node, path, parent }`), with `WalkOptions` to restrict traversal to a subtree (`from`) and/or to rules or groups only (`rulesOnly`, `groupsOnly`). Also available as `rules()`, `groups()`, `find()`, `filter()`, and `[Symbol.iterator]()`, so a manager can be spread or used in `for...of`. The query-taking path utilities are methods minus their trailing `query` parameter (`findPath`, `findID`, `getPathOfID`, `pathIsDisabled`), joined by `getNode`, `getRule`, `getGroup`, and `getParent`, which accept a `Path` or an `id` and narrow the result, returning `null` when the target can't be resolved or is of the wrong kind. Lookups are backed by an `id`-to-`Path` index built once per query, so they are constant time rather than a tree walk; `validate()` results are cached the same way, meaning a custom `validator` with side effects may run fewer times than before.
  - **Configuration accessors**: `getFields` and `getCombinators` (the normalized top-level option lists, needed to populate selectors), `getFieldData`, `getOperators`, `getValueSources`, `getMatchModes`, `getValues`, and `getValueEditorType`. `getRuleContext(pathOrID)` resolves all of them for a single rule along with its `inputType`, `subQueryBuilderProps`, and validation result, and `getRuleGroupContext(pathOrID)` does the same for a group (combinator resolution, combinator-based classname, independent-combinator detection, and validation result—note that a group has no field-level validator fallback). Both return `null` when the target can't be resolved or is of the wrong kind.
  - **Inspection and conversion**: `isIC()`, `signatureOf(other)`, `diagnostics()` (shorthand for `format('diagnostics')`), and `toJSON()` (so `JSON.stringify(manager)` matches `JSON.stringify(manager.getQuery())`). `toIC()`/`fromIC()` return a _new_ manager with the query converted to or from the independent combinators structure, leaving the original unmodified, and `transform(options?)` runs `transformQuery` against the current query and returns its result directly, since the output may no longer be a valid query.
  - **`useQueryManager`** subscribes to a `QueryManager` and returns a `[query, manager]` tuple, re-rendering when the query changes. Pass an existing manager, or a query and options to have one created on the first render (and never recreated). Unlike the other hooks it does not use Redux and need not be rendered beneath a `QueryBuilder`, so it suits headless or fully custom interfaces; queries managed this way are correspondingly invisible to `useQueryBuilderQuery`, `useQueryBuilderSelector`, `useQueryBuilderHistory`, and `getDispatchQueryById`.
- [#1079] The logic behind the `QueryBuilder` component is now available as framework-agnostic utilities in `@react-querybuilder/core`, shared with the React hooks rather than duplicated by them. An implementation in another framework can reuse the precedence and policy rules instead of reimplementing them.
  - **Rule and group configuration**: `deriveRuleContext` and `deriveRuleGroupContext` (backing `useRule`/`useRuleGroup` and `QueryManager`'s context accessors), plus the precedence resolvers `resolveOperatorList`, `resolveDefaultOperator`, `resolveValueEditorType`, `resolveValueList`, and the `createRule`/`createRuleGroup` factories, all shared with `useQueryBuilderSetup`.
  - **Classnames**: `deriveRuleClassNames`, `deriveRuleGroupClassNames`, `deriveRuleOuterClassName`, `deriveRuleGroupOuterClassName`, and `deriveRuleClassName` (a single key). Composition is declared as data—each derived classname names its contributing `controlClassnames` keys and any state-dependent classes—so conditional elements go through the same path as everything else and any implementation produces identical `class` attributes. (A group's wrapper reflects fewer states than a rule's: `dndOver`, `dndCopy`, `dndDropNotAllowed`, and `hasSubQuery` are rule-only, so the two condition sets are declared separately.)
  - **Value editors**: `getValueEditorReset`, `getMultiValueUpdate`, `coerceBigIntValue`, `coerceInputType`, and `isBetweenOperator` for `useValueEditor`; `getValueSelectorUpdate` and `normalizeValueSelectorValue` for `useValueSelector`. Both hooks keep their signatures and return shapes; only the effect that applies the value reset remains React-specific.
  - **Mutations**: `createQueryActions` builds the six mutations a query builder performs (`addRule`, `addGroup`, `propChange`, `removeRuleOrGroup`, `moveRule`, `groupRule`) as pure functions of the current query, each returning the next query or `undefined` when aborted. It owns the policy surrounding the query tools—disabled gating, the confirmation callback protocol (including the replacement-node and replacement-query return values), `maxLevels`, and `LogType` events—so `useQueryBuilderSchema` now supplies only the Redux storage around it.
  - **Miscellaneous**: `derivePathInfo` computes the path and disabled state of each child of a group (`usePathsMemo` wraps it), and `resolveCandidateQuery` applies the controlled/uncontrolled precedence a query builder uses to decide what to render.
  - Two behaviors that had drifted between `useQueryBuilderSetup` and `QueryManager` are now consistent, with the component's taken as canonical: a `getDefaultField` function returning a falsy value leaves the first field in place (rather than producing an empty `field`), and `createRuleGroup` generates the group's `id` before any contained rule's.
- [#1078] Query tools accept an `onAbort` callback, called with an `AbortInfo` object (`reason`, `operation`, `pathOrID`) when an operation returns the query unmodified. Because the tools return the original query whether the target was invalid or the operation simply had nothing to do, this is the only way to tell the two apart. The tools themselves still never throw. `remove` accordingly gains an optional third `options` parameter.
- [#1078] Query tools accept opt-in guard options that block a mutation before it is attempted, reported through `onAbort` with the new reasons `"target-disabled"`, `"parent-disabled"`, and `"max-levels-exceeded"`: `respectDisabled` aborts when the target (or, for `add`/`insert`, the parent) is disabled, either directly or by descending from a disabled group; `queryDisabled` aborts every mutation; and `maxLevels` caps the depth at which a group may be added, leaving rules unaffected. Since `disabled` is a property of the query itself, honoring it is a matter of data integrity—a query saved with a locked rule stays locked when reloaded—though updating a node's own `disabled` property is always permitted, since that is the only way to re-enable it. All three default to off, preserving the existing behavior of the standalone tools, while `QueryManager` enables `respectDisabled` by default to match the `QueryBuilder` component. `getGuardAbortReason` and `exceedsMaxLevels` are exported so a UI layer can apply the same rules before running its own logic.

#### Miscellaneous

- [#1070] [Migration guide](https://react-querybuilder.js.org/docs/tips/migrate-from-raqb) for [`react-awesome-query-builder`](https://github.com/ukrbublik/react-awesome-query-builder) (RAQB). The conversion tools themselves (`parseRAQB`, `parseRAQBFields`, `formatRAQBFields`, and `defaultRule[Group]ProcessorRAQB`) live in the standalone [`@react-querybuilder/migrate-raqb`](https://github.com/react-querybuilder/migrate-raqb) package.

### Fixed

- [#1079] `move`/`moveInPlace` no longer produce malformed queries when moving or cloning a rule/group to certain destinations within a query using independent combinators. Destination paths that identified a rule (an even index) could splice a rule into a combinator slot, breaking the rule/combinator alternation for everything after it—usually duplicating one rule and dropping another's combinator. Destination paths that identified a combinator (an odd index) are still interpreted as "insert after the preceding rule", and now resolve to the same location as the next even index, which also makes moves onto a combinator adjacent to the source a no-op instead of a corruption.
- [#1079] `move`/`moveInPlace` and `group`/`groupInPlace` no longer throw when the destination is inside the subtree being moved. The operation now aborts with `"destination-not-found"`.
- [#1079] `update`/`updateInPlace` no longer throw when setting `"combinator"` at a path that does not resolve (or whose parent is a rule) in a query using independent combinators. The operation now aborts with `"target-not-found"`.
- [#1079] `remove`/`removeInPlace` now report `"target-not-found"` for an unresolvable path in a query using standard combinators.
- [#1079] `moveRule` and `groupRule` now abort when the source path no longer resolves. Previously the `onMoveRule`/`onMoveGroup`/`onGroupRule`/`onGroupGroup` callback was invoked with `null` (despite the parameter being typed non-null) and `onQueryChange` fired with an unchanged query, even though the underlying operation was always a no-op.
- [#1072] Query state is now removed from the internal Redux store when the last query builder using a given identifier unmounts. Previously it was retained for the lifetime of the page. Pass the new `preserveQueryStateOnUnmount` prop to opt out.
- [#1072] The `react-querybuilder/async` entry point now shares the internal Redux store and React contexts with the main bundle instead of bundling its own copies, so `useAsyncOptionList` and the query builder rendering it operate on the same state.

## [v8.21.2] - 2026-07-27

### Fixed

- [#1068] Subqueries generated for a rule's `match` mode now assign a distinct element alias per nesting level (`elem_alias`, `elem_alias_1`, ...) in the "sql", "parameterized"/"parameterized_named", "cel", and "drizzle" formats. Previously every level reused the same `elem_alias` binding, so a subquery nested within another subquery silently shadowed its parent's binding, making the outer element unreachable from the inner predicate. Output for non-nested subqueries is unchanged.

## [v8.21.1] - 2026-07-27

### Added

- Params for `prepareOptionList` are now accepted in `getOptionListsAsync` and passed directly to `prepareOptionList` when called.

### Fixed

- [#1067] Refactored SCSS to avoid `if()` deprecation warnings.

## [v8.21.0] - 2026-07-25

### Added

#### Miscellaneous

- [#1059] The `update`/`updateInPlace` query tools can now update multiple properties of a rule or group in a single call, either with a property-to-value map (`update(query, { valueSource: 'field', value: 'otherField' }, pathOrID)`) or with parallel arrays of property names and values (`update(query, ['valueSource', 'value'], ['field', 'otherField'], pathOrID)`). Properties are applied in a canonical order (`field`/`operator`/`valueSource` before `value`) so an explicitly-provided `value` is never reset by a change to one of those properties. The original single-property signature is unchanged.

#### Expressions

- [#1059] New `@react-querybuilder/expr` package adding arithmetic/function expression support to rules—either side of a rule can hold a recursive expression tree (e.g. `price * quantity`), though the bundled UI builds a full tree only on the right-hand side; on the left-hand side it wraps the field in a function, where the field is the function's first (governing) argument and any further arguments are edited as nested expressions.
  - Core additions: a recursive `ExpressionNode` type (`field`/`value`/`func` nodes), a new `lhs` property on `RuleType` for left-hand side expressions, and a new `"expression"` `valueSource` (the right-hand side node is stored in `value`). Core preserves these nodes but does not interpret them.
  - Functions—including the arithmetic operators `+ - * /`—are modeled with metadata (`ExpressionFunctionMeta`, an optional `label` and `arity`) kept separate from per-format serializers, mirroring the datetime package's format-specific processors. Ships with `defaultFunctionMeta` (`add`/`subtract`/`multiply`/`divide`, `min`/`max`, `mod`, `abs`, `upper`/`lower`), matching `defaultSQLSerializers`/`defaultParameterizedSerializers`/`defaultJsonLogicSerializers` maps, and a `mergeFunctionMeta` helper for extending the metadata. SQL serializers may vary by dialect preset (e.g. `min`/`max` emit `LEAST`/`GREATEST`, overridden to `MIN`/`MAX` for the `sqlite` preset).
  - `formatQuery` rule processors for every export format that can represent computed operands: "sql", "parameterized"/"parameterized_named", "jsonlogic", "cel", "spel", "cypher"/"gql", "sparql", "jsonata", "mongodb_query" (and the deprecated "mongodb"), "elasticsearch", "natural_language", "drizzle", "sequelize", and "tanstack_db". Use the ready-made `expressionRuleProcessor*` bound to the built-ins (e.g. `expressionRuleProcessorSQL`, `expressionRuleProcessorDrizzle`), or build a custom processor with the matching `getExpressionRuleProcessor*` factory, each accepting a serializer registry merged over that format's defaults. Expression rules support scalar comparisons, `null`/`notNull`, and `between`/`notBetween` (with expression bounds); rules without expressions, with an unsupported operator, or missing the required `context`, fall back to the stock processor. String-match operators (`contains`, `beginsWith`, `endsWith`, and their negations) support expression operands—an expression RHS (search term) and/or LHS—for every export format except "tanstack_db", each emitting that dialect's native construct ("tanstack_db" omits such rules since its `like` needs a static pattern, and "sequelize" omits a string-match rule whose search term is a bare field reference). The library-backed formats need the same `context` helpers their stock processors need (`drizzle`: `columns`/`drizzleOperators`; `sequelize`: `sequelizeOperators`/`sequelizeWhere`/`sequelizeLiteral`/`sequelizeCol`; `tanstack_db`: `tanStackDbOperators`/`_tanstackDbRefs`/`_tanstackDbPrimaryRef`). The default JsonLogic serializers emit stock operators except for `abs`/`upper`/`lower`, whose runtime implementations are exported as `jsonLogicExpressionOperators` for registration on your `json-logic-js` instance.
  - `createExpressionValidator` returns a `QueryValidator` that flags rules with invalid expressions (unknown function, arity mismatch, empty field reference) for use as `formatQuery`'s `validator` option (annotating "diagnostics" output and skipping invalid rules) or a `<QueryBuilder>` `validator` prop. `validateExpression` is also exported for one-off checks.
  - React components live in the separate `@react-querybuilder/expr/ui` entry point (the root is non-React/server-safe). `QueryBuilderExpressions` wraps a `QueryBuilder`, integrating expressions through the standard controls rather than a bespoke toggle: the right-hand side surfaces the new `"expression"` value source in the value-source selector (selecting it seeds an editable function node rendered by a nested `ExpressionEditor`), and the left-hand side can optionally wrap a rule's field in a function via a selector in front of the field selector—the field becomes the function's first (governing) argument, still driving operator/value selection and validation, while any additional arguments are edited as nested `ExpressionEditor`s—gated per field/operator by the `allowFunctionsOnLHS` prop. Inherited compatibility/theme controls continue to render non-expression rules, and `parseNumbers`/`inputType` are threaded into expression literal inputs.
  - Expression trees can reference a named query parameter via a new `"parameter"` `ExpressionNode` (`{ kind: 'parameter', parameter: string }`), mirroring the core `"parameter"` value source. Every format serializes it consistently with core: "sql"/"parameterized"/"parameterized_named" (and "sequelize") emit a prefix-adjusted bind reference (`parameterized_named` registers the key with a `null` placeholder, respecting `paramsKeepPrefix`; positional "parameterized" pushes nothing), "cel"/"spel" emit a bare identifier, and all other formats emit the name as a literal. The bundled `ExpressionEditor` renders a `<select>` of the `parameters` passed through `QueryBuilderExpressions` (falling back to a text input when none are supplied), and `validateExpression` flags an empty parameter name.
  - [#1066] Import support (parsing): every parser whose export format can represent expressions gains a `getExpression` option—the inverse of that format's expression serializers—that converts arithmetic/function operands on either side of a comparison into `ExpressionNode` trees. Supply the ready-made `expressionParser*` from `@react-querybuilder/expr` (or build one with the matching `getExpressionParser*` factory, which takes an inverse registry merged over that format's `default*Inverse`). An expression right-hand side becomes the rule's `value` with `valueSource: "expression"`; an expression left-hand side sets `field: ""` and stores the tree in `lhs`; inclusive-`between`/`notBetween` bounds become a two-element `value`. Unknown operators/functions, arity mismatches, and unknown field leaves cause the rule to be dropped. Each parser also gets a new `@react-querybuilder/core/parse*` subpath re-exporting its internals so `@react-querybuilder/expr` can supply the handler without a runtime dependency cycle. Supported parsers are `parseSQL`, `parseJsonLogic`, `parseJSONata`, `parseMongoDB`, `parseCEL`, and `parseSpEL`, with format-specific nuances:
    - `parseSQL`: ambiguous SQL spellings collapse to a single function (`%`/`MOD` → `mod`, `LEAST`/`MIN` → `min`, `GREATEST`/`MAX` → `max`); operators with no mapping (`^ | & << >> DIV`) drop the rule. Its subpath additionally re-exports `evalSQLLiteralValue`.
    - `parseJsonLogic`: the stock arithmetic operators (`+ - * / %`), `min`/`max`, and the custom `abs`/`upper`/`lower` operations map back to their `fn` keys.
    - `parseJSONata`: the stock arithmetic operators (`+ - * / %`) and the built-in functions `$abs`/`$min`/`$max`/`$uppercase`/`$lowercase` map back to their `fn` keys.
    - `parseMongoDB`: only `$expr` operands are routed through the handler (bare field references and literals fall through to the stock logic); the aggregation operators `$add`/`$subtract`/`$multiply`/`$divide`/`$min`/`$max`/`$abs`/`$mod`/`$toUpper`/`$toLower` map back to their `fn` keys.
    - `parseCEL`: infix arithmetic (`+ - * / %`) and the emulated `min`/`max` conditional templates are recovered; `abs`/`upper`/`lower` are not invertible (the CEL grammar cannot parse the constructs their exporters emit).
    - `parseSpEL`: infix arithmetic (`+ - * / %`) plus method and function calls are recovered—instance methods (`.toUpperCase()`/`.toLowerCase()` → `upper`/`lower`, with the receiver as the sole argument), `T(...)` static calls (`T(java.lang.Math).abs/min/max(...)`), and bare function calls (`myFunc(a, b)`). The `SpELInverse` registry accordingly gains `functions` and `methods` maps alongside `operators`, so custom calls can be mapped too. Note that `min`/`max` are exported as nested binary calls, so re-importing three or more arguments yields nested two-argument calls rather than a single variadic call.
  - Demo: new "Enable expressions" option wraps the live query builder with `QueryBuilderExpressions`.

#### Parameters

- [#1065] New `"parameter"` value source, letting a rule compare a field against a named query parameter (placeholder) instead of a literal value or another field. Enable it by including `"parameter"` in a field's `valueSources` (or the `getValueSources` prop); the rule's `value` holds the selected parameter name.
  - New `QueryBuilder` prop `getParameters`. When provided and returning a non-empty option list, the value editor renders a `<select>` of these parameter names (a multiselect for `in`/`notIn` operators); when nullish or empty, it falls back to a free-form text input. Names should be specified without a prefix (e.g. `[{ name: 'p1', label: 'Param 1' }]`).
  - `formatQuery` understands the `"parameter"` value source across formats: SQL emits the prefix-adjusted name inline (`f1 = :p1`), "parameterized" emits it inline without pushing to `params`, "parameterized_named" registers it as a `params` key with a `null` placeholder value (respecting `paramsKeepPrefix`; `null` rather than `undefined` so the key survives `JSON.stringify`), and "cel"/"spel"/"jsonlogic" treat it as an identifier/variable reference (other formats emit it as a literal). The existing `paramPrefix` option controls the emitted prefix, and stored names already carrying the prefix are left as-is. String-match operators (`contains`/`beginsWith`/`endsWith` and their negations) concatenate the `%` wildcards around the bind reference (e.g. `firstName like :p1 || '%'`), keeping the wildcards out of the bound value; `in`/`notIn` and `between`/`notBetween` emit one reference per value.
  - New `formatQuery` option `getParameters` (matching the prop) enables validation: rules referencing a name not in the list are treated as invalid.
  - `@react-querybuilder/datetime` supports the `"parameter"` value source. Its datetime-aware rule processors delegate `"parameter"`-source date rules to the corresponding core `defaultRuleProcessor*` (bypassing date materialization) so the parameter reference is serialized identically to core across every export format, and `QueryBuilderDateTime`'s value editor renders the standard parameter `<select>` (from the `getParameters` prop) instead of the date/time editor.
  - [#1066] `parseSQL` gains a `parseParameters` option (`true` or `{ prefix?: string | string[]; positional?: boolean }`, default prefix `":"` with positional placeholders enabled)—the inverse of the export `"parameter"` handling—that recognizes bind placeholders and imports them as the `"parameter"` value source. Named placeholders (`:p1`) use the name; positional placeholders (`?`) become a 1-based ordinal name.

### Fixed

- [#1061] SpEL export format now produces full-string regular expression match patterns.
- [#1064] SpEL export format is now verified by integration tests that run against a real SpEL engine.

## [v8.20.2] - 2026-06-25

### Added

- [#1053] New `@react-querybuilder/datetime/ui` entry point containing all React components and utilities (`QueryBuilderDateTime`, `RelativeDateTimeValueEditor`, the relative-date mode controllers, etc.).

### Changed

- [#1053] **Breaking:** React-related exports must now be imported from `@react-querybuilder/datetime/ui` instead of the package root. The root and per-library entry points (`/dayjs`, `/date-fns`, `/jsdate`, `/luxon`) no longer import `react` or `react-querybuilder`, so their rule/value processors can be used in non-React/server environments. (`react` and `react-querybuilder` are now optional peer dependencies; `@react-querybuilder/core` is required.)
- [#1053] `QueryBuilderDateTime` now uses the native JavaScript `Date` API by default instead of `dayjs`. Override with the `dateTimeAPI` prop.

### Fixed

- [#1053] Reverted `dayjs` to an optional peer dependency for `@react-querybuilder/datetime`. It was accidentally made a direct dependency in [v8.19.0](#v8190---2026-06-07).

## [v8.20.1] - 2026-06-18

### Added

- [#1050] Automated npm publish. No changes to packages from previous version.

## [v8.20.0] - 2026-06-17

### Added

- [#1049] New opt-in `queryBuilder-responsive` class, now included in the default stylesheet. Apply it via the `controlClassnames` prop (or to any ancestor element) to let rule and group header rows wrap onto multiple lines—with a hanging indent for the wrapped content—instead of overflowing when horizontal space runs short. No media or container queries are involved, so the layout reflows based on the actual available width, even for deeply nested groups. These styles are intentionally minimal and only lightly opinionated; think of them as a convenient starting point for responsive behavior rather than a canonical or prescribed approach, and feel free to override or replace them to suit your design.
- [#1049] New `dragHandleAttributes` prop on the `DragHandle` component. The `@dnd-kit` adapter uses it to pass drag-handle ARIA attributes and sensor listeners through as JSX props; its `useRuleDnD`/`useRuleGroupDnD` hooks now return a `dragHandleAttributes` object.

### Changed

- [#1048] The `@dnd-kit` adapter now applies drag-handle ARIA attributes and sensor listeners as JSX props (via `dragHandleAttributes`) instead of through imperative DOM manipulation. Custom `dragHandle` components used with the dnd-kit adapter must now spread `dragHandleAttributes` onto their root element to remain draggable. Disabled rule groups now expose drag-handle ARIA attributes (without activator listeners).

### Fixed

- [#1049] `useAsyncOptionList` no longer recomputes cache validity during render or includes it in its effect dependencies, avoiding redundant option-list refetches when a cached entry expires (cache TTL is still enforced by the loader).

## [v8.19.1] - 2026-06-10

### Added

- [#1047] New `showBranches` prop on `RulesEngineBuilder`, with accompanying styles.
- [#1047] New `showShiftActions` prop on `RulesEngineBuilder`, with accompanying component and styles.
- [#1047] `RulesEngineBuilder` consequent types can now define editable `properties`. When a `consequentTypes` option carries a `properties` array (`ConsequentPropertyDef[]`), the built-in `ConsequentBuilderBody` renders an input (`"text"`, `"textarea"`, `"number"`, `"checkbox"`, or `"select"`) for each one, storing the values on the consequent under `params[name]`. New types: `ConsequentTypeOption`, `FullConsequentTypeOption`, `ConsequentPropertyDef`, and `ConsequentPropertyInputType`.
- [#1047] New `addConsequentToNewConditions` prop on `RulesEngineBuilder`. When `true`, newly added conditions are seeded with a consequent of the default consequent type for that condition.

### Fixed

- [#1047] In `RulesEngineBuilder`, the top-level "Add condition" button is not hidden when `allowNestedConditions` is `false`.

## [v8.19.0] - 2026-06-07

### Added

- [#1045] Relative date/time value support in `@react-querybuilder/datetime`.
  - New `RelativeDateTimeValueEditor` component. Relative mode edits a structured value (anchor + signed offset + unit, e.g. "3 months ago" or "start of year"); absolute values remain plain ISO 8601 strings for backward compatibility.
  - Pluggable mode switching via `RelativeDateTimeModeController`. Ships with `toggleModeController` (the zero-config default absolute/relative toggle button) and an operator-driven option built with `createOperatorModeController` + `withRelativeOperators` (the operator selector chooses the mode, no toggle rendered). Operator-driven values export via the `context.relativeOperatorMap` option, which maps mode-signaling operator names to real comparison operators at format time.
  - `between`/`notBetween` operators render two independent bounds, each individually absolute or relative (mixable), stored as a two-element array.
  - `QueryBuilderDateTime` now renders the relative-capable editor for date/datetime fields. Non-date fields delegate to the surrounding compatibility/theme value editor (falling back to the standard editor), and that themed editor is also used for the absolute date input and the relative offset input.
  - New `dateTimeAPI` prop on `QueryBuilderDateTime` (type `RQBDateTimeLibraryAPI`, default Day.js adapter) controls how the absolute date editor parses and validates input. Pass the adapter matching your export processor (Luxon, date-fns, native `Date`, etc.) to keep editor parsing and export consistent.
  - All `formatQuery` rule processors handle relative values: SQL emits live, dialect-specific symbolic expressions and JsonLogic stays live via a `dateRelative` operation, while other formats materialize to ISO strings. New `context` options `materializeRelativeDateTime` (force materialization for all formats) and `relativeDateTimeBase` (pin "now" for deterministic output).
  - Datetime-aware rule processors added for the "parameterized", "spel", "ldap", "gremlin", "elasticsearch", "prisma", "sequelize", "drizzle", "tanstack_db", and "mongodb" export formats. Relative values are materialized (as ISO strings for text-based formats, `Date` objects for ORM formats) and `between`/`notBetween` bounds are reordered chronologically.
  - `RQBDateTimeLibraryAPI` gains `startOf`, `endOf`, and `add` methods (implemented for the Day.js, date-fns, Luxon, and JS Date plugins).
  - Demo: "Use date/time package" option now wraps the live query builder with `QueryBuilderDateTime` for interactive relative editing.
- [#1046] Several major enhancements to `@react-querybuilder/rules-engine`:
  - Evaluation modes for the rules engine (`@react-querybuilder/rules-engine`). A new `evaluationMode` property (type `EvaluationMode`, i.e. `"cascade" | "cumulative"`) can be set on `RulesEngine`/`RulesEngineIC` objects, or passed as a `formatRulesEngine` option to override the object-level value at export time. Defaults to `"cascade"`.
    - `"cascade"`: conditions are evaluated in order; a later sibling only fires if all prior siblings' antecedents failed (if/else-if/else semantics).
    - `"cumulative"`: every condition is evaluated independently and any number may fire.
    - `RulesEngineBuilder` renders an evaluation mode toggle in its header, configurable via new `evaluationMode`, `evaluationModeCascade`, and `evaluationModeCumulative` translation keys and an `evaluationMode` classname.
    - In cumulative mode, `RulesEngineBuilder` labels condition headers "When" and the default consequent "Always" (instead of "If"/"Else If"/"Else"). New translation keys `blockLabelWhen`/`blockLabelAlways` and standard classes `blockLabel-when`/`blockLabel-always`.
    - New interactive rules engine builder demo on the website.
  - Additional operators and operator auto-registration for the rules engine's `"json-rules-engine"` export (`@react-querybuilder/rules-engine`).
    - `formatRulesEngine(re, 'json-rules-engine')` now supports the React Query Builder operators that `json-rules-engine` has no built-in equivalent for, via supplemental evaluators exported as `jsonRulesEngineAdditionalOperators`: `beginsWith`/`doesNotBeginWith`, `endsWith`/`doesNotEndWith`, `contains`/`doesNotContain` (mapped to `containsGeneric`/`doesNotContainGeneric` to bypass the built-in array-only `contains`), and `between`/`notBetween`.
    - `between`/`notBetween` mirror `formatQuery`'s robustness: bounds may be an array (`[lo, hi]`) or a comma-separated string (`"lo,hi"`), and numeric bounds are parsed and reordered ascending.
    - New `context` option for `formatRulesEngine`. For the `"json-rules-engine"` format, passing `context: { engine }` registers every additional operator on the `Engine` as a side effect, so exported rules that use them run without manual `engine.addOperator(...)` calls.
  - Additional `formatRulesEngine` export targets for the rules engine (`@react-querybuilder/rules-engine`): `"native"`, `"node-rules"`, and `"rulepilot"` (joining the existing `"json-rules-engine"`).
    - `"native"` returns a dependency-free in-process `RulesEngineEvaluator`—`(facts) => Consequent[]`—that yields the consequents of every condition that fires, in order, honoring the `evaluationMode`.
    - `"node-rules"` returns an array of live [node-rules](https://github.com/mithunsatheesh/node-rules) `Rule` objects (with real `condition`/`consequence` functions) ready to pass to `new RuleEngine(...)`. Antecedents reuse the `"native"` predicates, so evaluation needs no operator registration, and each fired consequent is pushed onto `fact.events` (mirroring the `"json-rules-engine"` result shape).
    - `"rulepilot"` returns a single [rulepilot](https://github.com/andrewbrg/rulepilot) `Rule`. Because `RulePilot.evaluate` returns a single (first-matched) result, this target models single-outcome decisioning: nested or overlapping conditions that would fire multiple consequents under the other targets yield only the first match, cumulative evaluation mode throws, and the substring operators (`contains`/`beginsWith`/`endsWith` and their negations) are omitted as they have no faithful mapping. Evaluate with `RulePilot.evaluate(rule, criteria, true)` to skip pre-validation of the always-true guards.

### Changed

- Replaced `any` with `unknown` on input parameters of ~20 core utility functions (type guards, array utils, string escape helpers, `clsx`). Return types preserved or tightened to avoid breaking consumers.

### Fixed

- [#1046] Rules engine (`@react-querybuilder/rules-engine`): `useRulesEngineBuilder` no longer enters an infinite update loop. The hook now honors the `defaultRulesEngine` prop and preserves edits in uncontrolled mode (previously the prop-sync effect could overwrite them on each render).

## [v8.18.0] - 2026-05-31

### Changed

- `defaultValueProcessor` is now marked `@deprecated` (prefer `defaultValueProcessorByRule`).

### Added

- `thresholdPlaceholder` prop on `MatchModeEditorProps`, configurable via `translations.matchThreshold.placeholderName`.
- `parseJsonLogic` now supports subproperty references in "all"/"some"/"none" operations (e.g., `{"var": "name"}` scoped to array elements).

### Fixed

- SQL/Parameterized/Drizzle formatters use `count(*)::float` for decimal match mode thresholds (was integer division).
- CEL formatter wraps `filteredCount` in `double()` for decimal match mode thresholds (was int/double type mismatch).

## [v8.17.0] - 2026-05-27

### Changed

- [#1041] **Deprecated**: `@react-querybuilder/drizzle` package. Use `formatQuery(query, 'drizzle')` from `react-querybuilder` or `@react-querybuilder/core` instead.

### Added

- [#1040] `onRuleDrop` callback prop for `QueryBuilderDnD` — fires after any drag-and-drop operation completes (same-QB or cross-QB) with source/target qbIds, paths, drop effect, and group mode.

## [v8.16.2] - 2026-05-26

### Added

- [#1039] New "tanstack_db" export format produces a callback for [TanStack DB](https://tanstack.com/db)'s `.where()` function.

### Fixed

- [#1039] Drizzle export supports `parseNumbers`.

## [v8.16.1] - 2026-05-13

### Added

- [#1034] [shadcn/ui](https://ui.shadcn.com/) registry components (`QueryBuilderShadcn`, `shadcnControlElements`, and individual `Shadcn*` components) installable via `npx shadcn add https://react-querybuilder.js.org/r/query-builder.json`.
- [#1036] [PrimeReact](https://primereact.org/) compatibility package `@react-querybuilder/prime` (released 2026-05-21).

### Fixed

- [#1032] Keyboard navigation now works when using the dnd-kit adapter.
- [#1033] `translation` keys for "natural_language" export allow more natural, grammatically correct output for non-English languages.
  - New keys: `ruleSeparator`, `listSeparator`, `betweenAnd`, `afterSubject`, `afterVerb`, `afterObject`.
  - Added comprehensive configuration examples for Spanish, Japanese, Korean, and Welsh to website demo.
- SPARQL export automatically prefixes variables with `?` where appropriate.
- SPARQL output uses native `IN`/`NOT IN` syntax where appropriate.

## [v8.16.0] - 2026-05-04

### Added

- [#1030] Graph query language import/export support:
  - New `formatQuery` formats: `"cypher"` (alias `"gql"`), `"gremlin"`, `"sparql"`.
    - Graph query temporal-type rule processors for `@react-querybuilder/datetime`.
  - Parsers: `parseCypher`(alias `parseGQL`), `parseGremlin`, `parseSPARQL`.

### Fixed

- Small bug in Sequelize export for `"contains"`, `"beginsWith"`, and `"endsWith"` operators combined with `valueSource: "field"`.

## [v8.15.0] - 2026-04-15

### Changed

- [#1021] In `@react-querybuilder/dnd`, `react-dnd` is now an _optional_ peer dependency (it was previously required).
- [#1021] **Deprecated**: Passing raw `react-dnd` exports as the `dnd` prop (e.g., `dnd={{ ...ReactDnD, ...ReactDnDHTML5Backend }}`) still works—they are auto-detected and wrapped in a `react-dnd` adapter—but `createReactDnDAdapter` is preferred.
- [#1021] **Deprecated**: `useReactDnD` hook — use `createReactDnDAdapter` instead.

### Added

- [#1021] `@react-querybuilder/dnd` is now DnD-library-agnostic via an adapter pattern.
  - New `DndAdapter` interface — implement `DndProvider`, `useRuleDnD`, `useRuleGroupDnD`, and `useInlineCombinatorDnD` to integrate any drag-and-drop library.
  - New `createReactDnDAdapter` factory wraps `react-dnd` exports into a `DndAdapter`. This is the recommended way to enable drag-and-drop going forward.
  - New `createDndKitAdapter` factory wraps [`@dnd-kit/core`](https://www.npmjs.com/package/@dnd-kit/core) exports into a `DndAdapter`, providing a first-class alternative to `react-dnd`.
  - Shared pure-logic helpers (`canDropOnRule`, `canDropOnRuleGroup`, `canDropOnInlineCombinator`, `buildDropResult`, `handleDrop`, `getDragItem`) are exported for use in custom adapters.
- [#1025] New `updateWhileDragging` prop for `QueryBuilderDnD`. When enabled, the query tree visually rearranges in real-time as rules and groups are dragged (using a shadow query that commits on drop). Supported by the `@atlaskit/pragmatic-drag-and-drop` and `@dnd-kit/core` adapters.
- [#1026] New `copyModeAfterHoverMs` and `groupModeAfterHoverMs` props for `QueryBuilderDnD`. When set to a value greater than zero, the drop mode will switch to "copy" or "group" automatically after hovering over a valid rule or group for the specified number of milliseconds. Supported by the `@atlaskit/pragmatic-drag-and-drop` and `@dnd-kit/core` adapters.
- [#1018] New "diagnostics" export format (`formatQuery(query, 'diagnostics')`) which returns:
  - `query`: annotated copy of the query tree with `valid`, `reasons`, `path`, and `level` on every rule and group.
  - `diagnostics`: flat array of all issues (placeholder checks, muted nodes, custom validator failures, value/type mismatches, undefined/unreferenced fields).
  - `stats`: aggregate counts (`totalRules`, `totalGroups`, `validRules`, `invalidRules`, `validGroups`, `invalidGroups`).
  - `fieldSummary`: per-field `ruleCount` and `invalidCount`.

### Fixed

- [#1019] `useValueSelector` normalizes multiselect values to strings so they match option names, which are always strings.

## [v8.14.4] - 2026-03-31

### Fixed

- [#1015] MongoDB export formats (`"mongodb_query"`/`"mongodb"`) now use `$nor` instead of `$not` for rule group negation, fixing the `unknown top level operator: $not` runtime error.

## [v8.14.3] - 2026-03-26

### Fixed

- Restored provenance attestation on npm.

## [v8.14.2] - 2026-03-24

### Fixed

- [#1007] `transformQuery` and `merge[Any]Translation[s]` now guard against prototype pollution.

## [v8.14.1] - 2026-03-24

### Fixed

- [#1005] MongoDB export formats (`"mongodb_query"`/`"mongodb"`) now properly support rule groups with `not: true`.

## [v8.14.0] - 2026-01-09

### Added

- [#946] Rules Engine Builder
  - Builds on `react-querybuilder` with rules engine functionality (if-then-else constructs).
  - Export function `formatRulesEngine` with initial support for [`json-rules-engine`](https://github.com/CacheControl/json-rules-engine).
- [#985] Wrapper elements for rule groups with `not: true` will include the HTML attribute `data-not="true"`. This enables styling and other functionality based on the "not" toggle.
- [#985] [Base UI](https://base-ui.com/) example.
- [#988] Limited support for subqueries (only "some" and "none" match modes) in the "elasticsearch" export format

## [v8.13.0] - 2025-12-05

### Added

- [#975] `useAsyncOptionList` and its corresponding Redux slice have been decoupled from the main bundle. They will now be loaded only when explicitly imported from `"react-querybuilder/async"`.
- [#976] Redux DevTools can be enabled for the internal store by setting `globalThis.__RQB_DEVTOOLS__ = true` before imports. Previously this required changing all `react-querybuilder` imports to `react-querybuilder/debug`. The `/debug` entry point is now deprecated (still works, but may be removed in a future major version).

### Fixed

- `react-querybuilder/debug` entry point and all `@react-querybuilder/datetime/*` entry points now work for "node10" module resolution.
- [#979] Natural language export makes more sense when rules with "in"/"notIn" operator have a value that evaluates to a single element.

## [v8.12.0] - 2025-11-06

### Added

- [#961] New hook `useAsyncOptionList` which augments a `ValueSelectorProps` or `ValueEditorProps` object with async option list loading and caching.

### Fixed

- [#974] `parseCEL` correctly handles custom expressions in subqueries.

## [v8.11.2] - 2025-11-06

### Fixed

- [#967] `prepareRuleGroup` and `prepareRule` now generate `id`s for subqueries.
- [#969] `parseCEL` correctly handles subqueries (`.all()`/`.exists()`) and dynamic property accessors (bracket notation).

## [v8.11.1] - 2025-10-23

### Fixed

- [#960] Issues with type and dependencies

## [v8.11.0] - 2025-10-21

### Added

- [#957] New `hideDefaultDragPreview` prop for `QueryBuilderDnD` hides the browser's default drag preview, enabling custom drag layers and components.
- [#954] Default styles now apply `{ cursor: not-allowed; opacity: 0.5; }` to drag handles of locked/disabled rules and groups, visually clarifying the inability to drag the elements.
- All pure `boolean` props are now assignable on `QueryBuilderContext`.

## [v8.10.0] - 2025-10-09

### Added

- [#947] `showInputLabels` prop for `QueryBuilderMaterial` displays the `title` as a label above/within each input component rendered by `MaterialValueEditor` and `MaterialValueSelector`.
- [#950] `customExpressionHandler` option for `parseCEL`.
- [#950] `parseCEL` types, type guard functions, and other utilities are exported.
- [#948] Support for "muting" rules and groups. `showMuteButtons` prop will display a button with 🔊 or 🔇 depending on the boolean `muted` property of the rule/group. As with rules/groups deemed invalid, `formatQuery` will skip over rules/groups with `muted: true`.

### Fixed

- [#947] Default titles for field, operator, and combinator selectors are now singular ("Fields"→"Field", "Operators"→"Operator", "Combinators"→"Combinator").
- `useMergedContext` handles `matchMode` and `matchThreshold` translations.
- Default styles for `queryBuilder-justified` and `queryBuilder-branches` work properly for RTL languages (`dir="rtl"`).
- [#951] `formatQuery` properly handles invalid rules and groups in queries with independent combinators.

## [v8.9.2] - 2025-09-22

### Fixed

- Build configuration for core and main packages

## [v8.9.1] - 2025-09-20

### Fixed

- Publish configuration for core package

## [v8.9.0] - 2025-09-20

### Added

- [#942] Core features moved to new package `@react-querybuilder/core`. All exports are re-exported by `react-querybuilder`, so no breaking changes.
- [#935] New class `dndDropNotAllowed` added to elements that cannot accept a drop from the hovering element. Default style is `cursor: not-allowed`.

## [v8.8.4] - 2025-08-27

### Added

- [#932] New `useOptionListProp` hook to standardize option list prop normalization.

### Fixed

- [#937] The `match` property is now removed when a rule's `field` is updated to a field that does not support match modes.

## [v8.8.3] - 2025-08-13

### Fixed

- [#931] In multi-select mode, `FluentValueSelector` now displays a comma-separated list of option labels instead of values.

## [v8.8.2] - 2025-08-07

### Fixed

- [#926] The `ruleGroup` prop is now destructured and ignored on all `*ValueSelector` components, preventing it from being passed to DOM elements.
- Deprecated unnecessary interfaces `ActionWithRulesProps` and `ActionWithRulesAndAddersProps`.

## [v8.8.1] - 2025-07-09

### Fixed

- [#916] Corrected "sources" paths in CSS source maps.

## [v8.8.0] - 2025-07-09

### Added

- [#900] Support for matching elements of a nested array.
  - New optional `RuleType` property `match?: { mode: MatchMode, threshold?: number }`
    - `type MatchMode = 'all' | 'some' | 'none' | 'atLeast' | 'atMost' | 'exactly'`
    - In most contexts, a rule's `operator` will be ignored when `match` is present and valid.
  - New component `MatchModeEditor`, which renders when a field is determined to have one or more match modes. The mode selector is the configured `valueSelector` and&mdash;when a threshold is appropriate&mdash;the threshold editor is the configured `valueEditor` with `inputType: "number"`.
  - New props `getMatchModes` and `getSubQueryBuilderProps` to manage these configurations at the top level.
  - New `Field` properties `matchModes` and `subproperties` to manage these configurations at the field level.
  - `parseJsonLogic` support for "all", "none", and "some" operations.
  - `formatQuery` (partial) support for the `match` rule property.
    - Supported formats include "sql", "parameterized", "drizzle", "natural_language", "mongodb_query", "jsonlogic", "jsonata", "spel", and "cel".
    - To avoid invalid syntax, the SQL-based formats only work with `preset: "postgresql"`, and only with nested arrays of primitives like strings or numbers.
- [#903] New parser option `bigIntOnOverflow`. When true, a `bigint` will be generated for parsed tokens that represent valid integers outside the safe boundaries of the `number` type. (This currently only applies to `parseSQL`.)
- [#911] Support for `inputType: "bigint"` in all value editors, which will render an input with `type="text"` but will store the value as a `bigint` if a valid integer is entered.
- [#900] Extracted `fields` prop processing logic to new `useFields` hook.
- [#900] "Justified layout" styles from the demo (to push the "+ Rule", "+ Group", clone, lock, and remove buttons to the right edge) are now included in the default stylesheet. To apply the styles, add the `queryBuilder-justified` class to the query builder using the `controlClassnames` prop, or to any ancestor element.
- [#900] All components that render `<label>` elements now have `htmlFor` attributes linking their corresponding `<input>` elements using an `id` generated with `useId()`.
- [#900] The `getValueSources` prop and the `Field#valueSources` property can now evaluate to a full option list instead of a simple array of value source strings. This enables translations of the value sources through the `label` property.
- [#914] Option list props (including `fields`, `operators`, `combinators`, `getOperators`, and `getValues`) can now include strings in addition to&mdash;or instead of&mdash;`Option` objects (e.g. `["=", "between"]`). The string itself will be used as both the identifier and label, except in the case of operators and combinators where the default labels will be used if the string matches a value from the default set.

### Fixed

- [#903] `parseSQL` maintains precision for large integers by generating a `bigint` instead of a `number` when necessary.
- [#900] Preact compatibility improved by using `React.Fragment` explicitly instead of the shorthand `<>...</>`.
- [#900] If the `preset` option for `formatQuery` is one from `sqlDialectPresets`, it will only apply if the `format` is undefined or one of the SQL-based formats.

## [v8.7.1] - 2025-06-09

### Added

- CSS/SCSS variable `rqb-base-color`. `rqb-background-color` is `rqb-base-color` with 20% opacity (effectively the same color as before, just calculated differently).
- `maxLevels` prop to limit the addition of new rule groups beyond the specified nesting level. Default is `Infinity` (allows unlimited levels), and values other than 1 or greater will be ignored.

## [v8.7.0] - 2025-05-13

### Added

- [#891] Support for several ORM query formats:
  - New "prisma" format for [Prisma ORM](https://www.prisma.io/).
  - New "sequelize" format for [Sequelize](https://sequelize.org/).
  - New "drizzle" format for Drizzle [relational queries API](https://orm.drizzle.team/docs/rqb).
    - Can also be used for the Drizzle [query builder API](https://orm.drizzle.team/docs/select), which eliminates the need for the `@react-querybuilder/drizzle` package.

## [v8.6.2] - 2025-05-12

### Fixed

- [#893] ESM import errors with certain build tools when using `@react-querybuilder/material`.

## [v8.6.1] - 2025-05-06

### Fixed

- [#890] Escape forward slash in JSONata export format.
- [#890] Correct information in Drizzle package README.

## [v8.6.0] - 2025-05-05

### Added

- [#885] New package `@react-querybuilder/drizzle` for integration with the [Drizzle ORM](https://orm.drizzle.team/docs/select) query builder API.
- [#885] [LDAP](https://en.wikipedia.org/wiki/Lightweight_Directory_Access_Protocol) export format.
- [#885] New `formatQuery` option `ruleGroupProcessor` enabling development of custom output formats without completely reimplementing `formatQuery`.
  - The rule group processors for each of the existing formats have been extracted from `formatQuery` and can be used independently or as fallbacks from custom processors.
- [#883] Query tools `add`, `update`, `remove`, `move`, and `group` can now accept a `string` or `Path` where they previously accepted only `Path`-type arguments. A `string` would represent the `id` property of the subject rule/group, but otherwise the functionality of each tool is the same.
- [#883] New utility methods: `findID` returns the rule or group with the given `id` property within a query hierarchy (similar to `findPath`), and `getPathOfID` returns the `path` of the rule or group with the given `id`.
- [#885] Confirmed Mantine v8 support (no changes).

### Fixed

- [#885] `parseSQL` was translating `NOT LIKE '[...]'` (no leading or trailing wildcards) to `operator: "="` instead of `operator: "!="`.
- [#885] Importing from `react-querybuilder/formatQuery` no longer has a dependency on `react`.

## [v8.5.0] - 2025-04-07

### Added

- [#873] New prop `autoSelectValue` ([documentation](https://react-querybuilder.js.org/docs/api/querybuilder#autoselectvalue)) behaves like [`autoSelectField`](https://react-querybuilder.js.org/docs/api/querybuilder#autoselectfield)/[`autoSelectOperator`](https://react-querybuilder.js.org/docs/api/querybuilder#autoselectoperator) but for the value editor when it renders a select list.
  - The `translations` prop object has a new property `values` that accepts `placeholderName`, `placeholderLabel`, and `placeholderGroupLabel` properties ([documentation](https://react-querybuilder.js.org/docs/api/querybuilder#translations)). These translatable strings set the default values and labels when `autoSelectValue` is set to `false`.
  - A corresponding `placeholderValueName` option was added to [`formatQuery`](https://react-querybuilder.js.org/docs/utils/export#placeholder-values), which will now ignore rules where the `value` matches the placeholder value as long as `placeholderValueName` is defined (this behavior differs from `placeholderFieldName` and `placeholderOperatorName`, which do not need to be defined).
- [#876] Miscellaneous i18n enhancements for the "natural_language" export format:
  - `translations` option: Map of the words "and", "or", "true", and "false" to their translated equivalents. Also covers prefix and suffix options for rule groups.
  - `wordOrder` option: Based on the linguistic concept of [constituent word order](https://en.wikipedia.org/wiki/Word_order#Constituent_word_orders), this option accepts all permutations of "SVO" ("SOV", "VSO", etc.) and outputs the field, operator, and value in the corresponding order (S = field, V = operator, O = value).
  - `operatorMap` option: Map of operators to their natural language equivalents. If the result can differ based on the `valueSource`, the key should map to an array where the second element represents the string to be used when `valueSource` is "field". The first element will be used in all other cases.
  - Date/time formatting support: The `@react-querybuilder/datetime` package now supports the "natural_language" format for date-type rules. Formatting can be customized by passing `locales`, `dateFormat`, or `dateTimeFormat` as properties of the `context` parameter. These options are passed to a `Intl.DateTimeFormat` constructor.

### Fixed

- [#877] Dynamic imports of `react-dnd` and related packages are now obfuscated to discourage bundlers like webpack from pre-processing those imports.

## [v8.4.1] - 2025-03-24

### Fixed

- [#868] Using `QueryBuilderDndWithoutProvider` on its own now correctly implies `enableDragAndDrop={true}` for each descendant `QueryBuilder`.

## [v8.4.0] - 2025-03-18

### Fixed

- [#860] The `idGenerator` prop is respected for all operations that create new rules or groups.

### Added

- [#860] `@react-querybuilder/dnd` now supports `react-dnd-touch-backend` as a drop-in replacement for `react-dnd-html5-backend`. If both are provided, the touch backend will be preferred when a touch device is detected.
- [#860] "Group" feature of `@react-querybuilder/dnd`. Pressing the <kbd>Ctrl</kbd> key while dragging a rule/group will form a new group at the target path with the target rule/group and the dragged rule/group in its `rules` array. Pressing the <kbd>Alt</kbd>/<kbd>⌥ Option</kbd> key at the same time will leave the rule/group in its original location and clone it for the new group.
- [#860] Modifier keys used during drag-and-drop to indicate cloning and grouping (by default <kbd>Alt</kbd>/<kbd>⌥ Option</kbd> and <kbd>Ctrl</kbd>, respectively) are now configurable on the `QueryBuilderDnD` component with the `copyModeModifierKey` and `groupModeModifierKey` props.
- [#860] New `group` query tool which creates a new group at a target path with its `rules` array containing the objects from a source path and the target path.

## [v8.3.1] - 2025-02-27

### Fixed

- [#858] The `type-fest` library has been (partially) vendored into `react-querybuilder` to avoid requiring it as a dependency.
- [#858] `UseMergedContextProps` renamed to `UseMergedContextParams` (_technically_ a breaking change, but probably won't affect anyone).
- [#858] All `Parse*Options` types have been removed from the main export. They are now only available on their respective `react-querybuilder/parse*` exports (another _technically_ breaking change that probably won't affect anyone).

## [v8.3.0] - 2025-02-21

### Added

- [#855] CSS variables, enabling customization of the default stylesheet without using SCSS.
- [#855] New option `generateIDs` for all `parse*` methods. When true, the output query object will be processed through `prepareRuleGroup` to add `id`s.

## [v8.2.0] - 2025-01-28

### Added

- [#845] New `formatQuery` option `operatorProcessor`. Currently only applies to "sql", "parameterized", "parameterized_named", and "natural_language" formats.
- [#846] New `formatQuery` option `preserveValueOrder`. Preserves the order of values when exporting rules with "between"/"notBetween" operators, even if the larger value comes first.

### Fixed

- [#844] The `formatQuery` "elasticsearch" export format now includes the `.value` property when outputting Painless scripts.
- [#845] `formatQuery` handles `combinator` and `operator` values case-insensitively.
- [#846] `convertQuery`, `convertToIC`, and `convertFromIC` now support the "xor" combinator, as does the "natural_language" export format.

## [v8.1.1] - 2025-01-20

### Fixed

- [#840] The behavior and list of valid values for the `formatQuery` option `parseNumbers` now aligns with the corresponding `QueryBuilder` prop, as long as a `fields` array is also provided.
- [#836] `AntDValueSelector` now filters on the `label` property and defines options with the `options` prop instead of a `children` array of `<Select.OptGroup>`/`<Select.Option>`.
- [#836] Utilities that determine whether arrays are valid option lists (`isFullOptionArray`, `isFlexibleOptionArray`, `isFullOptionGroupArray`, `isFlexibleOptionGroupArray`) are now more strict: All leaf elements must conform to the operative type, not just the first element.
- The "mssql" `formatQuery` preset now sets `paramPrefix: '@'`.

## [v8.1.0] - 2025-01-09

### Added

- [#820] New `@react-querybuilder/datetime` package with enhanced functionality for managing date/time data. Includes rule/value processors for `formatQuery` tailored to different database platforms and date/time libraries.
- [#820] `formatQuery` will assume a format of "sql" if no format is provided as long as `preset` matches one of the supported values.
- [#820] New `formatQuery` option `wrapValueWith`, an array of two strings to act as a prefix and suffix for values (outside of any quotes).
- [#820] `formatQuery` value processors now accept an optional `context` parameter, which can be used to pass additional information to the processor.
- [#820] New "mongodb_query" export format. This format is exactly the same as "mongodb" except it returns an actual JSON object instead of a `JSON.stringify`d version. The "mongodb" format is deprecated, but will not be removed.
- [#820] Default SCSS stylesheet `query-builder.scss` now uses `@use` instead of the deprecated `@import`.
- [#834] React 19 support (verification only, no meaningful code changes were necessary).

## [v8.0.0] - 2024-11-08

### Changed

- [#805] `@react-querybuilder/chakra` now supports Chakra UI version 3 and no longer supports version 2. For Chakra UI version 2 support, use `@react-querybuilder/chakra2`.
- [#805] `ChakraDragHandle` has been removed. In Chakra UI version 3 environments, the default `DragHandle` component works without augmentation.

### Added

- [#814] Debug build which registers the internal Redux store with Redux DevTools (more "debug" functionality may be added in the future). To use the debug build, update all `"react-querybuilder"` imports to `"react-querybuilder/debug"`.

### Fixed

- [#814] The internal Redux store is no longer registered with Redux DevTools by default.
- `bootstrapClassnames` no longer includes `value: "form-control form-control-sm"`. The classes are added by `BootstrapValueEditor` only when necessary.
- [#812] `@react-querybuilder/bulma` properly indicates compatibility with Bulma v1 in its `peerDependencies`, and the website demo now uses Bulma v1.

## [v7.7.1] - 2024-10-21

### Changed

- [#791] The `@react-querybuilder/material` package uses the `TextField` component from `@mui/material` (previous versions used `Input`). Implementations that preload MUI components may need to be updated.

### Fixed

- [#791] The `extraProps` prop of `MaterialValueEditor` works properly.
- [#796] `FluentShiftActions` and `TremorShiftActions` are now applied by default in their respective compatibility packages.

## [v7.7.0] - 2024-10-08

### Changed

- The `useValueEditor` hook now requires the entire `ValueEditorProps` object instead of only requiring a subset of the props.

### Added

- [#755] New `controlElements` properties `ruleGroupHeaderElements` and `ruleGroupBodyElements`, enabling customization/replacement/augmentation of the subcomponents within the rule group header and body wrappers without needing to reimplement the entire `RuleGroup` component.
- [#785] New prop `suppressStandardClassnames`. When `true`, no classes will be added automatically to any elements (custom classes defined in `controlClassnames` will still be applied). This includes conditional and event-based classes for validation, drag-and-drop, etc.
- [#785] A "dndCopy" class will be added when drag-and-drop is enabled and the modifier key (<kbd>Alt</kbd>/<kbd>⌥ Option</kbd>) is pressed while the drag phase begins. When using the default styles, the drag-and-drop indicator line will be green (`#669933`) instead of `rebeccapurple` (`#663399`).
- [#755] New `useQueryBuilderNative` hook. Works the same as `useQueryBuilder`, but tailored for React Native implementations.
- [#769] The `parseNumbers` prop now accepts an optional "-limited" suffix on existing `string` config values "enhanced", "strict", and "native". When the "-limited" suffix is used (e.g., `parseNumbers="strict-limited"`), values will only be parsed for numericity when the `inputType` is `"number"`.
- [#769] `formatQuery` now accepts an optional `concatOperator` parameter to support non-standard concatenation methods in the various SQL dialects. The default is the ANSI standard `"||"`, which is supported by PostgreSQL, Oracle, SQLite, and various others, while SQL Server uses `"+"`. A value of `"CONCAT"` will enable MySQL compatibility by using the `CONCAT` function (do not use this for Oracle as its `CONCAT` function is limited).
- [#769] The `toArray` method now accepts an optional configuration parameter. If the `retainEmptyStrings` property of that object is `true`, the function will not filter out string elements that are empty or purely whitespace.
- [#769] The object returned from `useValueEditor` now includes a `parseNumberMethod` property, which is a processed version of the `parseNumbers` prop.
- [#769] `formatQuery` now accepts an optional `preset` option as a shortcut to configure the output for improved compatibility with different query language dialects. Options include "ansi", "mssql", "mysql", "oracle", "postgres", and "sqlite".
- [#769] `formatQuery` now accepts an optional `fieldIdentifierSeparator` string. When used in conjunction with the `quoteFieldNamesWith` option, field names will be separated by this string and bracketed individually per the `quoteFieldNamesWith` configuration (e.g., `[table name].[field name] = 'value'` instead of `[table name.field name] = 'value'`).
- [#786] New `formatQuery` export format "natural_language", similar to the "sql" or "cel" formats but with English-language operators.

### Fixed

- [#769] On rules using a "between"/"notBetween" operator, the second value no longer shifts into the first input when the first value is removed.
- [#769] Type `ParseNumbersMethod` renamed to `ParseNumberMethod` (singular) to better reflect its assocation with the `parseNumber` method as opposed to the `parseNumbers` prop.
- [#769] Internally, the default MongoDB rule processor for `formatQuery` uses actual JSON objects instead of manually constructing `JSON.parse`-able strings. This should lead to more reliably valid results.
- [#769] When generating SQL for a rule where (1) the `operator` is "between" or "notBetween", (2) the values are numeric, and (3) `parseNumbers` is `true`, `formatQuery` will place the smaller value first and the larger value second, regardless of their order in the rule's `value` property.
- [#779] When `parseJSONata` encounters an expression group where only two conditions exist for the same field, one greater-than and one less-than, a single "between"/"notBetween" rule will be generated. Previously a rule group with two separate rules would be generated.
- [#783] `MantineValueSelector` no longer sets the value to `""` when clicking the selected option again.

## [v7.6.1] - 2024-08-02

### Fixed

- Drag-and-drop hooks (`useReactDnD`, `useRuleDnD`, `useRuleGroupDnD`, and `useInlineCombinatorDnD`) are now exported from `@react-querybuilder/dnd`.
- [#748] `formatQuery` correctly handles values that are lists of numbers when `parseNumbers` is `true`.

## [v7.6.0] - 2024-07-11

### Added

- [#734] New callback props `onMoveRule` and `onMoveGroup`, called before a rule or group is moved (via drag-and-drop) or shifted. If the result of the callback is `false`, the move will be cancelled. If `true`, the move will proceed as normal. Alternatively, a full query object can be returned representing the new state if some other modifications were necessary.
- [#734] `onAddRule` and `onAddGroup` callbacks can now return `true` instead of the entire rule/group to allow the addition to proceed as normal.

### Fixed

- [#733] `parseSpEL` was not handling the `matches` operator correctly when its value was a single character.
- [#733] Improved `formatQuery` "elasticsearch" output for "contains" and "doesNotContain" operators.

## [v7.5.2] - 2024-06-27

### Fixed

- [#730] `parseMongoDB` was not handling the `$regex` operator correctly when its value was a single character.

## [v7.5.1] - 2024-06-25

### Changed

- [#727] `useMergedContext` no longer returns values that are not explicitly typed in `UseMergedContextProps`.
- [#727] `key` is no longer required in the parameter passed to `getCompatContextProvider`.

### Fixed

- [#727] Overall memoization strategy and implementation is improved.
- [#727] Option group utility functions are better at identifying what is and isn't an option group list.
- [#727] The `dragging` property of the object passed to `canDrop` is no longer a stale reference to the rule/group being dragged.

## [v7.5.0] - 2024-06-15

### Changed

- [#716] The React Native compatibility package uses `gap` for layout spacing, which means the minimum `react-native` version is now `0.71.0`.

### Added

- [#723] The `useQueryBuilder` hook has been reinstated. It does nothing more than call `useQueryBuilderSetup` and `useQueryBuilderSchema`, which no longer need to be called from separate components.
- [#723] `useQueryBuilderQuery` hook to retrieve the full, current query object during the render pass of a custom component. It requires no parameters and should be used in place of the previously recommended hook `useQueryBuilderSelector`, which requires a selector function generated with `getQuerySelectorById(props.schema.qbId)`. While `useQueryBuilderSelector` is not deprecated, it is no longer recommended except in very special circumstances.

### Fixed

- [#723] `useQueryBuilderSelector` no longer returns `undefined` during the first render pass (and neither does the new hook `useQueryBuilderQuery`).
- [#716] `parse*` methods properly escape commas in string values for "between" and "in" operators.

## [v7.4.4] - 2024-06-10

### Fixed

- [#719] The "mongodb" export format stringifies values using `JSON.stringify`.

## [v7.4.3] - 2024-06-06

### Fixed

- Compatibility packages now specify the correct `react-querybuilder` dependency version.

## [v7.4.2] - 2024-06-06

### Added

- [#713] `insert` utility method to insert a new rule or group anywhere in the query hierarchy. `insert` is similar to `add` except that the new rule or group can be inserted at any path (`add` can only append a rule or group to the end of a group's `rules` array). The option `replace: true` will replace the rule or group at the specified path.

### Fixed

- [#713] `@react-querybuilder/dnd` now supports dragging and dropping rules and groups across separate query builders. As with drag-and-drop within a single query builder, holding the modifier key (<kbd>Alt</kbd> on Windows/Linux, <kbd>⌥ Option</kbd> on Mac) when dropping the rule/group will copy it instead of move it.
- [#713] `debugMode` now logs the query builder's `qbId`.
- [#714] `parseJsonLogic` can now override group operations ("and", "or", "!", and "!!") with the `jsonLogicOperations` option.

## [v7.4.1] - 2024-06-04

### Fixed

- [#706] `parseJsonLogic` no longer nests negated groups unnecessarily.

## [v7.4.0] - 2024-05-27

### Changed

- [#703] The `independentCombinators` property has been removed from the `InlineCombinatorProps` interface. The value can be still be retrieved from the `schema` prop.
- [#703] Distributed CSS files are compressed (comments and unnecessary whitespace removed).

### Added

- [#699] Most properties of the `controlElements` prop can be set to `null`. Properties set to `null` will be rendered as `() => null`.

### Fixed

- [#700] `parseCEL` no longer creates a rule group with `not: true` when parsing a single rule in a negated parenthetical group. Instead, the rule operator is inverted.
- [#703] When `enableDragAndDrop` is `true` and a rule or group is dragged over an inline combinator (such as generated when `showCombinatorsBetweenRules` is enabled or the query uses independent combinators), the "drop location" indicator (a dashed, purple line by default) will appear _above_ the inline combinator. Previously the styles placed the indicator line _below_ the inline combinator, which could be misleading, particularly for independent combinators.

## [v7.3.0] - 2024-05-13

### Changed

- `displayName` is no longer explicitly declared for any components.

### Added

- [#696] `baseField`, `baseOperator`, `baseCombinator` props. Properties defined in these props will be applied to each option in the `fields`, `operators`, and `combinators` lists, respectively. Corresponding properties defined for individual options will override the "base" properties.
- [#688] `parseJSONata`, an experimental [JSONata](https://jsonata.org/) parser.
- [#697] `quoteValuesWith` option for `formatQuery` (applicable to "sql" format only). Values will be bracketed by the provided string, e.g. double quotes (`'"'`), instead of the default single quotes.

## [v7.2.1] - 2024-05-06

### Fixed

- [#682] `parseCEL` processes "like" operators ("contains"/"startsWith"/"endsWith") that are negated without parentheses, like `!f1.contains(f2)`.
- [#692] `formatQuery` updates (these are probably _technically_ breaking changes, but the logic itself is equivalent to the previous version so we're considering them bug fixes):
  - For the "jsonlogic" export format, the entire group structure is retained even if only one top-level child object exists.
  - For the "jsonlogic", "mongodb", and "cel" formats, rules where the operator is "in" or "notIn" and the value evaluates to an empty array are retained.
  - The "jsonata" format now respects the `quoteFieldNamesWith` option.
- [#692] Custom field selectors can set their rule's `field` property to an arbitrary value without throwing an error, even if the value is not included in the `fields` prop list.

## [v7.2.0] - 2024-04-15

### Added

- [#677] [JSONata](https://jsonata.org/) export format.

### Fixed

- [#677] A bug in the default SpEL and CEL rule processors for `formatQuery` caused rules to be ignored when the operator was "between" or "notBetween" and one of the values was falsey without being `null` or `undefined` (e.g, `0` or `""`).

## [v7.1.0] - 2024-04-01

### Changed

- To avoid confusion with the recommended query selector and update methods (`useQueryBuilderSelector`, `props.schema.getQuery()`, and `props.schema.dispatchQuery()`), the hooks `useQueryBuilderDispatch` and `useQueryBuilderStore` are no longer exported.

### Added

- New "bulk add" `controlClassnames` properties. These classnames augment&mdash;rather than replace&mdash;the classnames defined for specific controls.
  - `actionElement`: Applied to all action elements like `addRuleAction`, `addGroupAction`, etc.
  - `valueSelector`: Applied to all selection elements like `combinatorSelector`, `fieldSelector`, etc.
- New `numberedParams` option for `formatQuery`. When the format is `"parameterized"`, parameter placeholders within the generated SQL string will begin with the configured `paramPrefix` (default ":") followed by a numbered index beginning with `1` instead of using "?" as the placeholder for all parameters. This option was added primarily to reduce the code necessary for generating [PostgreSQL](https://www.postgresql.org/)-compatible SQL.
  - `formatQuery` now passes a third parameter to custom `ruleProcessor` functions when the format is "parameterized" or "parameterized_named". Currently the parameter is an object with a single property, `processedParams`, which represents the current state of the `params` array (for the "parameterized" format) or object (for the "parameterized_named" format) at the point the rule processor is invoked during query processing. The default `ruleProcessor` for the parameterized formats uses this parameter when the `numberedParams` option is `true`.

### Fixed

- Improved performance of `generateID` when `crypto.randomUUID` is not available. This led to performance improvements in initial `<QueryBuilder />` rendering and query update functions.

## [v7.0.2] - 2024-03-12

### Changed

- `@react-querybuilder/antd` uses AntD's `InputNumber` in `AntDValueEditor` when `valueEditorType === "number"`.

### Added

- [#671] `formatQuery` now respects the `ruleProcessor` option for "parameterized" and "parameterized_named" export formats.

### Fixed

- Mantine and Tremor versions are no longer pinned to a specific patch version.
- `start:*` scripts for compatibility packages now correctly load their particular dependencies (does not affect execution).

## [v7.0.1] - 2024-03-07

### Fixed

- Corrected node10/node16 module resolution for `react-querybuilder/parseSpEL`.

## [v7.0.0] - 2024-03-06

### Changed

- The minimum React version is now 18, due to the new `react-redux` v9 dependency.
- [#654] The minimum TypeScript version is now 5.1.
- [#595] The parser functions have been removed from the main export, and are _only_ available as separate exports. This change reduces the main bundle size by roughly 50%.

  | Function         | New `import` requirement                                             |
  | ---------------- | -------------------------------------------------------------------- |
  | `parseCEL`       | `import { parseCEL } from "react-querybuilder/parseCEL"`             |
  | `parseJsonLogic` | `import { parseJsonLogic } from "react-querybuilder/parseJsonLogic"` |
  | `parseMongoDB`   | `import { parseMongoDB } from "react-querybuilder/parseMongoDB"`     |
  | `parseSQL`       | `import { parseSQL } from "react-querybuilder/parseSQL"`             |

- [#537] Some of the default labels have been updated per the table below.

  | Key                              | Old        | New         | Notes                               |
  | -------------------------------- | ---------- | ----------- | ----------------------------------- |
  | `translations.addRule.label`     | `"+Rule"`  | `"+ Rule"`  | Space added between "+" and "Rule"  |
  | `translations.addGroup.label`    | `"+Group"` | `"+ Group"` | Space added between "+" and "Group" |
  | `translations.removeRule.label`  | `"x"`      | `"⨯"`       | HTML entity `&cross;` / `&#x2A2F;`  |
  | `translations.removeGroup.label` | `"x"`      | `"⨯"`       | HTML entity `&cross;` / `&#x2A2F;`  |

- [#589] The `independentCombinators` prop has been deprecated and will be ignored if used. To enable the independent combinators functionality, use `RuleGroupTypeIC` for the `query` or `defaultQuery` prop. The query builder will detect the query type and behave accordingly. If the `independentCombinators` prop is present, a warning will be logged to the console (in "development" mode only).
- [#523] `parseMongoDB` now generates more concise queries when it encounters `$not` operators that specify a single, boolean condition. Whereas previously that would yield a group with `not: true`, it will now generate a rule with a inverted/negated operator (`"="` inverted is `"!="`, `"contains"` inverted is `"doesNotContain"`, etc.). To prevent this behavior, set the `preventOperatorNegation` option to `true` ([#653]).
- [#589] The `disabled` prop has been un-deprecated. Disabling the entire query with the prop and setting `disabled: true` as a property of the root group now produce different behaviors. Specifically, the root group's lock/unlock button will always be enabled if the `disabled` prop is not `true`.
- [#555] Value editors for compatibility packages that render components specific to their respective library now accept an `extraProps` prop that will be passed directly to the library component, spread like `{...extraProps}`. The type of `extraProps` is `any` because each value editor can render one of several library components that accept different props.
- [#637] The `"json_without_ids"` export format now explicitly removes the `id` and `path` properties from the output, leaving all other properties unchanged. Previously this format would only include specific properties which had the effect of removing any non-standard properties.
- The first generic argument of `ValueEditorProps`, `ValueSelectorProps`, and `FieldSelectorProps` must extend the new `FullOption` interface instead of `Option`.

<details>

<summary>Compatibility packages</summary>

- [#537] Several compatibility packages now override the default labels for non-text components (`lock*`, `clone*`, `remove*`, and `dragHandle`) with SVGs from official icon packages. This brings them more in line with their respective design systems by default.
  - `@react-querybuilder/antd`: `@ant-design/icons`
  - `@react-querybuilder/bootstrap`: `bootstrap-icons`
  - `@react-querybuilder/chakra`: `@chakra-ui/icons`
  - `@react-querybuilder/fluent`: `@fluentui/react-icons-mdl2`
  - `@react-querybuilder/material`: `@mui/icons-material`
- [#537] `@react-querybuilder/mantine` now requires Mantine v7.
- [#537] `@react-querybuilder/bootstrap` component `BootstrapDragHandle` has been removed. It is redundant since `dragHandle.label` can now be a `ReactNode`.

</details>

<details>

<summary>Low-impact changes</summary>

- [#537] The `useQueryBuilder` hook has been split into `useQueryBuilderSetup` and `useQueryBuilderSchema`. Each hook takes the full `QueryBuilder` props object as its first parameter (as `useQueryBuilder` did), and `useQueryBuilderSchema` accepts the return value of `useQueryBuilderSetup` as its second parameter.
- [#537] The `useStopEventPropagation` hook now takes a single function as its parameter instead of an object map of functions, so it must be run for each wrapped function individually.
- [#537] Paths are now declared with a new type alias `Path` instead of `number[]`. The actual type is the same: `type Path = number[]`.
- [#537] The `RuleGroupTypeIC` type now includes `combinator?: undefined` to ensure that query objects intended for use in query builders where `independentCombinators` is enabled do not contain `combinator` properties.
- [#663] Whereever the native `parseFloat` was used internally, `parseNumber` is now used. `parseNumber` now delegates parsing to the more versatile `numeric-quantity` package. The default behavior has not changed, but a new "enhanced" option will ignore trailing invalid characters (e.g., "abc" in "123abc") just like the native `parseFloat` method, with the only difference being it won't return `NaN` when parsing fails. Additionally, the `numericRegex` export is now adapted from (but largely identical to) the export of the same name from `numeric-quantity`.
- The logic to prefer a field's `valueEditorType` over the `getValueEditorType` prop has moved from the `useRule` hook to the `useQueryBuilderSetup` hook.

</details>

### Added

- Default structural styles (flex direction, alignment, spacing, etc.) are now available in a standalone stylesheet `query-builder-layout.css`/`query-builder-layout.scss`. The default stylesheet, `query-builder.css`/`query-builder.scss`, still contains structural styles but also includes more decorative styles like colors and border styles. The effective styles of the default stylesheet have not changed from version 6.
- [#586] Options in list-type props can now use `value` as the identifier property in lieu of `name`. Additionally, all `Option`s within `OptionList`s passed down to subcomponents (`fields`, `fieldData`, `combinators`, `operators`, `values`, etc.) are guaranteed to have both `name` and `value`. This makes it easier to use libraries like `react-select` that expect a list of type `{ value: string; label: string; }[]` and not `{ name: string; label: string; }[]`.
  - [#654] Relatedly, field identifier types (`name`/`value` properties) will now be inferred from the `fields` prop if they have been narrowed from `string`. These narrowed types will be applied to subcomponents and other props that take fields or field identifiers as arguments/props.
  - [#663] The `Field`, `Operator`, and `Combinator` interfaces each have corresponding `Full*` and `*ByValue` counterparts. Both `name` and `value` are required in the `Full*` interfaces; only `value` is required in the `*ByValue` interfaces.
- [#595] Two "bulk override" properties have been added to the `controlElements` prop: `actionElement` and `valueSelector`. When `actionElement` is defined, it will be used for each component that defaults to `ActionElement` (as long as that component is not explicitly overridden in the `controlElements` prop). Same for `valueSelector` and components that default to `ValueSelector` (including `ValueEditor` in cases where it renders a value selector). This makes it possible to define replacement components for all buttons and selectors at once instead of one-by-one.

  | `controlElements` property | Sets default for                                                                                                                                       |
  | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
  | `valueSelector`            | `combinatorSelector`, `fieldSelector`, `operatorSelector`, `valueSourceSelector`, `valueEditor` (when rendering a value selector)                      |
  | `actionElement`            | `addGroupAction`, `addRuleAction`, `cloneGroupAction`, `cloneRuleAction`, `lockGroupAction`, `lockRuleAction`, `removeGroupAction`, `removeRuleAction` |

- [#577] A new `showShiftActions` prop provides first-class support for rearranging rules within a query without enabling drag-and-drop. When `showShiftActions` is `true`, two buttons will appear at the front of each rule and group (except the root group), stacked vertically by default. The first/upper button will shift the rule or group one spot higher, while the second/lower button will shift it one spot lower. Pressing the modifier key (<kbd>Alt</kbd> on Windows/Linux, <kbd>⌥ Option</kbd> on Mac) while clicking a shift action will clone the rule or group instead of just moving it. A `ShiftActions` component has been added, along with a corresponding component for each compatibility package. New `translations` properties `shiftActionUp` and `shiftActionDown` allow configuration of the label and title of each button within the new component.
- [#512] Accessibility is improved with the addition of a `title` attribute to the outermost `<div>` of each rule group. The text of this attribute can be customized with the `accessibleDescriptionGenerator` function prop.
- [#537]/[#589] Three new methods make it easier to manage arbitrary query updates from custom components. (Previously we recommended including the query object as a property of the `context` prop, but that workaround is no longer necessary.) The first two methods are available from the `schema` prop passed to every component, and should only be used in event handlers. The third is a React Hook and should follow the appropriate rules.
  - `getQuery()`: returns the current root query object.
  - `dispatchQuery(query)`: updates the internal query state and then calls the `onQueryChange` callback.
  - `useQueryBuilderSelector(selector)`: returns the current root query object using the provided selector function, which can be generated with `getQuerySelectorById(props.schema.qbId)`.
- Most of the `get*` callback props now receive an additional "meta" parameter with a `fieldData` property (more properties may be added to the "meta" object in the future). `fieldData` is the full `Field` object from the `fields` array for the given `field` name, including any custom properties (a common one is `datatype`). This eliminates the need to find the field object based solely on the field's `name` within the `get*` functions themselves. The following callback props provide the new "meta" parameter: `getDefaultOperator`, `getDefaultValue`, `getInputType`, `getOperators`, `getRuleClassname`, `getValueEditorSeparator`, `getValueEditorType`, `getValues`, and `getValueSources`.
- [#537] `<QueryBuilderDnD />` and `<QueryBuilderDndWithoutProvider />` from `@react-querybuilder/dnd` now accept a `canDrop` callback prop. If provided, the function will be called when dragging a rule or group. The only parameter will be an object containing `dragging` and `hovering` properties, representing the rule/group being dragged and the rule/group over which it is hovered, respectively. The objects will also contain the `path` of each item. If `canDrop` returns `false`, dropping the item at its current position will have no effect on the query. Otherwise the normal drag-and-drop rules will apply.
- [#537] All `label` props and `translations.*.label` properties now accept `ReactNode`. This includes all action elements (buttons), "not" toggles, and drag handles. Previously `label` was limited to `string`. This enables, for example, the assignment of SVG elements as labels.
- [#537] The `translations` prop can now be passed down through the compatibility context providers like `<QueryBuilderBootstrap />` and `<QueryBuilderMaterial />`. The object will be merged with the `translations` prop of descendant `QueryBuilder` components.
- [#589] Custom rule processors for `formatQuery` now receive the full `Field` object in the options parameter, as long as the `fields` array is provided alongside `ruleProcessor`. In TypeScript, the member type of the `fields` array now requires a `label: string` property. Previously, only `name` was required.
- [#595] `parseMongoDB` now supports custom operators through the `additionalOperators` option.
- [#589] New utility function `uniqByIdentifier` replaces `uniqByName`, which has been deprecated. `uniqByIdentifier` will remove duplicates based on the `value` property, or `name` if `value` is undefined (see [#586]).
- [#526] Experimental support for ElasticSearch export format in `formatQuery`.
- [#606] New compatibility package for [Tremor](https://www.tremor.so/), `@react-querybuilder/tremor`.
- [#537] [New API documentation](https://react-querybuilder.js.org/api), generated directly from the source code. In support of this, many types and functions now have better JSDoc comments which should provide a better developer experience in modern IDEs.
- [#638] Value selectors now respect the `disabled` property of individual options in option lists.
- [#663] The `format` option set during a call to `formatQuery` will be passed to custom rule processors as a property of the options object in the second parameter.
- [#663] `parseSpEL` method for importing [SpEL](https://docs.spring.io/spring-framework/docs/3.0.x/reference/expressions.html) expressions.

### Fixed

- [#537] Performance is improved (especially for large queries), as long as each prop except for `query` has a stable reference. The most common violation of that rule is probably inline arrow function declarations in the `onQueryChange` prop, a problem which can usually be addressed with `useCallback`.
- [#589] Fixed issue where locking the root group would prevent unlocking the query.
- [#595] `MantineValueSelector` now correctly renders option group headers.
- [#619] The package.json#types location has been corrected for all packages. This (probably) only affected legacy build systems that don't support/respect package.json#exports.
- [#623] Fixed an issue where Next triggered the "uncontrolled to controlled" warning unnecessarily. Removed a `useEffect` call from `usePrevious` and a ref that tracked "first render" from `useQueryBuilderSchema`.
- [#625] A default value will not be selected unnecessarily when `valueEditorType` evaluates to `"multiselect"`.
- Refactored custom hooks to avoid unnecessary `useEffect` calls.
- [#663] `formatQuery` for "jsonlogic" will no longer collapse subgroups that only contain one rule into a single JsonLogic rule. Full query objects that contain only one rule will still be collapsed.
- [#663] When a `values` list is defined for a field, and the value is reset due to `resetOnFieldChange` or `resetOnOperatorChange` being `true`, the rule `value` will no longer be set to the first value in the list unless the `valueEditorType` evaluates to "select" or "radio".
- [#663] `formatQuery` now renders the fallback expression for subgroups where all rules are invalid. Previously this could result in `"()"`, which is invalid SQL.

## [v6.5.5] - 2024-01-15

### Fixed

- [#632] The `useValueEditor` hook no longer updates values that are arrays to `value[0]` when `valueEditorType === "multiselect"`.

## [v6.5.4] - 2023-11-04

### Fixed

- [#585] Avoid React warning about unique `key` props.
- [#585] Fixed invalid reference to `generatePicker` in `@react-querybuilder/antd`.

## [v6.5.3] - 2023-10-20

### Added

- [#574] `transformQuery` enhancements:
  - `rules` properties are no longer retained unconditionally. The `rules` property can be copied or renamed like any other property using the `propertyMap` option.
  - `propertyMap` keys can now have `false` values. Properties matching a `propertyMap` key with a value of `false` will be removed without further processing (including the `rules` property, which would avoid recursion through the hierarchy altogether).
  - New boolean option `omitPath`. When `true`, a `path` property will _not_ be added to each rule and group in the query hierarchy.

### Fixed

- `paramsKeepPrefix` was not applying to bind variables generated from rules with an `operator` of "between", "notBetween", "in", or "notIn".

## [v6.5.2] - 2023-10-19

### Changed

- The `useValueEditor` hook will now update all values that are arrays (`Array.isArray(value)`) to the first element of the array (`value[0]`) when `operator` is anything except "between", "notBetween", "in", or "notIn". Previously this logic only applied when `inputType` was "number". (To bypass this logic, pass `{ skipHook: true }`.)

### Added

- New `paramsKeepPrefix` option for `formatQuery`, which enables compatibility with [SQLite](https://sqlite.org/). When used in conjunction with the `"parameterized_named"` export format, the `params` object keys will maintain the `paramPrefix` string as it appears in the `sql` string (e.g. `{ '$param_1': 'val' }` instead of `{ param_1: 'val' }`).

### Fixed

- [#523] `parseMongoDB` now properly handles objects in the form of `{ fieldName: { $not: { /* ...rule */ } } }`. This problem was particularly evident for `$regex` operators that should have generated rules with `"doesNot[Contain/BeginWith/EndWith]"` operators, since `formatQuery(query, 'mongodb')` produces this structure and `parseMongoDB` was not handling the inverse operation.
- `isRuleGroup` will not error when the argument is `null`.
- [#572] `parseSQL` now recognizes signed numeric values like `-12` or `+14`.

## [v6.5.1] - 2023-06-26

### Fixed

- `AntDValueEditor` calls `generatePicker` from the correct import.
- Packages no longer ["masquerade as CJS"](https://github.com/arethetypeswrong/arethetypeswrong.github.io/blob/main/docs/problems/FalseCJS.md) when imported from ESM under `"node16"` module resolution.

## [v6.5.0] - 2023-06-13

### Changed

- [#529] [Drag handle components](https://react-querybuilder.js.org/docs/components/draghandle) will no longer be rendered unless [drag-and-drop is enabled](https://react-querybuilder.js.org/docs/components/querybuilder#enabledraganddrop). Previously, drag handle components were rendered unconditionally. Accordingly, the default stylesheet no longer applies `display: none` to the `queryBuilder-dragHandle` class when drag-and-drop is disabled since the components will not be rendered anyway.

### Added

- [#529] New props for several sub-components:
  - The parent `rule` object will now be provided to `fieldSelector`, `operatorSelector`, `valueSourceSelector`, and `valueEditor` components.
  - The parent `ruleGroup` object will now be provided to `notToggle` components.
  - The parent `ruleOrGroup` object will now be provided to `dragHandle` components.

### Fixed

- [#529] The full rule object will now be passed to [field-based `validator` functions](https://react-querybuilder.js.org/docs/utils/validation#field-based-validation). Previously, the parameter object only included the `field`, `operator`, `valueSource`, and `value` properties of the rule.

## [v6.4.1] - 2023-05-23

### Fixed

- The custom JsonLogic operators `startsWith` and `endsWith` (properties of `jsonLogicAdditionalOperators`) now check the type of the first parameter before calling the respective methods. This avoids errors like "Uncaught TypeError: Cannot read properties of null (reading 'startsWith')" when a field in the object being evaluated is `null`.

## [v6.4.0] - 2023-05-20

### Changed

- [#517] `@react-querybuilder/mantine` now requires Mantine v6. React Query Builder v6.3.0 is compatible with Mantine v5.

### Added

- [#519] Extracted event default/propagation code from `Rule` and `RuleGroup` into a new `useStopEventPropagation` hook.

### Fixed

- `transformQuery` no longer reassigns or remaps properties that don't already exist in the source query object.

## [v6.3.0] - 2023-05-03

### Changed

- [#503] Merged `@react-querybuilder/ctx` and `@react-querybuilder/ts` back into the main `react-querybuilder` package.

### Fixed

- [#503] Resolved dependency issues in some environments.
- [#503] Corrected `query-builder.css.map` "sources" path.

## [v6.2.0] - 2023-04-28

### Changed

- [#499] `@react-querybuilder/material` no longer loads MUI components asynchronously. Therefore, the components no longer need to be preloaded to avoid a flash of unstyled content.

### Fixed

- `transformQuery` with the `deleteRemappedProperties` option set to `true` (which is the default) will not attempt to `delete` properties that do not exist on the object (per `Object.hasOwn()`).

## [v6.1.4] - 2023-03-27

### Fixed

- Subpath exports for utility functions (`formatQuery`, `transformQuery`, and the `parse*` functions) now map to their TypeScript types and work for all module resolution strategies.

## [v6.1.3] - 2023-03-24

### Fixed

- [#491] Chakra UI components no longer have hardcoded style-related props like `size`, `variant`, and `colorScheme`.
- [#491] The `schema` prop will no longer be passed down to Ant Design and Chakra UI components.

## [v6.1.2] - 2023-03-21

### Fixed

- `parseCEL` now recognizes dot-separated identifiers correctly.

## [v6.1.0] - 2023-03-16

### Fixed

- [#488] The `formatQuery` option `quoteFieldNamesWith` now applies to values that represent field names (i.e. `valueSource: 'field'`) when exporting to a SQL-based format.

### Added

- [#488] The `formatQuery` option `ruleProcessor` now applies to the "sql" format (though notably _not_ the other SQL-based formats, "parameterized" and "parameterized_named"), allowing complete control over each rule's translation to SQL. The default rule processor for "sql" is exported as `defaultRuleProcessorSQL`.

## [v6.0.7] - 2023-03-10

### Fixed

- [#486] Custom, non-legacy `valueProcessor` functions called from `formatQuery` will now receive all relevant options, not only `parseNumbers`.

## [v6.0.6] - 2023-03-07

### Fixed

- [#483] The regular expression behind `parseSQL` in the previous version was capturing too many characters when field names were wrapped in delimiters.

## [v6.0.5] - 2023-03-06

### Fixed

- [#479] `parseSQL` is now _much_ more permissive of valid characters within strings and identifiers (whether they are delimited or plain). ([#478] only added recognition of spaces within delimited identifiers.)

## [v6.0.4] - 2023-03-05

### Fixed

- [#478] `parseSQL` now recognizes field names wrapped in square brackets, like `[field name]`. (The corresponding update to `formatQuery` was made in [#463] as part of v6.0.0).

## [v6.0.3] - 2023-03-02

### Fixed

- [#472] All development-mode console error messages have been (temporarily) removed to avoid the `process is not defined` issue.
- `BulmaValueSelector` now adds the `"is-multiple"` class to the wrapper `div` when the `multiple` prop is `true`.

## [v6.0.2] - 2023-02-25

### Fixed

- [#470] `parseSQL` now handles escaped single quotes within strings

## [v6.0.1] - 2023-02-22

### Added

- [Fluent UI](https://github.com/microsoft/fluentui) [compatibility package](https://www.npmjs.com/package/@react-querybuilder/fluent)

## [v6.0.0] - 2023-02-18

### Changed

- [#455] A UMD build is no longer provided. See [new instructions for buildless environments using ESM](https://react-querybuilder.js.org/docs/buildless).
- [#431] Major `ValueEditor` update--including the `ValueEditor`s in the compatibility packages--for "between"/"notBetween" operators. When the `operator` for a rule is "between" or "notBetween", two inputs will be displayed. Each will have the class "rule-value-list-item". They will manage the `value` as a comma-separated list unless `listsAsArrays` is `true`, in which case a proper array will be used.
- [#431] The default border radius on rule groups and branch lines (SCSS variable `$rqb-border-radius`) is now `0.25rem` (previously `4px`). Visually, this should be the same for most users since `16px` is the default `font-size` on most browsers, and $16 \times 0.25 = 4$.
- [#431] Utility function `c` has been removed. Use a package like [`clsx`](https://www.npmjs.com/package/clsx) (what RQB uses internally) instead.
- [#431] Bulma compatibility components no longer specify the `is-small` class, so they will be rendered at their default size.

### Fixed

- [#452] All packages now use the `"exports"` field in their `package.json` for better ESM compatibility.

### Added

- [#452] New `ValueEditor` prop `selectorComponent` (optional) enables the replacement of only the selector component in the value editor without recreating the logic in the default value editor. E.g., `const MyValueEditor = (props: ValueEditorProps) => (<ValueEditor {...props} selectorComponent={MyValueSelector} />)` will use the default value editor logic and presentation _except_ when it would normally display the default `ValueSelector`.
- [#452] New [React Native](https://reactnative.dev/)-compatible package `@react-querybuilder/native` and associated [example](https://github.com/react-querybuilder/react-querybuilder/tree/main/examples/native) showcasing multiple UI libraries.
- [#452] New exports:
  - `useQueryBuilder`: All logic and configuration formerly internal to the `QueryBuilder` component has been extracted into a custom Hook, making it easy to implement one's own presentation layer without reproducing or copy-pasting the official component code.
  - `useRuleGroup`: As `useQueryBuilder` is to the `QueryBuilder` component, the `useRuleGroup` Hook is to the `RuleGroup` component.
  - `useRule`: As `useRuleGroup` is to the `RuleGroup` component, the `useRule` Hook is to the `Rule` component.
  - `RuleGroupHeaderComponents`/`RuleGroupBodyComponents`: These JSX fragments have been extracted from the `RuleGroup` component and exposed as named exports, enabling the creation of a custom `RuleGroup` wrapper without recreating the "innards" of the default `RuleGroup`. (For example, the new `@react-querybuilder/native` package wraps these fragments in `View` elements from `react-native`).
- [#431] New props and Hook returns to support `ValueEditor`s new behavior for "between"/"notBetween" operators.
  - New `QueryBuilder` prop `getValueEditorSeparator`: Takes a `field` name and an `operator` name and should return a `ReactNode` (string, element, etc.) that will be placed between the two editors when `operator` is "between" or "notBetween". E.g., `getValueEditorSeparator={() => "and"}`.
  - New `QueryBuilder` prop `parseNumbers`: When `true`, the default `ValueEditor` will update its rule with an actual number instead of the string representation whenever possible.
  - New `ValueEditor` prop `skipHook`: When `true`, the `useValueEditor` hook call within the default `ValueEditor` component will not make query updates. Enables safer rendering of the default `ValueEditor` as a fallback to a custom value editor.
  - The `useValueEditor` hook now returns an object with `valueAsArray` and `multiValueHandler` properties. See `ValueEditor` code for usage.
- [#455] `regenerateIDs` works for any object, not just rule groups.
- [#455] Query tools (`add`, `remove`, `update`, and `move`) will fail gracefully and return the original query if the provided `path` or `parentPath` points to an invalid location in the query hierarchy.
- [#463] The `formatQuery` option `quoteFieldNamesWith` now accepts an array of strings with two elements. The first element will precede each field name and the second will succeed each field name. E.g., `['[', ']']` would result in `` `[Field name] ...` ``.

## [v5.4.1] - 2023-01-30

### Fixed

- [#458] Fixed `parseJsonLogic` output when a negated "between", "in", "contains", "beginsWith", or "endsWith" rule is the only operation.

## [v5.4.0] - 2023-01-06

### Changed

- [#443] Automatically generated `id`s are no longer prefixed with `"g-"` or `"r-"`.
- The default border color has changed from `#7f81a2` to `#8081a2`. This difference will almost certainly be imperceptible.

### Fixed

- [#443] `generateID` no longer tries to `require('crypto')` which should allow its use in more environments and build targets.

### Added

- [#443] New prop `idGenerator` can be used to override the default `generateID` function.

## [v5.3.3] - 2022-12-27

### Fixed

- New `jsonLogicOperations` option was causing `parseJsonLogic` to return a rule instead of a group if only one JsonLogic rule was passed in.

## [v5.3.2] - 2022-12-26

### Added

- [#434] Added `jsonLogicOperations` option to `parseJsonLogic` to enable parsing of custom operations.

## [v5.3.1] - 2022-12-23

### Fixed

- [#432] The `crypto` package was used in a way that didn't work in some Node environments.

## [v5.3.0] - 2022-12-23

### Changed

- New rule and group `id`s are now generated as valid v4 UUIDs using `crypto.getRandomValues()` instead of `Math.random()`. The `generateID` function used internally is exported.
- [#418] TypeScript interface `NameLabelPair` has been deprecated and is now an alias for the `Option` interface.

### Fixed

- [#407] Drag-and-drop will now allow drops on locked rules (which places the dragged rule/group below the drop target) and above locked rules/groups.
- [#411] When `showCombinatorsBetweenRules` is enabled, a combinator selector immediately above a locked rule/group will no longer be locked unless the group it belongs to is locked.
- `jsonLogicAdditionalOperators` is exported again ([documentation](https://react-querybuilder.js.org/docs/api/export#jsonlogic)).

### Added

- [#422] Adding the class `queryBuilder-branches` displays "tree view" branch lines.
- [#426] Dynamic classnames based on the specific rule/group properties.
  - New function props `getRuleClassname` and `getRuleGroupClassname` are passed the rule or group, and the return value will be added as a class to the surrounding `div`.
  - `Field`, `Operator`, and new interface `Combinator` now have an optional `className` property that will be applied to rules or groups that specify the appropriate attribute.
- [#417] Optional `arity` property for operators. When `arity` is either "unary" or a number less than 2, the value editor will not render when that operator is selected (similar to the standard "null"/"notNull" operators).
- [#408] The interfaces `Option` (née `NameLabelPair`), `Field`, and `ValueEditorProps` now accept generics for `name` and other properties.
- [#418] A new `OptionList` type covers the `options` property for all standard selection lists (field, operator, combinator, etc.). Previously this was a union type: `NameLabelPair[] | OptionGroup<NameLabelPair>[]`. `OptionList` is equivalent to this type, but 1) doesn't require typing the base type twice, and 2) uses the new `Option` name instead of the deprecated `NameLabelPair`.
- [#421] When `independentCombinators` is enabled, custom `onAddRule` and `onAddGroup` callbacks can add a `combinatorPreceding` property to the rule/group which will end up being the combinator inserted above the new rule/group (if the parent group is not empty).

## [v5.2.0] - 2022-11-26

### Added

- [#403] Add `onRemove` prop and pass rule/group to all `ActionElement`s (buttons).

## [v5.1.3] - 2022-11-23

### Fixed

- [#387] Support `antd` version 5.

## [v5.1.2] - 2022-11-21

### Fixed

- [#399]/[#401] When dragging a rule or group over a group header, the `dndOver` class is no longer applied to child group headers.

## [v5.1.1] - 2022-10-27

### Fixed

- `parseMongoDB` and `parseJsonLogic` now respect `independentCombinators` option.
- Narrowed rule group types, like `DefaultRuleGroupType` and `DefaultRuleGroupTypeIC`, are respected by `convertFromIC` and `convertToIC`.

<details>

<summary>Miscellaneous</summary>

- v3 documentation was migrated from dedicated README to website versioned docs

</details>

## [v5.1.0] - 2022-10-26

### Fixed

- [#394] `parseJsonLogic` now handles `null` values correctly.

### Added

- [#392] `parseMongoDB` utility for importing queries from [MongoDB](https://www.mongodb.com/).

## [v5.0.0] - 2022-10-22

### Changed

- Internet Explorer is no longer supported.
- The minimum TypeScript version is now 4.5.
- When `defaultQuery` is defined, an `id` property will be added to each rule and group in the query hierarchy. This will be reflected in the `onQueryChange` callback parameter. In previous versions `defaultQuery` was not modified by the component itself, but `id` is now added because it is a required attribute internally.
- Related to the previous bullet, the `prepareRuleGroup` utility function will no longer coerce the `not` property of groups to be a `boolean` type (or even defined at all).
- [#385] MongoDB output has been simplified: The `$eq` and `$and` operators are only used when necessary.
- [#343] Drag-and-drop functionality migrated
  - In order to make the `react-dnd` dependency completely optional when the `enableDragAndDrop` prop was not set to `true`, drag-and-drop functionality was extracted from `react-querybuilder` into a new package called [`@react-querybuilder/dnd`](https://www.npmjs.com/package/@react-querybuilder/dnd).
  - The new package has `peerDependencies` of `react-dnd` and `react-dnd-html5-backend` (each of which can be any version >= 14, as long as they match), but no hard `dependencies`. The only external dependencies in the main package now are `immer` and `clsx`.
  - **Upgrade path:** To enable drag-and-drop functionality in v5, nest `<QueryBuilder />` within a `<QueryBuilderDnD />` element. The `enableDragAndDrop` prop is implicitly `true` when using `QueryBuilderDnD`, so you no longer need to set it explicitly unless it should be `false` (which can be set on `QueryBuilderDnD` _or_ `QueryBuilder`).

    ```diff
     export function App() {
       return (
    -    <QueryBuilder enableDragAndDrop />
    +    <QueryBuilderDnD>
    +      <QueryBuilder />
    +    </QueryBuilderDnD>
       );
     }
    ```

  - If your application already uses `react-dnd` and renders `DndProvider` higher in the component tree, replace `QueryBuilderDnD` with `QueryBuilderDndWithoutProvider`.

### Fixed

- [#324] The `@react-querybuilder/material` package now properly inherits the theme configuration from ancestor `ThemeProvider`s. Note: the `@mui/material` components are now loaded asynchronously by default, so the query builder will initially be rendered with the default components. See the [documentation](https://react-querybuilder.js.org/docs/compat#preload-mui-components) or the [README](https://github.com/react-querybuilder/react-querybuilder/blob/main/packages/material/README.md) to find out how to render the MUI components immediately.
- `parseCEL` now handles strings correctly (including multi-line strings).
- [#389] `AntDValueSelector` properly handles empty string values in multiselect mode.

### Added

- Each [compatibility package](https://react-querybuilder.js.org/docs/compat) now exports its own context provider that injects the appropriate `controlElements` and `controlClassnames` properties into any descendant `QueryBuilder` components (composition FTW!). This is now the recommended usage for all compatibility packages.
- The [`onAddRule`](https://react-querybuilder.js.org/docs/api/querybuilder#onaddrule) and [`onAddGroup`](https://react-querybuilder.js.org/docs/api/querybuilder#onaddgroup) callback props now receive an optional "context" parameter as the fourth argument. This parameter can be provided by a custom `addRuleAction`/`addGroupAction` component to its `handleOnClick` prop. This allows users to alter or replace the default rule based on arbitrary data. For example, the `addRuleAction` component could render two "add rule" buttons which add different rules depending on which one was clicked, as long as they provided a different `context` parameter.
- When drag-and-drop is enabled, rules will be copied instead of moved if the user has a modifier key (<kbd>Alt</kbd> on Windows/Linux, <kbd>⌥ Option</kbd> on Mac) pressed when the drop occurs.
- `formatQuery` has a new `ruleProcessor` configuration option applicable to non-SQL query language formats. When provided, the entire rule output will be determined by the function. For the relevant formats, `valueProcessor` already behaved this way; the default "value" processors have been renamed to `defaultRuleProcessor[Format]` to clarify the behavior. The default processors' original "value" names are deprecated but still available (with no immediate plans to remove them).
- `parseSQL` will now ignore a leading `WHERE` keyword, e.g. `parseSQL("WHERE firstName = 'Steve'")` will not fail to produce a query rule like in v4.

<details>

<summary>Miscellaneous</summary>

- The [documentation site](https://react-querybuilder.js.org/) now has separate documentation for past versions.
- The `controlElements` prop has a new option: `inlineCombinator`. By default, this is a small wrapper around the `combinatorSelector` component that is used when either `showCombinatorsBetweenRules` or `independentCombinators` is `true`. The `inlineCombinator` option was only added to support `@react-querybuilder/dnd`, so there is almost certainly no reason to use it directly.

</details>

## [v4.5.3] - 2022-09-28

### Fixed

- [#364] The array passed to the `fields` prop was being mutated if it contained duplicates, whether they were duplicate field `name`s or option group `label`s. The `fields` prop is now treated as immutable.
- [#374] `RuleGroup` was using unstable keys to render elements in the `rules` array. Keys are now stable based on `id` properties, which are auto-generated if not provided in the `query`/`defaultQuery` prop.

## [v4.5.2] - 2022-08-19

### Fixed

- Backslashes are now properly escaped when `formatQuery` generates `JSON.parse`-able strings ("mongodb" and "json_without_ids" formats).
- The `parse*` import methods properly handle backslashes.
- [#353] The `moment` package is no longer included in the build for `@react-querybuilder/antd`.

### Added

- [#333] When a rule has an `operator` of "between"/"notBetween" and either `valueSource: "field"` or `valueEditorType: "select"`, the default `ValueEditor` will display two drop-down lists. The values of the drop-down lists will be joined with a comma when the rule's `value` property is updated.
- [#337] In conjunction with the "between"-related enhancements above, a new Boolean prop has been added to `<QueryBuilder />` called `listsAsArrays`. This prop works in a similar manner to the [`parse*` option of the same name](https://react-querybuilder.js.org/docs/api/import#lists-as-arrays). When the prop is `true`, `ValueEditor` (and `ValueSelector` for `multiple: true`) will store lists of values, including "between" value pairs, as proper arrays instead of comma-separated strings.
  - Existing, default format:
    - `{ field: "f1", operator: "between", value: "f2,f3", valueSource: "field" }`
  - `listsAsArrays` format:
    - `{ field: "f1", operator: "between", value: ["f2", "f3"], valueSource: "field" }`

## [v4.5.1] - 2022-06-21

### Fixed

- The type `ValueProcessor` was incorrectly including the new `ValueProcessorByRule` type. `ValueProcessor` is now simply an alias for `ValueProcessorLegacy`, which should undo a breaking change from [v4.5.0].

## [v4.5.0] - 2022-06-19

### Changed

_TL;DR: These are probably not breaking changes._

<details>

<summary>While a breaking change in a minor release technically violates <a href="https://semver.org/">semver</a>, the change in question is only "breaking" in a very rare--possibly non-existent--case. The <em>only</em> case where this change will break anything is if you use <code>formatQuery</code> with a custom <code>valueProcessor</code> that accepts fewer than three (3) arguments. Click for details...</summary>

- [#319] `formatQuery` will now invoke custom `valueProcessor` functions with different arguments based on the function's `.length` property, which is the number of arguments a function accepts excluding those with default values:
  - If the `valueProcessor` function accepts fewer than three (3) arguments, it will be called like this:

  ```ts
  valueProcessor(rule, { parseNumbers });
  ```

  The first argument is the `RuleType` object directly from the query. The second argument is of type `ValueProcessorOptions`, which is a subset of `FormatQueryOptions` (currently `{ parseNumbers?: boolean; }`).
  - To maintain the current behavior (`valueProcessor(field, operator, value, valueSource)`), make sure the `valueProcessor` function accepts at least three arguments _with no default values_ (do not use `=` for the first three arguments). For example, the following code will log `length: 1`:

  ```ts
  const valueProcessor = (field: string, operator = '=', value = '') => '...';
  console.log(`length: ${valueProcessor.length}`);
  ```

  - If you use TypeScript, these conditions will be enforced automatically.

</details>

### Added

- [#319] Invoking `valueProcessor` with the full `RuleType` object provides access to much more information about specific rules. Standard properties that were previously unavailable include `path`, `id`, and `disabled`, but any custom properties will also be accessible.
  - The default value processors for "sql", "parameterized", "parameterized_named", "mongodb", "cel", and "spel" formats have not changed, but alternate functions using the new `fn(rule, options)` signature are now available:
    - `defaultValueProcessorByRule`
    - `defaultValueProcessorCELByRule`
    - `defaultValueProcessorMongoDBByRule`
    - `defaultValueProcessorSpELByRule`
- [#320]/[#323] New parser functions (also available as standalone builds in the `dist` folder). Click the respective "Import from [format]" button in [the demo](https://react-querybuilder.js.org/react-querybuilder) to try them out.
  - `parseJsonLogic` takes a [JsonLogic](https://jsonlogic.com/) object and converts it to `RuleGroupType`.
  - `parseCEL` takes a [CEL](https://cel.dev) string and converts it to `RuleGroupType`. Click the "Import from CEL" button in [the demo](https://react-querybuilder.js.org/react-querybuilder).
- [#328] New utility function `transformQuery` recursively processes rule groups and rules with the provided `ruleProcessor`, `ruleGroupProcessor`, and other options ([documentation](https://react-querybuilder.js.org/docs/api/misc#transformquery)).

### Fixed

- [#323] `formatQuery` outputs will now escape quotation marks when appropriate:
  - For SQL ("sql", "parameterized", "parameterized_named"), single quotes will be doubled up, e.g. `(firstName = 'Ra''s')`
  - For other formats, double or single quotes will be escaped with a backslash if necessary (`firstName == 'Ra\'s'` or `firstName == "Ra\"s"`).
- [#323] The standalone builds of `formatQuery` and `parseSQL` no longer include React and are not minified.

## [v4.4.1] - 2022-06-03

### Added

- New export format options:
  - **JsonLogic** ([`formatQuery` docs](https://react-querybuilder.js.org/docs/api/export#jsonlogic), [JsonLogic.com](https://jsonlogic.com/))
  - **Spring Expression Language (SpEL)** ([`formatQuery` docs](https://react-querybuilder.js.org/docs/api/export#spel), [docs.spring.io](https://docs.spring.io/spring-framework/docs/current/reference/html/core.html#expressions-language-ref))
- MongoDB export format now supports `RuleGroupTypeIC` (independent combinators).

## [v4.4.0] - 2022-05-30

### Changed

(This list may look long, but the breaking changes should only affect a small minority of users.)

- Several utility functions that were trivial or only really useful internal to this package are no longer exported from `react-querybuilder`. To see which ones, check [the `internal` folder](https://github.com/react-querybuilder/react-querybuilder/tree/v4.4.0/packages/react-querybuilder/src/internal). All exports from that folder were previously exported from [the `utils` folder](https://github.com/react-querybuilder/react-querybuilder/tree/v4.4.0/packages/react-querybuilder/src/utils), which is re-exported in its entirety from the [main entry point](https://github.com/react-querybuilder/react-querybuilder/blob/v4.4.0/packages/react-querybuilder/src/index.ts#L8).
- The `RuleProps` and `RuleGroupProps` interfaces have deprecated the props that were individual properties of rules/groups, and have added a prop containing the full rule or group object. This should only affect users that implement a custom `<RuleGroup />` component but use the default `<Rule />` component, since `<Rule />` now expects a `rule` prop.
  - In `RuleProps`: `field`, `operator`, `value`, and `valueSource` are deprecated and replaced by `rule: RuleType`.
  - In `RuleGroupProps`: `combinator`, `rules`, and `not` are deprecated and replaced by `ruleGroup: RuleGroupTypeAny`.
- Internal methods for immutably updating queries have been moved from the `schema` prop to the new `actions` prop on both `RuleProps` and `RuleGroupProps`. Custom `<Rule />` and `<RuleGroup />` components will need to adjust their prop declarations.

### Fixed

- `vite-tsconfig-paths` was mistakenly added to the `dependencies` list instead of `devDependencies` for the main package in [v4.1.3].

### Added

- `debugMode` now triggers logging when the query or options are updated and when a query update fails for some reason (e.g. the path is disabled).
- New `onLog` callback prop is used instead of `console.log` when `debugMode` is `true`.
- As a consequence of the new properties on `RuleProps` and `RuleGroupProps` (`rule` and `ruleGroup`, respectively), custom `<Rule />` and `<RuleGroup />` components now have access to their full rule/group objects, including any non-standard properties. This can greatly simplify the use of customized query objects.
- `<QueryBuilder />` will detect potential problems with using the component in a controlled vs uncontrolled manner and will log errors to the console (in "development" mode only). This includes the following situations:
  - Both `query` and `defaultQuery` props are defined (TypeScript will complain about this at compile time, errors will be logged at run time)
  - `query` prop is undefined in one render and then defined in the next render
  - `query` prop is defined in one render and then undefined in the next render

## [v4.3.1] - 2022-05-21

### Changed

- If using TypeScript, custom `operatorSelector` components will now need to accommodate `OptionGroup<NameLabelPair>[]` in addition to the normal `NameLabelPair[]`.

### Added

- [#304] Many compatibility components now accept the props of the rendered library component in addition to the standard props ([see documentation](https://react-querybuilder.js.org/docs/compat#customization)), allowing customization specific to the style library.
- [#306] New prop `autoSelectOperator` ([documentation](https://react-querybuilder.js.org/docs/api/querybuilder#autoselectoperator)) behaves like [`autoSelectField`](https://react-querybuilder.js.org/docs/api/querybuilder#autoselectfield) but for the operator selector.
  - The `fields` and `operators` properties of the `translations` prop object now accept `placeholderName`, `placeholderLabel`, and `placeholderGroupLabel` properties ([documentation](https://react-querybuilder.js.org/docs/api/querybuilder#translations)). These translatable strings set the default field and operator values and labels when `autoSelectField` and/or `autoSelectOperator` are set to `false`.
  - Corresponding options were also added to [`formatQuery`](https://react-querybuilder.js.org/docs/api/export#placeholder-values), which will now ignore rules where the `field` or `operator` match the placeholder values for most export formats.
- [#303] Added support for wildcards concatenated to field names in `parseSQL`. Examples:
  - SQL `"lastName LIKE firstName || '%'"` would generate `RuleType` object:

    ```json
    {
      "field": "lastName",
      "operator": "beginsWith",
      "value": "firstName",
      "valueSource": "field"
    }
    ```

  - SQL `"lastName NOT LIKE '%' || firstName || '%'"` would generate `RuleType` object:

    ```json
    {
      "field": "lastName",
      "operator": "doesNotContain",
      "value": "firstName",
      "valueSource": "field"
    }
    ```

### Fixed

- [#301] `react-querybuilder` and the compatibility packages are all built with React v18 now (the `peerDependencies` version is still `">=16.8.0"`). Previous 4.x versions were usable within React 18 applications, but now the build and tests explicitly use it.
- [#308] The CodeSandbox CI template is now located [within the repository](https://github.com/react-querybuilder/react-querybuilder/tree/main/examples/ci), and several other CodeSandbox-compatible examples have been added as well (see [examples folder](https://github.com/react-querybuilder/react-querybuilder/tree/main/examples)).

## [v4.2.5] - 2022-05-12

### Added

- Added two options to the `translations` prop: `fields.placeholderLabel` and `fields.placeholderGroupLabel`. These will be used in place of the default `"------"` when the [`autoSelectField` prop](https://react-querybuilder.js.org/docs/api/querybuilder#autoselectfield) is set to `false`.
- All translation properties are now optional.

## [v4.2.4] - 2022-05-12

### Added

- Added a `parseNumbers` option for `formatQuery`.
- Added a `debugMode` prop on `<QueryBuilder />`.

## [v4.2.3] - 2022-04-05

### Added

- [Common Expression Language (CEL)](https://cel.dev) export format for `formatQuery`.

## [v4.2.2] - 2022-03-12

### Fixed

- This release fixes the "IC" aka "independent combinator" type exports (`RuleGroupTypeIC`, etc.).

## [v4.2.1] - 2022-03-03

### Added

- This release adds an `operator` parameter to the `comparator` function property of the `Field` interface.

## [v4.2.0] - 2022-02-02

### Changed

- When calling `formatQuery` with the "mongodb" format and a custom `valueProcessor`, the `valueProcessor` function will now need to return the full expression object and not just the operator/value portion. For example, `defaultMongoDBValueProcessor('firstName', '=', 'Steve')` previously returned `{"$eq":"Steve"}`, but now returns `{"firstName":{"$eq":"Steve"}}`.

### Fixed

- [#276] When using `react-querybuilder` v4 within an application that already implemented `react-dnd`, an error would appear: "Cannot have two HTML5 backends at the same time." This can now be resolved by using the `<QueryBuilderWithoutDndProvider />` component instead of `<QueryBuilder />`. They are functionally the same, but the former allows (in fact, _relies on_) a `react-dnd` backend (e.g. `react-dnd-html5-backend`) to be implemented higher up in the component tree.
- Previously, the `parseSQL` method would accept boolean comparison clauses with an identifier (field name) on the left or right of the operator, but not on both sides (at least one side had to be a primitive string, numeric, or boolean). If the identifier was on the right, `parseSQL` would flip the clause so that the field name was on the left and the value on the right, but it wouldn't flip the operator (`<` should become `>`, etc.). The operator will now be flipped when appropriate.

### Added

- [Compare fields to other fields](https://react-querybuilder.js.org/docs/api/valueeditor#value-sources). The default `<ValueEditor />` component can now display a [filterable](https://react-querybuilder.js.org/docs/api/valueeditor#filtering-the-field-list) list of fields from the `fields` prop given the right configuration. [`formatQuery`](https://react-querybuilder.js.org/docs/api/export#value-sources) and [`parseSQL`](https://react-querybuilder.js.org/docs/api/import#fields-as-value-source) have also been updated to support this feature.
- [Query tools](https://react-querybuilder.js.org/docs/api/misc#query-tools): Several methods are now available to assist with manipulation of query objects outside the context of a `<QueryBuilder />` element:
  - `add` - appends a new rule or group (and a preceding independent combinator if appropriate) to the end of a rule group's `rules` array
  - `remove` - removes a rule or group (and the preceding independent combinator if one exists)
  - `update` - updates a property of a rule or group, or updates an independent combinator
  - `move` - moves (or clones, with new `id` and `path`) a rule or group to a new location in the query tree
- [Lock buttons](https://react-querybuilder.js.org/docs/api/querybuilder#showlockbuttons): Use the `showLockButtons` prop to enable locking/unlocking (i.e. disabling/enabling) individual rules and groups ([demo](https://react-querybuilder.js.org/react-querybuilder/#autoSelectField=true&resetOnFieldChange=true&showLockButtons=true)).
- New [`valueEditorType` and `inputType` options](https://react-querybuilder.js.org/docs/api/valueeditor): In addition to the previously available options ("text", "select", "checkbox", "radio"), the following new options are now officially implemented in the default `<ValueEditor />` and all [compatibility packages](https://react-querybuilder.js.org/docs/compat):
  - `valueEditorType`
    - "textarea"
    - "multiselect"
  - `inputType`
    - "date"
    - "datetime-local"
    - "time"
- A [UMD build](https://react-querybuilder.js.org/docs/umd) is now available ([demo](https://react-querybuilder.js.org/react-querybuilder/umd.html)).
- The [`fields` prop](https://react-querybuilder.js.org/docs/api/querybuilder#fields) can now accept an object of type `Record<string, Field>`. (`Field[]` and `OptionGroup<Field>[]` are still supported.)
- Each [compatibility package](https://react-querybuilder.js.org/docs/compat) now exports an object ready-made for the `controlElements` prop (as well as `controlClassnames` in the case of [Bootstrap](https://www.npmjs.com/package/@react-querybuilder/bootstrap)). No need to assign each component individually anymore.

## [v4.1.3] - 2022-01-18

### Fixed

- The path to the CommonJS build was wrong in package.json for the main package. This has been fixed.
- The `RuleGroupArray` type (used for the `rules` property of `RuleGroupType`) has been simplified to `(RuleType | RuleGroupType)[]`. This should make it easier to extend and/or narrow `RuleGroupType`.

## [v4.1.2] - 2022-01-12

### Fixed

- `parseSQL` was returning conventional rule groups (combinators at the group level) in some situations even when the `independentCombinators` option was set to `true`. The option will now guarantee a return type of `RuleGroupTypeIC`.

### Added

- Added `convertQuery` method to toggle a query between the conventional structure with combinators at the group level (`RuleGroupType`) and the "independent combinator" structure (`RuleGroupTypeIC`, used with the `independentCombinators` prop). For unidirectional conversions, `convertToIC` and `convertFromIC` are also available.
- The specific return type of the `parseSQL` method (`RuleGroupType` or `RuleGroupTypeIC`) is now inferred from the parameters.

## [v4.1.1] - 2022-01-10

### Fixed

- Improved recursive types `RuleGroupType` and `RuleGroupTypeIC` to pass down the `R` (rule) and `C` (combinator) generics to the `rules` array.

## [v4.1.0] - 2022-01-09

### Fixed

- Minimum TypeScript version has been lowered to 4.1.2, down from 4.5 in `react-querybuilder` v4.0.0.

### Added

- All `ValueSelector`-based components, including field selectors, operator selectors, combinator selectors, and value editors where the `type` is "select" now support option groups. Pass `{ label: string; options: NameLabelPair[] }[]` instead of `NameLabelPair[]`.
- TypeScript types for rules and groups now use generics which can be used to narrow certain member types more easily.

## [v4.0.0] - 2021-12-28

### Changed

- Minimum TypeScript version is now 4.5.0.
- The default styles (`query-builder.css` and `query-builder.scss`) now use flexbox. This should allow greater flexibility and more consistent styling, but you'll need to use a different stylesheet for IE due to poor flexbox support. The [new IE-compatible demo page](https://react-querybuilder.js.org/react-querybuilder/ie11.html) uses styles more suitable for IE.
- `onAddRule` and `onAddGroup` callbacks now pass a `number[]` (`parentPath`) as the second argument instead of a `string` (`parentId`).
- The exported method `findRule` has been replaced by `findPath`, which is useful in conjunction with the previously mentioned `onAddRule` and `onAddGroup` callbacks.
- A new drag handle element will always be rendered at the front of every rule and rule group header element, regardless of whether you enable the drag-and-drop feature (see Features section below). If drag-and-drop is disabled (the default setting), you should hide the drag handle by either (1) using the default stylesheet which hides it automatically when drag-and-drop is disabled, or (2) hiding it with a style rule like `.queryBuilder-dragHandle { display: none; }`.
- Cloning a rule or group will insert the clone immediately after the original item instead of as the last item of the parent group.

<details>

<summary>Click to show internal changes (shouldn't affect most users)</summary>

- Dropped `lodash` dependency. Added `immer` and `react-dnd`.
- `Rule` and `RuleGroup` props now include `path: number[]`, and `id` may be undefined.
- `getLevel` has been removed from the `schema` prop (internally we just use `path.length` now).
- The following functions that are part of the `schema` prop have been refactored to use `path` or `parentPath` instead of `id` or `parentId`: `onGroupAdd`, `onGroupRemove`, `onPropChange`, `onRuleAdd`, `onRuleRemove`.

</details>

### Fixed

- The default `ValueEditor` component was calling the `useEffect` hook conditionally, which is _way_ against the [Rules of Hooks](https://reactjs.org/docs/hooks-rules.html). It is now called unconditionally.
- [#258] When the `formatQuery` export format is "mongodb", the resulting string can be parsed by `JSON.parse` ([@mylawacad](https://github.com/mylawacad))

### Added

- Shiny new documentation site! [react-querybuilder.js.org](https://react-querybuilder.js.org)
- We now provide official compatibility components for several popular style frameworks (as seen in the [demo](https://react-querybuilder.js.org/react-querybuilder)), with more to come! Check out the [`@react-querybuilder` org on npm](https://www.npmjs.com/org/react-querybuilder).
- All props on the `<QueryBuilder />` component are now optional
- `<QueryBuilder />` is now a properly controlled or uncontrolled component depending on which props are passed in. If you pass a `query` prop, the query will not change until a new `query` is passed in. You should use the parameter of the `onQueryChange` callback to update the `query` prop. Typically this involves using React's `useState` hook. To render an _uncontrolled_ component, don't pass a `query` prop. You can set the initial query by using the new `defaultQuery` prop, and you can still listen for changes with `onQueryChange`.
- The `query-builder.scss` file now uses variables instead of hard-coded colors and spacing. Feel free to import it and override the default values with your own theme's colors/styles/etc.
- Drag-and-drop! [Pass the `enableDragAndDrop` prop](https://react-querybuilder.js.org/react-querybuilder/#enableDragAndDrop=true) to display a drag handle on each rule and group header. Users will be able to reorder and relocate rules and groups.
- Independent combinators! Wait...what does that even mean? [When the `independentCombinators` prop is `true`](https://react-querybuilder.js.org/react-querybuilder/#independentCombinators=true), `<QueryBuilder />` will insert an independent "and/or" selector between each pair of sibling rules/groups. This new feature shouldn't introduce any breaking changes since it's opt-in, i.e. if `independentCombinators` is undefined or `false`, then the `<QueryBuilder />` should behave basically the same as it did in v3.x.
- New `disabled` prop to prevent changes to the query. All sub-components and form elements get the `disabled` prop as well. Pass `true` to disable the entire query, or pass an array of paths to disable specific rules/groups.
- `parseSQL` method to import queries from SQL ([documentation](https://react-querybuilder.js.org/docs/api/import) / [demo](https://react-querybuilder.js.org/react-querybuilder/) -- click the "Load from SQL" button).
- `formatQuery` accepts a new `format` type: "parameterized_named" ([documentation](https://react-querybuilder.js.org/docs/api/export#named-parameters)). This new format is similar to "parameterized", but instead of anonymous `?`-style bind variables, each parameter is given a unique name based on the field name and the order in the query. A corresponding `paramPrefix` option is available in order to use a different character than the default ":" within the `sql` string.

### Miscellaneous

<details>

<summary>v4.0.0-beta.* releases</summary>

#### [v4.0.0-beta.8] - 2021-12-24

##### Fixed

- [#255] Fix a couple of issues with the "mongodb" `formatQuery` export type ([@mylawacad](https://github.com/mylawacad))

##### Added

- [#261] `valueProcessor` for "mongodb" export format
- [#252] Export `RuleGroup` component ([@ZigZagT](https://github.com/ZigZagT))
- [#250] Bulma compatibility package and demo
- [#248] `disabled` prop

#### [v4.0.0-beta.7] - 2021-12-13

##### Fixed

- [#247] Fix drag-and-drop for `independentCombinators`

#### [v4.0.0-beta.6] - 2021-11-27

- Maintenance release focused on converting to a monorepo with Vite driving the build process.

##### Added

- If using `react-querybuilder` with NodeJS, and you only want to use the `formatQuery` function, you no longer have to install React on the server as well. Just `import formatQuery from 'react-querybuilder/dist/formatQuery'`. Note: TypeScript types are not available for this export.

#### [v4.0.0-beta.5] - 2021-11-12

##### Changed

- Earlier 4.0 beta releases had an `inlineCombinators` prop. This has been renamed to `independentCombinators`.
- Dropped `lodash` dependency. Added `immer` and `react-dnd`.
- **_Styles_**
  - The default styles now use flexbox. This should allow greater flexibility and more consistent styling.
  - The `query-builder.scss` file now uses variables instead of hard-coded colors and spacing. Feel free to import it and override the default values with your own theme's colors/styles/etc.
- **_Structure_**
  - A new drag handle element sits at the front of every rule and rule group header element. If you are not using the drag-and-drop feature (see Features section below), you should hide the drag handle by using the default stylesheet which hides it automatically when `enableDragAndDrop` is `false`, or hide it with a rule like `.queryBuilder-dragHandle { display: none; }`.
- **_Behavior_**
  - `<QueryBuilder />` is now a properly controlled or uncontrolled component depending on which props are passed in. If you pass a `query` prop, the query will not change until a new `query` is passed in. You should use the parameter of the `onQueryChange` callback to update the `query` prop. Typically this involves using React's `useState` hook. To render an _uncontrolled_ component, don't pass a `query` prop. You can set the initial query by using the new `defaultQuery` prop, and you can still listen for changes with `onQueryChange`.

##### Added

- [#235] Drag-and-drop! Pass the `enableDragAndDrop` prop to display a drag handle on each rule and group header. Users will be able to reorder rules and groups with the click (and drag) of a mouse.
- New IE11-compatible demo page.

#### [v4.0.0-beta.4] - 2021-11-03

##### Fixed

- [v4.0.0-beta.3] had an outdated build

##### Added

- All props on the `<QueryBuilder />` component are now optional

#### [v4.0.0-beta.3] - 2021-11-03

##### Added

- [#231] `inlineCombinators` prop. When `true`, `<QueryBuilder />` will insert an independent combinator (and/or) selector between each pair of sibling rules/groups. This new feature shouldn't introduce any breaking changes, i.e. if `inlineCombinators` is undefined or `false`, then the `<QueryBuilder />` should behave the same as it did in v4.0.0-beta.2. However, the TypeScript types are _significantly_ more complex in this release so we're going to leave this beta out for a while before releasing v4.0.0 properly.

#### [v4.0.0-beta.2] - 2021-10-29

##### Added

- [#230] `parseSQL` method to import queries from SQL (try the [demo](https://react-querybuilder.js.org/react-querybuilder/)).

#### [v4.0.0-beta.1] - 2021-10-23

##### Changed

- [#229] Path-based query management
  - `Rule` and `RuleGroup` props now include `path: number[]`, and `id` may be undefined.
  - `getLevel` has been removed from the `schema` prop.
  - The following functions that are part of the `schema` prop have been refactored to use `path` or `parentPath` instead of `id` or `parentId`: `onGroupAdd`, `onGroupRemove`, `onPropChange`, `onRuleAdd`, `onRuleRemove`.
  - `onAddRule` and `onAddGroup` callbacks now pass a `number[]` (`parentPath`) as the second argument instead of a `string` (`parentId`).
  - The exported method `findRule` has been replaced by `findPath`, which is useful in conjunction with the previously mentioned, refactored `onAddRule` and `onAddGroup` callbacks.
  - The `onQueryChange` callback's argument, the current query object, will include a `path` for each rule and group. The `formatQuery` default output format, "json", will also include `path`s.
  - Rule and group `div`s now include a `data-path` attribute.

##### Added

- `formatQuery` accepts a new `format` type: `"parameterized_named"`. This new format is similar to `"parameterized"`, but instead of anonymous `?`-style bind variables, each parameter is given a unique name based on the field name and the order in the query. A corresponding option `paramPrefix` is available in order to use a different character than the default ":" within the `sql` string.
- [#228] CodeSandbox CI

</details>

## [v3.12.1] - 2021-10-06

### Changed

- The default `ValueEditor` will force the `<input />` control to have `type="text"` if the field's `inputType` is "number" and the `operator` is "between" or "notBetween". When the `operator` changes to something else, the control will revert to `type="number"` and reset the `value` if the `value` included a comma (",").
- The "parameterized" output of the `formatQuery` function will now include native numbers and boolean values in the `params` array if a rule's `value` property is a number or boolean. Previously the array included `"TRUE"` or `"FALSE"` for boolean values, and numbers were converted to strings, e.g. old way -> `params:["string","12","14","TRUE"]`, new way -> `params:["string",12,14,true]`.

### Fixed

- Several bugs were squashed in the `formatQuery` function when dealing with the "in", "notIn", "between", and "notBetween" operators.
- A couple of bugs were fixed in the [demo](https://react-querybuilder.js.org/react-querybuilder/).

## [v3.12.0] - 2021-10-04

### Changed

- The only potentially breaking change in the main `<QueryBuilder />` component is the addition of a `<div>` in the JSX output that wraps the child rules/groups of each group. It would only affect custom CSS rules like `.ruleGroup > .rule`, since `.rule` is no longer an immediate child of `.ruleGroup`. Now use something like `.ruleGroup > .ruleGroup-body > .rule`.
- The `formatQuery` function will now ignore invalid rules for "sql", "parameterized", and "mongodb" output types. This includes rules that match one or more of the following criteria:
  - The rule fails validation (see validation feature below) based on the validation map from the query validator or the result of the field validator.
  - The rule's `operator` is "in" or "notIn" and the value is neither a non-empty string nor an array with at least one element.
  - The rule's `operator` is "between" or "notBetween" and the value is neither an array of length two (`rule.value.length === 2`) nor a string with exactly one comma that isn't the first or last character (`rule.value.split(',').length === 2` and neither element is an empty string).
- Cleaned up some internal stuff and dropped three dependencies! [Lodash](https://lodash.com) is now the only external dependency.

### Added

- [#225] [Validation](https://react-querybuilder.js.org/docs/3/intro#validator): pass a `validator` prop to validate the entire query, or include a `validator` attribute on each field in the `fields` array to validate each rule based on the selected field.
  - CSS classes will be added (`"queryBuilder-valid"` or `"queryBuilder-invalid"`) to validated rules and groups, and all sub-components will receive the validation result as a prop.
  - The `formatQuery` function has two new validation-related options: (1) `validator` (same signature as the prop mentioned earlier) and (2) `fields` (same shape as the `fields` prop). Rules and groups deemed invalid will be ignored if the output format is "sql", "parameterized", or "mongodb".
- [#223] [Rule/group cloning](https://react-querybuilder.js.org/docs/3/intro#showclonebuttons): pass the `showCloneButtons` prop to enable duplication of rules and groups. Associated `controlElements` properties are also available for custom clone button components.
- [#224] [Add rule to new groups](https://react-querybuilder.js.org/docs/3/intro#addruletonewgroups): pass the `addRuleToNewGroups` prop to add the default rule to all new groups automatically.
- [#224] [Default operator](https://react-querybuilder.js.org/docs/3/intro#getdefaultoperator): pass a `getDefaultOperator` function prop to determine which operator is set for new rules (or include a `defaultOperator` attribute on objects in the `fields` array to set the default operator for specific fields).
- [#224] [Cancel or modify a new rule](https://react-querybuilder.js.org/docs/3/intro#onaddrule)/[group](https://react-querybuilder.js.org/docs/3/intro#onaddgroup): use the `onAddRule` and `onAddGroup` callbacks to return a new rule/group that will be added instead of the default, or return `false` to cancel the addition of the new rule/group. _(Note: to completely prevent the addition of new groups, you can also pass `controlElements={{ addGroupAction: () => null }}` which will hide the "+Group" button.)_
- [New "between" and "not between" default operators](https://react-querybuilder.js.org/docs/3/intro#operators): the [`formatQuantity`](https://react-querybuilder.js.org/docs/3/intro#formatquantity) function has also been updated to handle the new operators properly.
- The [demo](https://react-querybuilder.js.org/react-querybuilder/) has been updated with all the new features, and now includes tooltips on options and links to relevant documentation.

## [v3.11.1] - 2021-09-18

### Changed

- Relaxed and corrected types related to `NameLabelPair`
- Simplified `formatQuery` for MongoDB

## [v3.11.0] - 2021-08-24

### Added

- [#218] `autoSelectField` prop. When set to `false`, prevents automatic selection of the first field in new rules by adding an "empty" choice as the first option. When the "empty" option is selected, the operator and value components for that rule will not be displayed.

## [v3.10.1] - 2021-08-19

### Added

- [#214] `"mongodb"` query export format ([@CodMonk](https://github.com/CodMonk))

## [v3.10.0] - 2021-07-27

### Added

- New item in the `translations` prop object: `notToggle.label`
- [#210] Customizable label for "not" toggle component ([@jakeboone02](https://github.com/jakeboone02))

## [v3.9.9] - 2021-03-05

### Changed

- `field`, `fieldData`, and `operator` are now required in `ValueEditorProps`

## [v3.9.8] - 2021-02-22

### Added

- [#190] Export default components `ActionElement`, `NotToggle`, `ValueEditor`, and `ValueSelector` ([@jakeboone02](https://github.com/jakeboone02))

## [v3.9.7] - 2021-02-18

### Fixed

- [#188] Any extra attributes in the `query` prop will be persisted ([@jakeboone02](https://github.com/jakeboone02))

## [v3.9.6] - 2021-02-15

### Fixed

- Add base CSS to the package

## [v3.9.5] - 2021-02-08

### Fixed

- Updated README.md for npm

## [v3.9.4] - 2021-02-06

### Fixed

- Critical bug with [v3.9.3] where React wasn't in scope

## [v3.9.3] - 2021-02-05

### Added

- [#179] Added `enableMountQueryChange` prop to allow disabling initial `onQueryChange` call ([@saurabhnemade](https://github.com/saurabhnemade))

## [v3.9.2] - 2021-01-24

### Added

- [#178] Export several default configuration options ([@jakeboone02](https://github.com/jakeboone02))
  - `defaultCombinators`
  - `defaultOperators`
  - `defaultTranslations`
  - `defaultValueProcessor`

## [v3.9.1] - 2021-01-17

### Changed

- [#175] Replaced `nanoid` with `Math.random()` ([@jakeboone02](https://github.com/jakeboone02))

### Fixed

- This release removes the requirement to re-map the `window.msCrypto` object to `window.crypto` for IE11. Woohoo!

## [v3.9.0] - 2020-12-07

### Added

- [#171] Add `context` prop to pass arbitrary data to custom components ([@jakeboone02](https://github.com/jakeboone02))

## [v3.8.4] - 2020-11-16

### Added

- [#167] `placeholder` support for text fields ([@eddie-xavi](https://github.com/eddie-xavi))

## [v3.8.3] - 2020-11-04

### Fixed

- Bug with using false as `defaultValue`

## [v3.8.2] - 2020-11-03

### Fixed

- [#164] Fixed setting of default values ([@jakeboone02](https://github.com/jakeboone02))

## [v3.8.1] - 2020-10-23

### Fixed

- Gets correct default operator when using field-level config

## [v3.8.0] - 2020-10-09

### Changed

- The default operators list has been rearranged so that `"="` is first in the list and therefore the default for new rules. Previously it was `"null"`.

### Added

- Several options that required the use of functions at the query level can now be configured at the field level:
  - Operators: use the `operators` property on a field instead of the `getOperators` prop
  - Value editor type: use the `valueEditorType` property on a field instead of the `getValueEditorType` prop
  - Input type: use the `inputType` property on a field instead of the `getInputType` prop
  - Values: if the value editor type is `select` or `radio`, use the `values` property on a field instead of the `getValues` prop
  - Default value: use the `defaultValue` property on a field instead of the `getDefaultValue` prop
- [#160] Added field-level configuration options ([@jakeboone02](https://github.com/jakeboone02))

## [v3.7.1] - 2020-10-07

### Fixed

- [#158] `createRule` was setting `name` to `undefined` when fields are empty ([@saurabhnemade](https://github.com/saurabhnemade))

## [v3.7.0] - 2020-10-04

### Added

- [#157] `getDefaultField` and `getDefaultValue` props ([@jakeboone02](https://github.com/jakeboone02))

### Fixed

- Allow nulls to be returned from getOperators and getValueEditorType

## [v3.6.0] - 2020-10-01

### Changed

- [#155] Refactored `formatQuery` options ([@jakeboone02](https://github.com/jakeboone02))
  - `valueProcessor` is no longer the third argument of `formatQuery`. To use a custom `valueProcessor`, pass an options object as the second parameter and include `valueProcessor` as a key in that object.
  - When the `formatQuery` format is set to `sql` (either by `formatQuery(query, 'sql')` or `formatQuery(query, { format: 'sql' })`), the values will be quoted with single quotes instead of double quotes, e.g. `(name = 'Peter Parker')`.

## [v3.5.1] - 2020-06-22

### Fixed

- Prevent lodash from assigning global `_` variable 74ee1ca

## [v3.5.0] - 2020-06-20

### Changed

- [#145] Convert source to TypeScript ([@jakeboone02](https://github.com/jakeboone02))
- [#135] Reset `value` on `operator` change ([@artenator](https://github.com/artenator))

### Added

- Option to reset rule on operator change
- [#144] IE11 support ([@jakeboone02](https://github.com/jakeboone02))

## [v3.4.0] - 2020-06-15

### Added

- [#142] Customizable `Rule` component ([@jakeboone02](https://github.com/jakeboone02))

## [v3.3.0] - 2020-06-12

### Added

- [#141] `RuleGroup` can now be replaced with a custom component ([@rbalaine](https://github.com/rbalaine))

### Changed

- Some TypeScript type names have changed, e.g. `Rule` is now `RuleType` since `Rule` is an exported React component.

## [v3.2.0] - 2020-05-28

### Added

- [#139] `"parameterized"` option for `formatQuery` ([@jakeboone02](https://github.com/jakeboone02))

## [v3.1.2] - 2020-03-19

### Added

- `"json_without_ids"` option for `formatQuery`

## [v3.1.1] - 2020-02-18

### Fixed

- v3.1.0 published files were outdated

## [v3.1.0] - 2020-02-18

### Added

- [#122] `resetOnFieldChange` prop to control `value` and `operator` reset functionality on `field` change ([@lakk1](https://github.com/lakk1))

## [v3.0.2] - 2019-12-09

### Fixed

- [v3.0.1] published files were outdated

## [v3.0.1] - 2019-12-06

### Fixed

- [#117] Rule default value on add/change ([@xxsnakerxx](https://github.com/xxsnakerxx))

## [v3.0.0] - 2019-11-29

### Added

- [#115] Add `div.ruleGroup-header` ([@jakeboone02](https://github.com/jakeboone02))
  - A `div` with class `ruleGroup-header` now wraps around the rule group header elements to assist with styling those elements as a group. This may affect some custom CSS rules that depend on the particular HTML arrangement in versions earlier than 3.0.0.

## [v2.5.1] - 2019-11-11

### Fixed

- [#113] Passing `not` property to rule groups below root ([@RomanLamsal1337](https://github.com/RomanLamsal1337))

## [v2.5.0] - 2019-11-10

### Changed

- Lowercase operator labels

### Fixed

- [#111], [#112] `formatQuery` handle more operators ([@oumar-sh](https://github.com/oumar-sh))

## [v2.4.0] - 2019-09-23

### Added

- [#107] `fieldData` prop for custom `OperatorSelector` and `ValueEditor` components ([@jakeboone02](https://github.com/jakeboone02))

## [v2.3.0] - 2019-09-16

### Added

- [#104] Inversion (`"not"`) toggle switch for rule groups ([@jakeboone02](https://github.com/jakeboone02))
- [#103] Added `level` and rule `id` to DOM elements ([@srinivasdamam](https://github.com/srinivasdamam))

### Changed

- [#102] Replace `uuid` with `nanoid` ([@srinivasdamam](https://github.com/srinivasdamam))

## [v2.2.1] - 2019-08-29

### Fixed

- TypeScript definitions

## [v2.2.0] - 2019-08-29

### Added

- [#96] `showCombinatorsBetweenRules` prop
- [#95] `formatQuery` function

### Fixed

- Added missing props to new `ValueEditor` types
- Added `title` prop and completed `ValueEditor` props

## [v2.1.0] - 2019-08-27

### Added

- Enhanced default `ValueEditor` to handle multiple input types ([#94])

## [v2.0.1] - 2019-08-27

### Added

- [#93] Pass in new root to `_notifyQueryChange` ([@pumbor](https://github.com/pumbor))
- [#84] Add `className` prop to `ValueEditor`, pass it on to `input` element ([@kkkrist](https://github.com/kkkrist))

## [v2.0.0] - 2019-08-18

### Changed

- [#87] Hooks rewrite and increased test coverage ([@jakeboone02](https://github.com/jakeboone02))

### Fixed

- [#82] Removed type restrictions on rule `value`s ([@jakeboone02](https://github.com/jakeboone02))

## [v1.4.3] - 2018-04-08

### Fixed

- [#60] Fixed TypeScript function parameter definitions ([@jakeboone02](https://github.com/jakeboone02))

## [v1.4.2] - 2018-03-02

### Added

- [#55] Add optional `id` information in README ([@CharlyJazz](https://github.com/CharlyJazz))

## [v1.4.1] - 2018-03-02

### Added

- [#53] Add optional `id` property to `fields` ([@CharlyJazz](https://github.com/CharlyJazz))

## [v1.4.0] - 2017-12-11

### Fixed

- [#46] Types: Added `id` attribute to `RuleGroup` ([@jakeboone02](https://github.com/jakeboone02))

### Added

- [#47] Add `translations` prop to be able to set translatable texts ([@bubenkoff](https://github.com/bubenkoff))
- [#44] Add TypeScript typings ([@jakeboone02](https://github.com/jakeboone02))
- [#42] Converted `Rule` subcomponents to SFCs ([@jakeboone02](https://github.com/jakeboone02))

## [v1.3.8] - 2017-07-14

### Fixed

- [#37] package updates and making it compatible with codesandbox.io ([@pavanpodila](https://github.com/pavanpodila))

## [v1.3.6] - 2017-03-13

### Added

- [#28] Add `field` to operator selector control element ([@SamLoy](https://github.com/SamLoy))
- [#27] Added more context information to `controlElements` ([@SamLoy](https://github.com/SamLoy))

## [v1.3.5] - 2017-02-06

### Fixed

- [#24] README: Update live demo link to use v1.3.4 and React 15 ([@mreishus](https://github.com/mreishus))
- [#23] README.md Usage - destructuring removed from import ([@mreishus](https://github.com/mreishus))

## [v1.3.4] - 2017-01-23

### Added

- [#18] Add code coverage & TravisCI ([@maniax89](https://github.com/maniax89))
- [#17] Add npm-based changelog generator ([@maniax89](https://github.com/maniax89))

## [v1.3.0] - 2016-10-12

### Fixed

- [#15] Fix test setup ([@maniax89](https://github.com/maniax89))
- [#11] Move 'this' binding to `componentWillMount` ([@maniax89](https://github.com/maniax89))
- [#9] Remove unnecessary imports ([@maniax89](https://github.com/maniax89))

### Added

- [#13] Rule group tests ([@maniax89](https://github.com/maniax89))
- [#12] Add `ActionElement` tests to `<Rule />` ([@maniax89](https://github.com/maniax89))
- [#10] WIP: Add `<Rule />` Tests ([@maniax89](https://github.com/maniax89))
- [#8] WIP: Added CHANGELOG.md ([@maniax89](https://github.com/maniax89))
- [#7] Add in `ActionElement` for custom `<button />` elements ([@maniax89](https://github.com/maniax89))
- [#6] Custom rule controls ([@maniax89](https://github.com/maniax89))

## [v1.2.0] - 2016-07-11

### Fixed

- [#1] fix missing field ([@vitorhsb](https://github.com/vitorhsb))

## [v1.1.0] - 2016-06-27

### Added

- `controlClassnames` prop
- Documentation update

## [v1.0.10] - 2016-06-26

### Fixed

- Stop event propagation for buttons
- Proper `dist` path

## [v1.0.9] - 2016-06-20

### Added

- Documentation update

## [v1.0.8] - 2016-06-19

### Added

- Documentation update

## [v1.0.7] - 2016-06-19

### Added

- Live demo URL to README

## [v1.0.6] - 2016-06-19

### Added

- `react` and `react-dom` to `devDependencies`

## [v1.0.5] - 2016-06-19

### Fixed

- Documentation update

## [v1.0.4] - 2016-06-19

### Added

- Documentation and demo

## [v1.0.3] - 2016-06-19

### Added

- Include query-builder.scss in `dist`

## [v1.0.2] - 2016-06-19

### Added

- "Pending" documentation note

## [v1.0.1] - 2016-06-19

### Changed

- Build artifacts moved from `lib` to `dist`

## [v1.0.0] - 2016-06-19

### Added

- Initial publish

<!-- #region Issue and Pull Request links -->

[#1]: https://github.com/react-querybuilder/react-querybuilder/pull/1
[#6]: https://github.com/react-querybuilder/react-querybuilder/pull/6
[#7]: https://github.com/react-querybuilder/react-querybuilder/pull/7
[#8]: https://github.com/react-querybuilder/react-querybuilder/pull/8
[#9]: https://github.com/react-querybuilder/react-querybuilder/pull/9
[#10]: https://github.com/react-querybuilder/react-querybuilder/pull/10
[#11]: https://github.com/react-querybuilder/react-querybuilder/pull/11
[#12]: https://github.com/react-querybuilder/react-querybuilder/pull/12
[#13]: https://github.com/react-querybuilder/react-querybuilder/pull/13
[#15]: https://github.com/react-querybuilder/react-querybuilder/pull/15
[#17]: https://github.com/react-querybuilder/react-querybuilder/pull/17
[#18]: https://github.com/react-querybuilder/react-querybuilder/pull/18
[#23]: https://github.com/react-querybuilder/react-querybuilder/pull/23
[#24]: https://github.com/react-querybuilder/react-querybuilder/pull/24
[#27]: https://github.com/react-querybuilder/react-querybuilder/pull/27
[#28]: https://github.com/react-querybuilder/react-querybuilder/pull/28
[#37]: https://github.com/react-querybuilder/react-querybuilder/pull/37
[#42]: https://github.com/react-querybuilder/react-querybuilder/pull/42
[#44]: https://github.com/react-querybuilder/react-querybuilder/pull/44
[#46]: https://github.com/react-querybuilder/react-querybuilder/pull/46
[#47]: https://github.com/react-querybuilder/react-querybuilder/pull/47
[#53]: https://github.com/react-querybuilder/react-querybuilder/pull/53
[#55]: https://github.com/react-querybuilder/react-querybuilder/pull/55
[#60]: https://github.com/react-querybuilder/react-querybuilder/pull/60
[#82]: https://github.com/react-querybuilder/react-querybuilder/pull/82
[#84]: https://github.com/react-querybuilder/react-querybuilder/pull/84
[#87]: https://github.com/react-querybuilder/react-querybuilder/pull/87
[#93]: https://github.com/react-querybuilder/react-querybuilder/pull/93
[#94]: https://github.com/react-querybuilder/react-querybuilder/pull/94
[#95]: https://github.com/react-querybuilder/react-querybuilder/pull/95
[#96]: https://github.com/react-querybuilder/react-querybuilder/pull/96
[#102]: https://github.com/react-querybuilder/react-querybuilder/pull/102
[#103]: https://github.com/react-querybuilder/react-querybuilder/pull/103
[#104]: https://github.com/react-querybuilder/react-querybuilder/pull/104
[#107]: https://github.com/react-querybuilder/react-querybuilder/pull/107
[#111]: https://github.com/react-querybuilder/react-querybuilder/pull/111
[#112]: https://github.com/react-querybuilder/react-querybuilder/pull/112
[#113]: https://github.com/react-querybuilder/react-querybuilder/pull/113
[#115]: https://github.com/react-querybuilder/react-querybuilder/pull/115
[#117]: https://github.com/react-querybuilder/react-querybuilder/pull/117
[#122]: https://github.com/react-querybuilder/react-querybuilder/pull/122
[#135]: https://github.com/react-querybuilder/react-querybuilder/pull/135
[#139]: https://github.com/react-querybuilder/react-querybuilder/pull/139
[#141]: https://github.com/react-querybuilder/react-querybuilder/pull/141
[#142]: https://github.com/react-querybuilder/react-querybuilder/pull/142
[#144]: https://github.com/react-querybuilder/react-querybuilder/pull/144
[#145]: https://github.com/react-querybuilder/react-querybuilder/pull/145
[#155]: https://github.com/react-querybuilder/react-querybuilder/pull/155
[#157]: https://github.com/react-querybuilder/react-querybuilder/pull/157
[#158]: https://github.com/react-querybuilder/react-querybuilder/pull/158
[#160]: https://github.com/react-querybuilder/react-querybuilder/pull/160
[#164]: https://github.com/react-querybuilder/react-querybuilder/pull/164
[#167]: https://github.com/react-querybuilder/react-querybuilder/pull/167
[#171]: https://github.com/react-querybuilder/react-querybuilder/pull/171
[#175]: https://github.com/react-querybuilder/react-querybuilder/pull/175
[#178]: https://github.com/react-querybuilder/react-querybuilder/pull/178
[#179]: https://github.com/react-querybuilder/react-querybuilder/pull/179
[#188]: https://github.com/react-querybuilder/react-querybuilder/pull/188
[#190]: https://github.com/react-querybuilder/react-querybuilder/pull/190
[#210]: https://github.com/react-querybuilder/react-querybuilder/pull/210
[#214]: https://github.com/react-querybuilder/react-querybuilder/pull/214
[#218]: https://github.com/react-querybuilder/react-querybuilder/pull/218
[#223]: https://github.com/react-querybuilder/react-querybuilder/pull/223
[#224]: https://github.com/react-querybuilder/react-querybuilder/pull/224
[#225]: https://github.com/react-querybuilder/react-querybuilder/pull/225
[#228]: https://github.com/react-querybuilder/react-querybuilder/pull/228
[#229]: https://github.com/react-querybuilder/react-querybuilder/pull/229
[#230]: https://github.com/react-querybuilder/react-querybuilder/pull/230
[#231]: https://github.com/react-querybuilder/react-querybuilder/pull/231
[#235]: https://github.com/react-querybuilder/react-querybuilder/pull/235
[#247]: https://github.com/react-querybuilder/react-querybuilder/pull/247
[#248]: https://github.com/react-querybuilder/react-querybuilder/pull/248
[#250]: https://github.com/react-querybuilder/react-querybuilder/pull/250
[#252]: https://github.com/react-querybuilder/react-querybuilder/pull/252
[#255]: https://github.com/react-querybuilder/react-querybuilder/pull/255
[#258]: https://github.com/react-querybuilder/react-querybuilder/pull/258
[#261]: https://github.com/react-querybuilder/react-querybuilder/pull/261
[#276]: https://github.com/react-querybuilder/react-querybuilder/pull/276
[#301]: https://github.com/react-querybuilder/react-querybuilder/pull/301
[#303]: https://github.com/react-querybuilder/react-querybuilder/pull/303
[#304]: https://github.com/react-querybuilder/react-querybuilder/pull/304
[#306]: https://github.com/react-querybuilder/react-querybuilder/pull/306
[#308]: https://github.com/react-querybuilder/react-querybuilder/pull/308
[#319]: https://github.com/react-querybuilder/react-querybuilder/pull/319
[#320]: https://github.com/react-querybuilder/react-querybuilder/pull/320
[#323]: https://github.com/react-querybuilder/react-querybuilder/pull/323
[#324]: https://github.com/react-querybuilder/react-querybuilder/pull/324
[#328]: https://github.com/react-querybuilder/react-querybuilder/pull/328
[#333]: https://github.com/react-querybuilder/react-querybuilder/pull/333
[#337]: https://github.com/react-querybuilder/react-querybuilder/pull/337
[#343]: https://github.com/react-querybuilder/react-querybuilder/pull/343
[#353]: https://github.com/react-querybuilder/react-querybuilder/pull/353
[#364]: https://github.com/react-querybuilder/react-querybuilder/issues/364
[#374]: https://github.com/react-querybuilder/react-querybuilder/issues/374
[#385]: https://github.com/react-querybuilder/react-querybuilder/issues/385
[#387]: https://github.com/react-querybuilder/react-querybuilder/issues/387
[#389]: https://github.com/react-querybuilder/react-querybuilder/pull/389
[#392]: https://github.com/react-querybuilder/react-querybuilder/issues/392
[#394]: https://github.com/react-querybuilder/react-querybuilder/issues/394
[#399]: https://github.com/react-querybuilder/react-querybuilder/issues/399
[#401]: https://github.com/react-querybuilder/react-querybuilder/issues/401
[#403]: https://github.com/react-querybuilder/react-querybuilder/issues/403
[#407]: https://github.com/react-querybuilder/react-querybuilder/issues/407
[#408]: https://github.com/react-querybuilder/react-querybuilder/issues/408
[#411]: https://github.com/react-querybuilder/react-querybuilder/issues/411
[#417]: https://github.com/react-querybuilder/react-querybuilder/issues/417
[#418]: https://github.com/react-querybuilder/react-querybuilder/issues/418
[#421]: https://github.com/react-querybuilder/react-querybuilder/issues/421
[#422]: https://github.com/react-querybuilder/react-querybuilder/issues/422
[#426]: https://github.com/react-querybuilder/react-querybuilder/issues/426
[#431]: https://github.com/react-querybuilder/react-querybuilder/issues/431
[#432]: https://github.com/react-querybuilder/react-querybuilder/issues/432
[#434]: https://github.com/react-querybuilder/react-querybuilder/issues/434
[#443]: https://github.com/react-querybuilder/react-querybuilder/issues/443
[#452]: https://github.com/react-querybuilder/react-querybuilder/pull/452
[#455]: https://github.com/react-querybuilder/react-querybuilder/pull/455
[#458]: https://github.com/react-querybuilder/react-querybuilder/issues/458
[#463]: https://github.com/react-querybuilder/react-querybuilder/pull/463
[#470]: https://github.com/react-querybuilder/react-querybuilder/pull/470
[#472]: https://github.com/react-querybuilder/react-querybuilder/issues/472
[#478]: https://github.com/react-querybuilder/react-querybuilder/pull/478
[#479]: https://github.com/react-querybuilder/react-querybuilder/pull/479
[#483]: https://github.com/react-querybuilder/react-querybuilder/pull/483
[#486]: https://github.com/react-querybuilder/react-querybuilder/pull/486
[#488]: https://github.com/react-querybuilder/react-querybuilder/pull/488
[#491]: https://github.com/react-querybuilder/react-querybuilder/pull/491
[#499]: https://github.com/react-querybuilder/react-querybuilder/pull/499
[#503]: https://github.com/react-querybuilder/react-querybuilder/pull/503
[#512]: https://github.com/react-querybuilder/react-querybuilder/issues/512
[#517]: https://github.com/react-querybuilder/react-querybuilder/pull/517
[#519]: https://github.com/react-querybuilder/react-querybuilder/pull/519
[#523]: https://github.com/react-querybuilder/react-querybuilder/issues/523
[#526]: https://github.com/react-querybuilder/react-querybuilder/issues/526
[#529]: https://github.com/react-querybuilder/react-querybuilder/pull/529
[#537]: https://github.com/react-querybuilder/react-querybuilder/pull/537
[#555]: https://github.com/react-querybuilder/react-querybuilder/issues/555
[#572]: https://github.com/react-querybuilder/react-querybuilder/issues/572
[#574]: https://github.com/react-querybuilder/react-querybuilder/issues/574
[#577]: https://github.com/react-querybuilder/react-querybuilder/pull/577
[#585]: https://github.com/react-querybuilder/react-querybuilder/pull/585
[#586]: https://github.com/react-querybuilder/react-querybuilder/pull/586
[#589]: https://github.com/react-querybuilder/react-querybuilder/pull/589
[#595]: https://github.com/react-querybuilder/react-querybuilder/pull/595
[#606]: https://github.com/react-querybuilder/react-querybuilder/pull/606
[#619]: https://github.com/react-querybuilder/react-querybuilder/pull/619
[#623]: https://github.com/react-querybuilder/react-querybuilder/pull/623
[#625]: https://github.com/react-querybuilder/react-querybuilder/issues/625
[#632]: https://github.com/react-querybuilder/react-querybuilder/pull/632
[#637]: https://github.com/react-querybuilder/react-querybuilder/pull/637
[#638]: https://github.com/react-querybuilder/react-querybuilder/pull/638
[#653]: https://github.com/react-querybuilder/react-querybuilder/pull/653
[#654]: https://github.com/react-querybuilder/react-querybuilder/pull/654
[#663]: https://github.com/react-querybuilder/react-querybuilder/pull/663
[#671]: https://github.com/react-querybuilder/react-querybuilder/pull/671
[#677]: https://github.com/react-querybuilder/react-querybuilder/issues/677
[#682]: https://github.com/react-querybuilder/react-querybuilder/issues/682
[#688]: https://github.com/react-querybuilder/react-querybuilder/pull/688
[#692]: https://github.com/react-querybuilder/react-querybuilder/pull/692
[#696]: https://github.com/react-querybuilder/react-querybuilder/pull/696
[#697]: https://github.com/react-querybuilder/react-querybuilder/pull/697
[#699]: https://github.com/react-querybuilder/react-querybuilder/pull/699
[#700]: https://github.com/react-querybuilder/react-querybuilder/pull/700
[#703]: https://github.com/react-querybuilder/react-querybuilder/pull/703
[#706]: https://github.com/react-querybuilder/react-querybuilder/pull/706
[#713]: https://github.com/react-querybuilder/react-querybuilder/pull/713
[#714]: https://github.com/react-querybuilder/react-querybuilder/pull/714
[#716]: https://github.com/react-querybuilder/react-querybuilder/pull/716
[#719]: https://github.com/react-querybuilder/react-querybuilder/issues/719
[#723]: https://github.com/react-querybuilder/react-querybuilder/pull/723
[#727]: https://github.com/react-querybuilder/react-querybuilder/pull/727
[#730]: https://github.com/react-querybuilder/react-querybuilder/pull/730
[#733]: https://github.com/react-querybuilder/react-querybuilder/pull/733
[#734]: https://github.com/react-querybuilder/react-querybuilder/pull/734
[#748]: https://github.com/react-querybuilder/react-querybuilder/pull/748
[#755]: https://github.com/react-querybuilder/react-querybuilder/pull/755
[#769]: https://github.com/react-querybuilder/react-querybuilder/pull/769
[#779]: https://github.com/react-querybuilder/react-querybuilder/pull/779
[#783]: https://github.com/react-querybuilder/react-querybuilder/pull/783
[#785]: https://github.com/react-querybuilder/react-querybuilder/pull/785
[#786]: https://github.com/react-querybuilder/react-querybuilder/pull/786
[#791]: https://github.com/react-querybuilder/react-querybuilder/pull/791
[#796]: https://github.com/react-querybuilder/react-querybuilder/pull/796
[#805]: https://github.com/react-querybuilder/react-querybuilder/pull/805
[#812]: https://github.com/react-querybuilder/react-querybuilder/pull/812
[#814]: https://github.com/react-querybuilder/react-querybuilder/pull/814
[#820]: https://github.com/react-querybuilder/react-querybuilder/pull/820
[#834]: https://github.com/react-querybuilder/react-querybuilder/pull/834
[#836]: https://github.com/react-querybuilder/react-querybuilder/pull/836
[#840]: https://github.com/react-querybuilder/react-querybuilder/pull/840
[#844]: https://github.com/react-querybuilder/react-querybuilder/pull/844
[#845]: https://github.com/react-querybuilder/react-querybuilder/pull/845
[#846]: https://github.com/react-querybuilder/react-querybuilder/pull/846
[#855]: https://github.com/react-querybuilder/react-querybuilder/pull/855
[#858]: https://github.com/react-querybuilder/react-querybuilder/pull/858
[#860]: https://github.com/react-querybuilder/react-querybuilder/pull/860
[#868]: https://github.com/react-querybuilder/react-querybuilder/pull/868
[#873]: https://github.com/react-querybuilder/react-querybuilder/pull/873
[#876]: https://github.com/react-querybuilder/react-querybuilder/pull/876
[#877]: https://github.com/react-querybuilder/react-querybuilder/pull/877
[#883]: https://github.com/react-querybuilder/react-querybuilder/pull/883
[#885]: https://github.com/react-querybuilder/react-querybuilder/pull/885
[#890]: https://github.com/react-querybuilder/react-querybuilder/pull/890
[#891]: https://github.com/react-querybuilder/react-querybuilder/pull/891
[#893]: https://github.com/react-querybuilder/react-querybuilder/pull/893
[#900]: https://github.com/react-querybuilder/react-querybuilder/pull/900
[#903]: https://github.com/react-querybuilder/react-querybuilder/pull/903
[#911]: https://github.com/react-querybuilder/react-querybuilder/pull/911
[#914]: https://github.com/react-querybuilder/react-querybuilder/pull/914
[#916]: https://github.com/react-querybuilder/react-querybuilder/pull/916
[#926]: https://github.com/react-querybuilder/react-querybuilder/pull/926
[#931]: https://github.com/react-querybuilder/react-querybuilder/pull/931
[#932]: https://github.com/react-querybuilder/react-querybuilder/pull/932
[#935]: https://github.com/react-querybuilder/react-querybuilder/pull/935
[#937]: https://github.com/react-querybuilder/react-querybuilder/pull/937
[#942]: https://github.com/react-querybuilder/react-querybuilder/pull/942
[#946]: https://github.com/react-querybuilder/react-querybuilder/pull/946
[#947]: https://github.com/react-querybuilder/react-querybuilder/pull/947
[#948]: https://github.com/react-querybuilder/react-querybuilder/pull/948
[#950]: https://github.com/react-querybuilder/react-querybuilder/pull/950
[#951]: https://github.com/react-querybuilder/react-querybuilder/pull/951
[#954]: https://github.com/react-querybuilder/react-querybuilder/pull/954
[#957]: https://github.com/react-querybuilder/react-querybuilder/pull/957
[#960]: https://github.com/react-querybuilder/react-querybuilder/pull/960
[#961]: https://github.com/react-querybuilder/react-querybuilder/pull/961
[#967]: https://github.com/react-querybuilder/react-querybuilder/pull/967
[#969]: https://github.com/react-querybuilder/react-querybuilder/pull/969
[#974]: https://github.com/react-querybuilder/react-querybuilder/pull/974
[#975]: https://github.com/react-querybuilder/react-querybuilder/pull/975
[#976]: https://github.com/react-querybuilder/react-querybuilder/pull/976
[#979]: https://github.com/react-querybuilder/react-querybuilder/pull/979
[#985]: https://github.com/react-querybuilder/react-querybuilder/pull/985
[#988]: https://github.com/react-querybuilder/react-querybuilder/pull/988
[#1005]: https://github.com/react-querybuilder/react-querybuilder/pull/1005
[#1007]: https://github.com/react-querybuilder/react-querybuilder/pull/1007
[#1015]: https://github.com/react-querybuilder/react-querybuilder/pull/1015
[#1018]: https://github.com/react-querybuilder/react-querybuilder/pull/1018
[#1019]: https://github.com/react-querybuilder/react-querybuilder/pull/1019
[#1021]: https://github.com/react-querybuilder/react-querybuilder/pull/1021
[#1025]: https://github.com/react-querybuilder/react-querybuilder/pull/1025
[#1026]: https://github.com/react-querybuilder/react-querybuilder/pull/1026
[#1030]: https://github.com/react-querybuilder/react-querybuilder/pull/1030
[#1032]: https://github.com/react-querybuilder/react-querybuilder/pull/1032
[#1033]: https://github.com/react-querybuilder/react-querybuilder/pull/1033
[#1034]: https://github.com/react-querybuilder/react-querybuilder/pull/1034
[#1036]: https://github.com/react-querybuilder/react-querybuilder/pull/1036
[#1039]: https://github.com/react-querybuilder/react-querybuilder/pull/1039
[#1040]: https://github.com/react-querybuilder/react-querybuilder/pull/1040
[#1041]: https://github.com/react-querybuilder/react-querybuilder/pull/1041
[#1045]: https://github.com/react-querybuilder/react-querybuilder/pull/1045
[#1046]: https://github.com/react-querybuilder/react-querybuilder/pull/1046
[#1047]: https://github.com/react-querybuilder/react-querybuilder/pull/1047
[#1048]: https://github.com/react-querybuilder/react-querybuilder/pull/1048
[#1049]: https://github.com/react-querybuilder/react-querybuilder/pull/1049
[#1050]: https://github.com/react-querybuilder/react-querybuilder/pull/1050
[#1053]: https://github.com/react-querybuilder/react-querybuilder/pull/1053
[#1059]: https://github.com/react-querybuilder/react-querybuilder/pull/1059
[#1061]: https://github.com/react-querybuilder/react-querybuilder/pull/1061
[#1064]: https://github.com/react-querybuilder/react-querybuilder/pull/1064
[#1065]: https://github.com/react-querybuilder/react-querybuilder/pull/1065
[#1066]: https://github.com/react-querybuilder/react-querybuilder/pull/1066
[#1067]: https://github.com/react-querybuilder/react-querybuilder/pull/1067
[#1068]: https://github.com/react-querybuilder/react-querybuilder/pull/1068
[#1070]: https://github.com/react-querybuilder/react-querybuilder/pull/1070
[#1072]: https://github.com/react-querybuilder/react-querybuilder/pull/1072
[#1078]: https://github.com/react-querybuilder/react-querybuilder/pull/1078
[#1079]: https://github.com/react-querybuilder/react-querybuilder/pull/1079
[#1082]: https://github.com/react-querybuilder/react-querybuilder/pull/1082
[#1084]: https://github.com/react-querybuilder/react-querybuilder/pull/1084
[#1092]: https://github.com/react-querybuilder/react-querybuilder/issues/1092
[#1099]: https://github.com/react-querybuilder/react-querybuilder/pull/1099
[#1101]: https://github.com/react-querybuilder/react-querybuilder/pull/1101
[#1103]: https://github.com/react-querybuilder/react-querybuilder/pull/1103
[#1109]: https://github.com/react-querybuilder/react-querybuilder/pull/1109
[#1112]: https://github.com/react-querybuilder/react-querybuilder/pull/1112
[#1113]: https://github.com/react-querybuilder/react-querybuilder/pull/1113
[#1114]: https://github.com/react-querybuilder/react-querybuilder/pull/1114
[#1118]: https://github.com/react-querybuilder/react-querybuilder/pull/1118
[#1119]: https://github.com/react-querybuilder/react-querybuilder/pull/1119
[#1122]: https://github.com/react-querybuilder/react-querybuilder/pull/1122
[#1124]: https://github.com/react-querybuilder/react-querybuilder/pull/1124
[#1134]: https://github.com/react-querybuilder/react-querybuilder/pull/1134
[#1136]: https://github.com/react-querybuilder/react-querybuilder/issues/1136
[#1137]: https://github.com/react-querybuilder/react-querybuilder/issues/1137
[#1140]: https://github.com/react-querybuilder/react-querybuilder/pull/1140
[#1141]: https://github.com/react-querybuilder/react-querybuilder/pull/1141
[#1142]: https://github.com/react-querybuilder/react-querybuilder/pull/1142
[#1145]: https://github.com/react-querybuilder/react-querybuilder/pull/1145
[#1147]: https://github.com/react-querybuilder/react-querybuilder/pull/1147
[#1149]: https://github.com/react-querybuilder/react-querybuilder/pull/1149
[#1151]: https://github.com/react-querybuilder/react-querybuilder/pull/1151
[#1152]: https://github.com/react-querybuilder/react-querybuilder/pull/1152
[#1153]: https://github.com/react-querybuilder/react-querybuilder/pull/1153
[#1154]: https://github.com/react-querybuilder/react-querybuilder/pull/1154
[#1155]: https://github.com/react-querybuilder/react-querybuilder/pull/1155
[#1166]: https://github.com/react-querybuilder/react-querybuilder/pull/1166
[#1168]: https://github.com/react-querybuilder/react-querybuilder/pull/1168
[#1170]: https://github.com/react-querybuilder/react-querybuilder/pull/1170
[#1171]: https://github.com/react-querybuilder/react-querybuilder/pull/1171
[#1173]: https://github.com/react-querybuilder/react-querybuilder/pull/1173
[#1174]: https://github.com/react-querybuilder/react-querybuilder/pull/1174
[#1176]: https://github.com/react-querybuilder/react-querybuilder/pull/1176
[#1177]: https://github.com/react-querybuilder/react-querybuilder/pull/1177
[#1179]: https://github.com/react-querybuilder/react-querybuilder/pull/1179
[#1180]: https://github.com/react-querybuilder/react-querybuilder/pull/1180
[#1181]: https://github.com/react-querybuilder/react-querybuilder/pull/1181
[#1182]: https://github.com/react-querybuilder/react-querybuilder/pull/1182
[#1184]: https://github.com/react-querybuilder/react-querybuilder/pull/1184
[#1185]: https://github.com/react-querybuilder/react-querybuilder/pull/1185
[#1186]: https://github.com/react-querybuilder/react-querybuilder/issues/1186
[#1188]: https://github.com/react-querybuilder/react-querybuilder/issues/1188
[#1189]: https://github.com/react-querybuilder/react-querybuilder/issues/1189
[#1190]: https://github.com/react-querybuilder/react-querybuilder/issues/1190
[#1193]: https://github.com/react-querybuilder/react-querybuilder/issues/1193
[#1194]: https://github.com/react-querybuilder/react-querybuilder/issues/1194
[#1196]: https://github.com/react-querybuilder/react-querybuilder/issues/1196
[#1197]: https://github.com/react-querybuilder/react-querybuilder/pull/1197
[#1199]: https://github.com/react-querybuilder/react-querybuilder/issues/1199
[#1200]: https://github.com/react-querybuilder/react-querybuilder/issues/1200
[#1212]: https://github.com/react-querybuilder/react-querybuilder/pull/1212
[#1213]: https://github.com/react-querybuilder/react-querybuilder/pull/1213
[#1215]: https://github.com/react-querybuilder/react-querybuilder/pull/1215
[#1219]: https://github.com/react-querybuilder/react-querybuilder/issues/1219
[#1222]: https://github.com/react-querybuilder/react-querybuilder/issues/1222
[#1223]: https://github.com/react-querybuilder/react-querybuilder/issues/1223
[#1224]: https://github.com/react-querybuilder/react-querybuilder/issues/1224
[#1225]: https://github.com/react-querybuilder/react-querybuilder/issues/1225
[#1226]: https://github.com/react-querybuilder/react-querybuilder/issues/1226
[#1227]: https://github.com/react-querybuilder/react-querybuilder/issues/1227
[#1228]: https://github.com/react-querybuilder/react-querybuilder/issues/1228
[#1229]: https://github.com/react-querybuilder/react-querybuilder/issues/1229
[#1230]: https://github.com/react-querybuilder/react-querybuilder/issues/1230
[#1231]: https://github.com/react-querybuilder/react-querybuilder/issues/1231
[#1232]: https://github.com/react-querybuilder/react-querybuilder/issues/1232
[#1233]: https://github.com/react-querybuilder/react-querybuilder/issues/1233
[#1234]: https://github.com/react-querybuilder/react-querybuilder/issues/1234
[#1235]: https://github.com/react-querybuilder/react-querybuilder/issues/1235
[#1236]: https://github.com/react-querybuilder/react-querybuilder/issues/1236
[#1237]: https://github.com/react-querybuilder/react-querybuilder/issues/1237
[#1238]: https://github.com/react-querybuilder/react-querybuilder/issues/1238
[#1239]: https://github.com/react-querybuilder/react-querybuilder/issues/1239
[#1245]: https://github.com/react-querybuilder/react-querybuilder/issues/1245
[#1246]: https://github.com/react-querybuilder/react-querybuilder/issues/1246
[#1253]: https://github.com/react-querybuilder/react-querybuilder/issues/1253
[#1254]: https://github.com/react-querybuilder/react-querybuilder/issues/1254
[#1260]: https://github.com/react-querybuilder/react-querybuilder/issues/1260
[#1261]: https://github.com/react-querybuilder/react-querybuilder/issues/1261
[#1273]: https://github.com/react-querybuilder/react-querybuilder/issues/1273
[#1275]: https://github.com/react-querybuilder/react-querybuilder/issues/1275
[#1258]: https://github.com/react-querybuilder/react-querybuilder/issues/1258
[#1259]: https://github.com/react-querybuilder/react-querybuilder/issues/1259
[#1272]: https://github.com/react-querybuilder/react-querybuilder/issues/1272
[#1274]: https://github.com/react-querybuilder/react-querybuilder/issues/1274
[#1293]: https://github.com/react-querybuilder/react-querybuilder/issues/1293
[#1310]: https://github.com/react-querybuilder/react-querybuilder/issues/1310
[#1255]: https://github.com/react-querybuilder/react-querybuilder/issues/1255
[#1256]: https://github.com/react-querybuilder/react-querybuilder/issues/1256
[#1257]: https://github.com/react-querybuilder/react-querybuilder/issues/1257

<!-- #endregion -->

<!-- #region Release comparison links -->

[unreleased]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.29.4...HEAD
[v8.29.4]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.29.3...v8.29.4
[v8.29.3]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.29.2...v8.29.3
[v8.29.2]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.29.1...v8.29.2
[v8.29.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.29.0...v8.29.1
[v8.29.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.28.0...v8.29.0
[v8.28.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.27.1...v8.28.0
[v8.27.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.27.0...v8.27.1
[v8.27.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.26.0...v8.27.0
[v8.26.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.25.0...v8.26.0
[v8.25.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.24.4...v8.25.0
[v8.24.4]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.24.3...v8.24.4
[v8.24.3]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.24.2...v8.24.3
[v8.24.2]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.24.1...v8.24.2
[v8.24.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.24.0...v8.24.1
[v8.24.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.23.1...v8.24.0
[v8.23.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.23.0...v8.23.1
[v8.23.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.22.4...v8.23.0
[v8.22.5]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.22.4...v8.22.5
[v8.22.4]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.22.3...v8.22.4
[v8.22.3]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.22.2...v8.22.3
[v8.22.2]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.22.1...v8.22.2
[v8.22.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.22.0...v8.22.1
[v8.22.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.21.1...v8.22.0
[v8.21.2]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.21.1...v8.21.2
[v8.21.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.21.0...v8.21.1
[v8.21.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.20.2...v8.21.0
[v8.20.2]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.20.1...v8.20.2
[v8.20.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.20.0...v8.20.1
[v8.20.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.19.1...v8.20.0
[v8.19.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.19.0...v8.19.1
[v8.19.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.18.0...v8.19.0
[v8.18.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.17.0...v8.18.0
[v8.17.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.16.2...v8.17.0
[v8.16.2]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.16.1...v8.16.2
[v8.16.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.16.0...v8.16.1
[v8.16.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.15.0...v8.16.0
[v8.15.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.14.4...v8.15.0
[v8.14.4]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.14.3...v8.14.4
[v8.14.3]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.14.2...v8.14.3
[v8.14.2]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.14.1...v8.14.2
[v8.14.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.14.0...v8.14.1
[v8.14.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.13.0...v8.14.0
[v8.13.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.12.0...v8.13.0
[v8.12.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.11.2...v8.12.0
[v8.11.2]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.11.1...v8.11.2
[v8.11.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.11.0...v8.11.1
[v8.11.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.10.0...v8.11.0
[v8.10.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.9.2...v8.10.0
[v8.9.2]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.9.1...v8.9.2
[v8.9.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.9.0...v8.9.1
[v8.9.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.8.4...v8.9.0
[v8.8.4]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.8.3...v8.8.4
[v8.8.3]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.8.2...v8.8.3
[v8.8.2]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.8.1...v8.8.2
[v8.8.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.8.0...v8.8.1
[v8.8.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.7.1...v8.8.0
[v8.7.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.7.0...v8.7.1
[v8.7.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.6.2...v8.7.0
[v8.6.2]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.6.1...v8.6.2
[v8.6.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.6.0...v8.6.1
[v8.6.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.5.0...v8.6.0
[v8.5.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.4.1...v8.5.0
[v8.4.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.4.0...v8.4.1
[v8.4.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.3.1...v8.4.0
[v8.3.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.3.0...v8.3.1
[v8.3.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.2.0...v8.3.0
[v8.2.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.1.1...v8.2.0
[v8.1.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.1.0...v8.1.1
[v8.1.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v8.0.0...v8.1.0
[v8.0.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v7.7.1...v8.0.0
[v7.7.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v7.7.0...v7.7.1
[v7.7.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v7.6.1...v7.7.0
[v7.6.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v7.6.0...v7.6.1
[v7.6.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v7.5.2...v7.6.0
[v7.5.2]: https://github.com/react-querybuilder/react-querybuilder/compare/v7.5.1...v7.5.2
[v7.5.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v7.5.0...v7.5.1
[v7.5.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v7.4.4...v7.5.0
[v7.4.4]: https://github.com/react-querybuilder/react-querybuilder/compare/v7.4.3...v7.4.4
[v7.4.3]: https://github.com/react-querybuilder/react-querybuilder/compare/v7.4.2...v7.4.3
[v7.4.2]: https://github.com/react-querybuilder/react-querybuilder/compare/v7.4.1...v7.4.2
[v7.4.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v7.4.0...v7.4.1
[v7.4.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v7.3.0...v7.4.0
[v7.3.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v7.2.1...v7.3.0
[v7.2.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v7.2.0...v7.2.1
[v7.2.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v7.1.0...v7.2.0
[v7.1.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v7.0.2...v7.1.0
[v7.0.2]: https://github.com/react-querybuilder/react-querybuilder/compare/v7.0.1...v7.0.2
[v7.0.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v7.0.0...v7.0.1
[v7.0.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v6.5.5...v7.0.0
[v6.5.5]: https://github.com/react-querybuilder/react-querybuilder/compare/v6.5.4...v6.5.5
[v6.5.4]: https://github.com/react-querybuilder/react-querybuilder/compare/v6.5.3...v6.5.4
[v6.5.3]: https://github.com/react-querybuilder/react-querybuilder/compare/v6.5.2...v6.5.3
[v6.5.2]: https://github.com/react-querybuilder/react-querybuilder/compare/v6.5.1...v6.5.2
[v6.5.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v6.5.0...v6.5.1
[v6.5.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v6.4.1...v6.5.0
[v6.4.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v6.4.0...v6.4.1
[v6.4.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v6.3.0...v6.4.0
[v6.3.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v6.2.0...v6.3.0
[v6.2.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v6.1.4...v6.2.0
[v6.1.4]: https://github.com/react-querybuilder/react-querybuilder/compare/v6.1.3...v6.1.4
[v6.1.3]: https://github.com/react-querybuilder/react-querybuilder/compare/v6.1.2...v6.1.3
[v6.1.2]: https://github.com/react-querybuilder/react-querybuilder/compare/v6.1.0...v6.1.2
[v6.1.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v6.0.7...v6.1.0
[v6.0.7]: https://github.com/react-querybuilder/react-querybuilder/compare/v6.0.6...v6.0.7
[v6.0.6]: https://github.com/react-querybuilder/react-querybuilder/compare/v6.0.5...v6.0.6
[v6.0.5]: https://github.com/react-querybuilder/react-querybuilder/compare/v6.0.4...v6.0.5
[v6.0.4]: https://github.com/react-querybuilder/react-querybuilder/compare/v6.0.3...v6.0.4
[v6.0.3]: https://github.com/react-querybuilder/react-querybuilder/compare/v6.0.2...v6.0.3
[v6.0.2]: https://github.com/react-querybuilder/react-querybuilder/compare/v6.0.1...v6.0.2
[v6.0.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v6.0.0...v6.0.1
[v6.0.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v5.4.1...v6.0.0
[v5.4.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v5.4.0...v5.4.1
[v5.4.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v5.3.3...v5.4.0
[v5.3.3]: https://github.com/react-querybuilder/react-querybuilder/compare/v5.3.2...v5.3.3
[v5.3.2]: https://github.com/react-querybuilder/react-querybuilder/compare/v5.3.1...v5.3.2
[v5.3.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v5.3.0...v5.3.1
[v5.3.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v5.2.0...v5.3.0
[v5.2.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v5.1.3...v5.2.0
[v5.1.3]: https://github.com/react-querybuilder/react-querybuilder/compare/v5.1.2...v5.1.3
[v5.1.2]: https://github.com/react-querybuilder/react-querybuilder/compare/v5.1.1...v5.1.2
[v5.1.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v5.1.0...v5.1.1
[v5.1.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v5.0.0...v5.1.0
[v5.0.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v4.5.3...v5.0.0
[v4.5.3]: https://github.com/react-querybuilder/react-querybuilder/compare/v4.5.2...v4.5.3
[v4.5.2]: https://github.com/react-querybuilder/react-querybuilder/compare/v4.5.1...v4.5.2
[v4.5.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v4.5.0...v4.5.1
[v4.5.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v4.4.1...v4.5.0
[v4.4.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v4.4.0...v4.4.1
[v4.4.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v4.3.1...v4.4.0
[v4.3.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v4.2.5...v4.3.1
[v4.2.5]: https://github.com/react-querybuilder/react-querybuilder/compare/v4.2.4...v4.2.5
[v4.2.4]: https://github.com/react-querybuilder/react-querybuilder/compare/v4.2.3...v4.2.4
[v4.2.3]: https://github.com/react-querybuilder/react-querybuilder/compare/v4.2.2...v4.2.3
[v4.2.2]: https://github.com/react-querybuilder/react-querybuilder/compare/v4.2.1...v4.2.2
[v4.2.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v4.2.0...v4.2.1
[v4.2.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v4.1.3...v4.2.0
[v4.1.3]: https://github.com/react-querybuilder/react-querybuilder/compare/v4.1.2...v4.1.3
[v4.1.2]: https://github.com/react-querybuilder/react-querybuilder/compare/v4.1.1...v4.1.2
[v4.1.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v4.1.0...v4.1.1
[v4.1.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v4.0.0...v4.1.0
[v4.0.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v4.0.0-beta.8...v4.0.0
[v4.0.0-beta.8]: https://github.com/react-querybuilder/react-querybuilder/compare/v4.0.0-beta.7...v4.0.0-beta.8
[v4.0.0-beta.7]: https://github.com/react-querybuilder/react-querybuilder/compare/v4.0.0-beta.6...v4.0.0-beta.7
[v4.0.0-beta.6]: https://github.com/react-querybuilder/react-querybuilder/compare/v4.0.0-beta.5...v4.0.0-beta.6
[v4.0.0-beta.5]: https://github.com/react-querybuilder/react-querybuilder/compare/v4.0.0-beta.4...v4.0.0-beta.5
[v4.0.0-beta.4]: https://github.com/react-querybuilder/react-querybuilder/compare/v4.0.0-beta.3...v4.0.0-beta.4
[v4.0.0-beta.3]: https://github.com/react-querybuilder/react-querybuilder/compare/v4.0.0-beta.2...v4.0.0-beta.3
[v4.0.0-beta.2]: https://github.com/react-querybuilder/react-querybuilder/compare/v4.0.0-beta.1...v4.0.0-beta.2
[v4.0.0-beta.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.12.1...v4.0.0-beta.1
[v3.12.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.12.0...v3.12.1
[v3.12.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.11.1...v3.12.0
[v3.11.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.11.0...v3.11.1
[v3.11.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.10.1...v3.11.0
[v3.10.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.10.0...v3.10.1
[v3.10.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.9.9...v3.10.0
[v3.9.9]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.9.8...v3.9.9
[v3.9.8]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.9.7...v3.9.8
[v3.9.7]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.9.6...v3.9.7
[v3.9.6]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.9.5...v3.9.6
[v3.9.5]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.9.4...v3.9.5
[v3.9.4]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.9.3...v3.9.4
[v3.9.3]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.9.2...v3.9.3
[v3.9.2]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.9.1...v3.9.2
[v3.9.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.9.0...v3.9.1
[v3.9.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.8.4...v3.9.0
[v3.8.4]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.8.3...v3.8.4
[v3.8.3]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.8.2...v3.8.3
[v3.8.2]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.8.1...v3.8.2
[v3.8.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.8.0...v3.8.1
[v3.8.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.7.1...v3.8.0
[v3.7.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.7.0...v3.7.1
[v3.7.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.6.0...v3.7.0
[v3.6.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.5.1...v3.6.0
[v3.5.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.5.0...v3.5.1
[v3.5.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.4.0...v3.5.0
[v3.4.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.3.0...v3.4.0
[v3.3.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.2.0...v3.3.0
[v3.2.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.1.2...v3.2.0
[v3.1.2]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.1.1...v3.1.2
[v3.1.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.1.0...v3.1.1
[v3.1.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.0.2...v3.1.0
[v3.0.2]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.0.1...v3.0.2
[v3.0.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v3.0.0...v3.0.1
[v3.0.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v2.5.1...v3.0.0
[v2.5.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v2.5.0...v2.5.1
[v2.5.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v2.4.0...v2.5.0
[v2.4.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v2.3.0...v2.4.0
[v2.3.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v2.2.1...v2.3.0
[v2.2.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v2.2.0...v2.2.1
[v2.2.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v2.1.0...v2.2.0
[v2.1.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v2.0.1...v2.1.0
[v2.0.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v2.0.0...v2.0.1
[v2.0.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v1.4.3...v2.0.0
[v1.4.3]: https://github.com/react-querybuilder/react-querybuilder/compare/v1.4.2...v1.4.3
[v1.4.2]: https://github.com/react-querybuilder/react-querybuilder/compare/v1.4.1...v1.4.2
[v1.4.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v1.4.0...v1.4.1
[v1.4.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v1.3.8...v1.4.0
[v1.3.8]: https://github.com/react-querybuilder/react-querybuilder/compare/v1.3.6...v1.3.8
[v1.3.6]: https://github.com/react-querybuilder/react-querybuilder/compare/v1.3.5...v1.3.6
[v1.3.5]: https://github.com/react-querybuilder/react-querybuilder/compare/v1.3.4...v1.3.5
[v1.3.4]: https://github.com/react-querybuilder/react-querybuilder/compare/v1.3.0...v1.3.4
[v1.3.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v1.2.0...v1.3.0
[v1.2.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v1.1.0...v1.2.0
[v1.1.0]: https://github.com/react-querybuilder/react-querybuilder/compare/v1.0.10...v1.1.0
[v1.0.10]: https://github.com/react-querybuilder/react-querybuilder/compare/v1.0.9...v1.0.10
[v1.0.9]: https://github.com/react-querybuilder/react-querybuilder/compare/v1.0.8...v1.0.9
[v1.0.8]: https://github.com/react-querybuilder/react-querybuilder/compare/v1.0.7...v1.0.8
[v1.0.7]: https://github.com/react-querybuilder/react-querybuilder/compare/v1.0.6...v1.0.7
[v1.0.6]: https://github.com/react-querybuilder/react-querybuilder/compare/v1.0.5...v1.0.6
[v1.0.5]: https://github.com/react-querybuilder/react-querybuilder/compare/v1.0.4...v1.0.5
[v1.0.4]: https://github.com/react-querybuilder/react-querybuilder/compare/v1.0.3...v1.0.4
[v1.0.3]: https://github.com/react-querybuilder/react-querybuilder/compare/v1.0.2...v1.0.3
[v1.0.2]: https://github.com/react-querybuilder/react-querybuilder/compare/v1.0.1...v1.0.2
[v1.0.1]: https://github.com/react-querybuilder/react-querybuilder/compare/v1.0.0...v1.0.1
[v1.0.0]: https://github.com/react-querybuilder/react-querybuilder/releases/tag/v1.0.0

<!-- #endregion -->
