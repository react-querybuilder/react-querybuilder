---
title: TypeScript reference
---

Here are the key [TypeScript](https://www.typescriptlang.org/) types and interfaces used throughout React Query Builder. Even if you're using JavaScript, this reference helps you understand the expected shape of props and function parameters.

:::note

Some definitions below have been simplified from their actual implementations for legibility and ease of comprehension.

The **[API documentation](/api)** is generated from source code and provides complete type definitions with repository links for detailed reference.

:::

## Fields

```ts
interface Field {
  id?: string; // The field identifier (if not provided, `name` will be used)
  name: string; // The field name (REQUIRED)
  label: string; // The field label (REQUIRED)
  operators?: OptionList<Operator>[]; // Array of operators (if not provided, `getOperators()` will be used)
  valueEditorType?: ValueEditorType; // Value editor type for this field (if not provided, `getValueEditorType()` will be used)
  inputType?: string | null; // @type attribute for the <input /> rendered by ValueEditor, e.g. 'text', 'number', or 'date' (if not provided, `getInputType()` will be used)
  values?: OptionList; // Array of value options, applicable when valueEditorType is 'select', 'radio', or 'multiselect' (if not provided, `getValues()` will be used)
  defaultOperator?: string; // Default operator for this field (if not provided, `getDefaultOperator()` will be used)
  defaultValue?: any; // Default value for this field (if not provided, `getDefaultValue()` will be used)
  placeholder?: string; // Placeholder text for the value editor when this field is selected
  validator?: RuleValidator; // Validation function for rules that specify this field
  valueSources?: ValueSources | ((operator: string) => ValueSources); // List of allowed value sources (must contain "value", "field", or both)
  comparator?: string | ((f: Field, operator: string, meta?: { fieldData: Field }) => boolean); // Determines which (other) fields to include in the list when the rule's valueSource is "field"
  datatype?: unknown; // Data type of the field (string category or raw DB type like "VARCHAR(50)"; non-strings ignored by datatype utilities; see below)
  className?: Classname; // Assigned to rules where this field is selected
  separator?: ReactNode; // Rendered between multiple value editors, e.g. when the operator is "between" or "notBetween"
}
```

Notes:

- `Field` extends the `Option` interface, described [below](#option-lists).
- More information on `valueEditorType` is available [below](#value-editor) and in the [`ValueEditor` component documentation](./components/valueeditor).

### Data types

`datatype` is typed `unknown` for backward compatibility, but only string values are recognized (others are ignored). Utilities like [`inferOperators`](./tips/managing-operators#inferring-operators-from-datatype), [`inferFieldDefaults`](./utils/misc#inferfielddefaults), [`datatypeCategoryComparator`](./components/valueeditor#filtering-the-field-list), and [`datatypeOperatorValidator`](./utils/validation#datatype-validation) normalize it to a `FieldDatatypeCategory` via [`getDatatypeCategory`](./utils/misc#getdatatypecategory):

```ts
type FieldDatatypeCategory =
  | 'string'
  | 'number'
  | 'bigint'
  | 'boolean'
  | 'date'
  | 'datetime'
  | 'time'
  | 'enum' // fixed value list
  | 'array'
  | 'object'
  | 'unknown'; // no operator narrowing
```

Normalization rules (case-insensitive):

- Parenthesized parts are stripped (`VARCHAR(50)` → `varchar`, `decimal(10,2)` → `decimal`).
- `|` separates multiple types (`"string|number"` → `["string", "number"]`). Commas are _not_ separators.
- Drizzle-style class name prefixes (`Pg`, `MySql`, `SQLite`, `SingleStore`, `Gel`) are removed (`PgVarchar` → `varchar`).
- Category names map to themselves.

| Category   | Example raw types                                                                                                  |
| ---------- | ------------------------------------------------------------------------------------------------------------------ |
| `string`   | `text`, `varchar`, `nvarchar2`, `char`, `clob`, `uuid`, `uniqueidentifier`, `citext`                               |
| `number`   | `int`, `integer`, `smallint`, `decimal`, `numeric`, `float`, `double precision`, `real`, `money`, `serial`         |
| `bigint`   | `bigint`, `int8`, `int64`, `bigserial`                                                                             |
| `boolean`  | `bool`, `boolean`                                                                                                  |
| `date`     | `date`                                                                                                             |
| `datetime` | `datetime`, `datetime2`, `datetimeoffset`, `smalldatetime`, `timestamp`, `timestamp with time zone`, `timestamptz` |
| `time`     | `time`, `timetz`, `time with time zone`                                                                            |
| `enum`     | `enum(a,b)`                                                                                                        |
| `array`    | `array`, `text[]`, `set` (MySQL)                                                                                   |
| `object`   | `json`, `jsonb`, `object`, `map`, `struct`, `record`                                                               |

Unrecognized types (and fields without `datatype`) fall back to hints: `matchModes`/`subproperties` → `array`; `valueEditorType` `checkbox`/`switch` → `boolean`, `select`/`radio`/`multiselect` → `enum`; non-empty `values` → `enum`; `inputType` (`number`/`range` → `number`, `date`/`month`/`week` → `date`, `datetime-local` → `datetime`, `time` → `time`, `text`/`email`/`url`/`tel`/`search` → `string`). No hints → no category (`inferOperators` filters nothing; `datatypeCategoryComparator` excludes the field, whether candidate or the field declaring the `comparator`). Custom mappings can be provided with the `datatypeMap` option (e.g. `{ geography: "object" }`), checked (case-insensitively) against the whole value and each raw `|` member before the built-in rules.

## Rules and groups

_For more information about the `Path` type, see [Path concepts](./tips/path)._

```ts
type Path = number[];

type RuleType = {
  path?: Path;
  id?: string;
  disabled?: boolean;
  field: string;
  operator: string;
  value: any;
  valueSource?: ValueSource;
};

type RuleGroupType = {
  path?: Path;
  id?: string;
  disabled?: boolean;
  combinator: string;
  rules: (RuleType | RuleGroupType)[];
  not?: boolean;
};

type RuleGroupTypeIC = {
  path?: Path;
  id?: string;
  disabled?: boolean;
  rules: (RuleType | RuleGroupTypeIC | string)[]; // see note below
  not?: boolean;
};

type RuleGroupTypeAny = RuleGroupType | RuleGroupTypeIC;

type RuleOrGroupArray = RuleGroupType['rules'] | RuleGroupTypeIC['rules'];
```

:::info

`RuleGroupTypeIC` (see [independent combinators](./components/querybuilder#independent-combinators)) is _greatly_ simplified here for brevity. In reality, TypeScript enforces the following conditions:

- All even indexes in the `rules` array must be of type `RuleType` or `RuleGroupTypeIC`
- All odd indexes in the `rules` array must be of type `string`
- The array length must be zero or an odd number; therefore, the first and last elements of the `rules` array must be of type `RuleType` or `RuleGroupTypeIC`

For example, the following would be invalid because the first element in the `rules` array (the `0`th index, which should be `RuleType | RuleGroupTypeIC`) is a `string`, and the second element (the `1`st index, which should be a `string`) is a `RuleType`. Also, the length is an even number (2).

```ts
const ruleGroupInvalid: RuleGroupTypeIC = {
  rules: ['and', { field: 'firstName', operator: '=', value: 'Steve' }],
};
```

We can resolve this by either removing the first element or inserting another rule before it:

```ts
const ruleGroupValid1: RuleGroupTypeIC = {
  rules: [{ field: 'firstName', operator: '=', value: 'Steve' }],
};

// OR

const ruleGroupValid2: RuleGroupTypeIC = {
  rules: [
    { field: 'lastName', operator: '=', value: 'Vai' },
    'and',
    { field: 'firstName', operator: '=', value: 'Steve' },
  ],
};
```

:::

## Export

```ts
type ExportFormat =
  | 'json'
  | 'sql'
  | 'json_without_ids'
  | 'parameterized'
  | 'parameterized_named'
  | 'mongodb'
  | 'mongodb_query'
  | 'cel'
  | 'jsonlogic'
  | 'spel'
  | 'elasticsearch'
  | 'jsonata'
  | 'natural_language'
  | 'ldap'
  | 'drizzle'
  | 'tanstack_db'
  | 'prisma'
  | 'prisma_orm'
  | 'sequelize'
  | 'cypher'
  | 'gql'
  | 'sparql'
  | 'gremlin'
  | 'diagnostics';

interface FormatQueryOptions {
  format?: ExportFormat;
  valueProcessor?: ValueProcessor;
  ruleProcessor?: RuleProcessor;
  quoteFieldNamesWith?: string | [string, string];
  fieldIdentifierSeparator?: string;
  quoteValuesWith?: string;
  validator?: QueryValidator;
  fields?: OptionList<Field>;
  getOperators?: (
    field: string,
    misc: { fieldData: FullField }
  ) => FlexibleOptionList<FullOperator> | null;
  fallbackExpression?: string;
  paramPrefix?: string;
  paramsKeepPrefix?: boolean;
  numberedParams?: boolean;
  parseNumbers?: ParseNumberMethod;
  placeholderFieldName?: string;
  placeholderOperatorName?: string;
  concatOperator?: string;
  preset?: SQLPreset;
  context?: Record<string, any>;
}

type RuleProcessor = (rule: RuleType, options?: ValueProcessorOptions) => any;

type ValueProcessor = (field: string, operator: string, value: any) => string;

interface ValueProcessorOptions extends FormatQueryOptions {
  escapeQuotes?: boolean;
  fieldData?: Field;
  fieldParamNames?: Record<string, string[]>;
  getNextNamedParam?: (field: string) => string;
  wrapValueWith?: [string, string];
}

interface ParameterizedSQL {
  sql: string;
  params: any[];
}

interface ParameterizedNamedSQL {
  sql: string;
  params: { [p: string]: any };
}

type ParseNumberMethod = boolean | 'enhanced' | 'native' | 'strict';
```

## Import

```ts
interface ParserCommonOptions {
  fields?: OptionList<Field>[] | Record<string, Field>;
  getValueSources?: (field: string, operator: string) => ValueSources;
  listsAsArrays?: boolean;
  independentCombinators?: boolean;
}

interface ParseSQLOptions extends ParserCommonOptions {
  paramPrefix?: string;
  params?: any[] | Record<string, any>;
}

interface ParseCELOptions extends ParserCommonOptions {
  customExpressionHandler?: (expr: CELExpression) => RuleType | RuleGroupType | null;
}

type ParseSpELOptions = ParserCommonOptions;

type ParseJsonLogicOptions = ParserCommonOptions;

interface ParseMongoDbOptions extends ParserCommonOptions {
  preventOperatorNegation?: boolean;
  additionalOperators?: Record<
    string,
    (operator: string, value: any, otherOptions: ParserCommonOptions) => RuleType | RuleGroupType
  >;
}
```

## Validation

```ts
interface ValidationResult {
  valid: boolean;
  reasons?: any[];
}

interface ValidationMap {
  [id: string]: boolean | ValidationResult;
}

type QueryValidator = (query: RuleGroupTypeAny) => boolean | ValidationMap;

type RuleValidator = (rule: RuleType) => boolean | ValidationResult;
```

## Option lists

_As of version 7, options and lists can use `name` **or** `value` as the item identifier. Both `name` and `value` are passed down to subcomponents, so `name` is available even if `value` is used in props and vice versa. `name` is used in the documentation for brevity and backwards compatibility. [Click here for more information](./tips/option-lists)._

```ts
interface Option {
  name: string;
  label: string;
  [x: string]: any;
}

interface OptionGroup {
  label: string;
  options: Option[];
}

type OptionList = Option[] | OptionGroup[];

interface Combinator extends Option {
  className?: Classname; // Assigned to groups where this combinator is selected
}

interface Operator extends Option {
  arity?: number | 'unary' | 'binary' | 'ternary';
  className?: Classname; // Assigned to rules where this operator is selected
}
```

## Value editor

See [`ValueEditor` component documentation here](./components/valueeditor).

```ts
type ValueEditorType =
  | 'text'
  | 'select'
  | 'checkbox'
  | 'radio'
  | 'textarea'
  | 'multiselect'
  | 'date'
  | 'datetime-local'
  | 'time'
  | null;

type ValueSource = 'value' | 'field';

type ValueSources = ['value'] | ['value', 'field'] | ['field', 'value'] | ['field'];
```

## Miscellaneous

```ts
interface Schema {
  qbId: string;
  fields: OptionList<Field>;
  fieldMap: Record<string, Field>;
  classNames: Classnames;
  combinators: OptionList<Combinator>;
  controls: Controls;
  createRule(): RuleType;
  createRuleGroup(): RuleGroupTypeAny;
  dispatchQuery(query: RuleGroupTypeAny): void;
  getQuery(): RuleGroupTypeAny | undefined;
  getOperators(field: string): OptionList<Operator>;
  getValueEditorType(field: string, operator: string): ValueEditorType;
  getValueEditorSeparator(field: string, operator: string): ReactNode;
  getValueSources(field: string, operator: string): ValueSources;
  getInputType(field: string, operator: string): string | null;
  getValues(field: string, operator: string): OptionList;
  getRuleClassname(rule: RuleType): Classname;
  getRuleGroupClassname(ruleGroup: RuleGroupTypeAny): Classname;
  showCombinatorsBetweenRules: boolean;
  showNotToggle: boolean;
  showShiftActions: boolean;
  showCloneButtons: boolean;
  showLockButtons: boolean;
  autoSelectField: boolean;
  autoSelectOperator: boolean;
  addRuleToNewGroups: boolean;
  enableDragAndDrop: boolean;
  validationMap: ValidationMap;
  independentCombinators: boolean;
  listsAsArrays: boolean;
  parseNumbers: ParseNumbersMethod;
  disabledPaths: Path[];
}

interface QueryActions {
  onGroupAdd(group: RuleGroupTypeAny, parentPath: Path, context?: any): void;
  onGroupRemove(path: Path): void;
  onPropChange(
    prop: Exclude<keyof RuleType | keyof RuleGroupType, 'id' | 'path'>,
    value: any,
    path: Path
  ): void;
  onRuleAdd(rule: RuleType, parentPath: Path, context?: any): void;
  onRuleRemove(path: Path): void;
  moveRule(oldPath: Path, newPath: Path, clone?: boolean): void;
}
```
