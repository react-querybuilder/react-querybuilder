---
title: Compatibility packages
---

React Query Builder's default components use basic HTML5 form controls that are highly customizable through styling, especially via the [`controlClassnames` prop](./components/querybuilder#controlclassnames). However, some UI libraries require specific components or HTML structures to properly style their form controls.

## Packages

Official component packages for several popular style libraries are available under the [`@react-querybuilder` org on npm](https://www.npmjs.com/org/react-querybuilder).

See each component package in action by selecting the "Style library" option on the [demo page](/demo). The "Demo" links below load the demo with that library preselected, while [CodeSandbox](https://codesandbox.io)/[StackBlitz](https://stackblitz.com) links open editable examples on their respective platforms.

| Official site                                       | Compatibility package                                                                        | Demo                                         | CodeSandbox                         | StackBlitz                              |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------- | ----------------------------------- | --------------------------------------- |
| [Ant Design](https://ant.design/)                   | [@react-querybuilder/antd](https://www.npmjs.com/package/@react-querybuilder/antd)           | [Demo](/demo/antd)                           | [CodeSandbox](/sandbox?t=antd)      | [StackBlitz](/sandbox?p=sb&t=antd)      |
| [Bootstrap](https://getbootstrap.com/)              | [@react-querybuilder/bootstrap](https://www.npmjs.com/package/@react-querybuilder/bootstrap) | [Demo](/demo/bootstrap)                      | [CodeSandbox](/sandbox?t=bootstrap) | [StackBlitz](/sandbox?p=sb&t=bootstrap) |
| [Bulma](https://bulma.io/)                          | [@react-querybuilder/bulma](https://www.npmjs.com/package/@react-querybuilder/bulma)         | [Demo](/demo/bulma)                          | [CodeSandbox](/sandbox?t=bulma)     | [StackBlitz](/sandbox?p=sb&t=bulma)     |
| [Chakra UI](https://chakra-ui.com/)                 | [@react-querybuilder/chakra](https://www.npmjs.com/package/@react-querybuilder/chakra)       | [Demo](/demo/chakra)                         | [CodeSandbox](/sandbox?t=chakra)    | [StackBlitz](/sandbox?p=sb&t=chakra)    |
| [Fluent UI](https://github.com/microsoft/fluentui/) | [@react-querybuilder/fluent](https://www.npmjs.com/package/@react-querybuilder/fluent)       | [Demo](/demo/fluent)                         | [CodeSandbox](/sandbox?t=fluent)    | [StackBlitz](/sandbox?p=sb&t=fluent)    |
| [Mantine](https://mantine.dev/)                     | [@react-querybuilder/mantine](https://www.npmjs.com/package/@react-querybuilder/mantine)     | [Demo](/demo/mantine)                        | [CodeSandbox](/sandbox?t=mantine)   | [StackBlitz](/sandbox?p=sb&t=mantine)   |
| [MUI](https://mui.com/)                             | [@react-querybuilder/material](https://www.npmjs.com/package/@react-querybuilder/material)   | [Demo](/demo/material)                       | [CodeSandbox](/sandbox?t=material)  | [StackBlitz](/sandbox?p=sb&t=material)  |
| [PrimeReact](https://primereact.org/)[^prime]       | [@react-querybuilder/prime](https://www.npmjs.com/package/@react-querybuilder/prime)         | [Demo](/demo/prime)                          | [CodeSandbox](/sandbox?t=prime)     | [StackBlitz](/sandbox?p=sb&t=prime)     |
| [React Native](https://reactnative.dev/)            | [@react-querybuilder/native](https://www.npmjs.com/package/@react-querybuilder/native)       | [Expo Snack](/sandbox?p=snack&t=native-expo) | [CodeSandbox](/sandbox?t=native)    | [StackBlitz](/sandbox?p=sb&t=native)    |
| [Tremor](https://www.tremor.so/)                    | [@react-querybuilder/tremor](https://www.npmjs.com/package/@react-querybuilder/tremor)       | [Demo](/demo/tremor)                         | [CodeSandbox](/sandbox?t=tremor)    | [StackBlitz](/sandbox?p=sb&t=tremor)    |

## Other frameworks

React is not a requirement for the query builder. Official ports to other frameworks, each maintained in its own repo, wrap the same framework-agnostic derivations from [`@react-querybuilder/core`](./utils/framework-adapters) that the React components use. Query shapes, [import](./utils/import)/[export](./utils/export) utilities, and most configuration options (`fields`, `operators`, etc.) behave identically; the component API itself is idiomatic to each framework.

| Framework                     | Repo                                                                             | npm                                                                                |
| ----------------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| [Solid](https://solidjs.com/) | [solid-querybuilder](https://github.com/react-querybuilder/solid-querybuilder)   | [`solid-querybuilder`](https://www.npmjs.com/package/solid-querybuilder)           |
| [Svelte](https://svelte.dev/) | [svelte-querybuilder](https://github.com/react-querybuilder/svelte-querybuilder) | [`svelte-querybuilder`](https://www.npmjs.com/package/svelte-querybuilder)         |
| [Vue](https://vuejs.org/)     | [vue-querybuilder](https://github.com/react-querybuilder/vue-querybuilder)       | [`@react-querybuilder/vue`](https://www.npmjs.com/package/@react-querybuilder/vue) |

The rendered DOM is class-compatible with React Query Builder, so existing [class name](./styling/classnames)-based styles and themes carry over unchanged.

## Usage

The recommended approach is to wrap `<QueryBuilder />` in the appropriate `QueryBuilder*` context provider from the compatibility package.

This example uses the Ant Design library:

```tsx
import { QueryBuilderAntD } from '@react-querybuilder/antd';
import 'antd/dist/antd.compact.css'; // <- include this only if using `antd@<5`
import { QueryBuilder } from 'react-querybuilder';
import 'react-querybuilder/dist/query-builder.css';
import { defaultQuery, fields } from './constants';

export function App() {
  return (
    <QueryBuilderAntD>
      <QueryBuilder fields={fields} defaultQuery={defaultQuery} />
    </QueryBuilderAntD>
  );
}
```

Each compatibility package exports its own context provider, except `@react-querybuilder/native`, which provides `<QueryBuilderNative />` as a direct replacement for `<QueryBuilder />` with identical props.

| Compatibility package           | Context provider        |
| ------------------------------- | ----------------------- |
| `@react-querybuilder/antd`      | `QueryBuilderAntD`      |
| `@react-querybuilder/bootstrap` | `QueryBuilderBootstrap` |
| `@react-querybuilder/bulma`     | `QueryBuilderBulma`     |
| `@react-querybuilder/chakra`    | `QueryBuilderChakra`    |
| `@react-querybuilder/fluent`    | `QueryBuilderFluent`    |
| `@react-querybuilder/mantine`   | `QueryBuilderMantine`   |
| `@react-querybuilder/material`  | `QueryBuilderMaterial`  |
| `@react-querybuilder/prime`     | `QueryBuilderPrime`     |
| `@react-querybuilder/tremor`    | `QueryBuilderTremor`    |

:::tip

Context providers can be nested to combine features. For example, nest a UI library provider under `QueryBuilderDnD` to add both drag-and-drop functionality and styled components.

This example uses the Bulma library _and_ enables drag-and-drop:

```tsx
import { QueryBuilderBulma } from '@react-querybuilder/bulma';
import { QueryBuilderDnD } from '@react-querybuilder/dnd';
import 'bulma/bulma.sass';
import { QueryBuilder } from 'react-querybuilder';
import 'react-querybuilder/dist/query-builder.css';
import { defaultQuery, fields } from './constants';

export function App() {
  return (
    <QueryBuilderDnD>
      <QueryBuilderBulma>
        <QueryBuilder fields={fields} defaultQuery={defaultQuery} />
      </QueryBuilderBulma>
    </QueryBuilderDnD>
  );
}
```

:::

## Other exports

Each compatibility package exports a `*ControlElements` object for the [`controlElements` prop](./components/querybuilder#controlelements). Some packages also include `*ControlClassnames` and `*Translations` objects for their respective props. Use these exports when you need granular control over component replacement. See [Customization](#customization) below for advanced usage.

This example uses the Bootstrap library:

```tsx
import {
  bootstrapControlClassnames,
  bootstrapControlElements,
} from '@react-querybuilder/bootstrap';
import 'bootstrap/dist/css/bootstrap.css';
import { QueryBuilder } from 'react-querybuilder';
import { defaultQuery, fields } from './constants';

export function App() {
  return (
    <QueryBuilder
      fields={fields}
      defaultQuery={defaultQuery}
      controlElements={bootstrapControlElements}
      controlClassnames={bootstrapControlClassnames}
    />
  );
}
```

| Compatibility package           | `controlElements` object   |
| ------------------------------- | -------------------------- |
| `@react-querybuilder/antd`      | `antdControlElements`      |
| `@react-querybuilder/bootstrap` | `bootstrapControlElements` |
| `@react-querybuilder/bulma`     | `bulmaControlElements`     |
| `@react-querybuilder/chakra`    | `chakraControlElements`    |
| `@react-querybuilder/fluent`    | `fluentControlElements`    |
| `@react-querybuilder/mantine`   | `mantineControlElements`   |
| `@react-querybuilder/material`  | `materialControlElements`  |
| `@react-querybuilder/native`    | `nativeControlElements`    |
| `@react-querybuilder/tremor`    | `tremorControlElements`    |

## Customization

All compatibility components except the `*ValueEditor`s accept props defined by the style library for the actual rendered component in addition to the standard props defined by `react-querybuilder`. This allows you to idiomatically customize the style library's component while leaving query builder integration to the compatibility layer.

For example, the `AntDActionElement` component from `@react-querybuilder/antd` renders an `antd` `Button` component, so it accepts properties from both the `ActionProps` interface (`react-querybuilder`) and the `ButtonProps` interface (`antd`).

In the example below, the `size` prop is accepted because it's an `antd` `Button` prop (from the `ButtonProps` interface), even though it's not in the `ActionProps` interface.

```tsx
import { AntDActionElement, antdControlElements } from '@react-querybuilder/antd';
import { QueryBuilder, type ActionProps } from 'react-querybuilder';

const MyAntDActionElement = (props: ActionProps) => <AntDActionElement {...props} size="large" />;

export function App() {
  return (
    <QueryBuilder
      controlElements={{
        ...antdControlElements,
        addRuleAction: MyAntDActionElement,
        addGroupAction: MyAntDActionElement,
        cloneRuleAction: MyAntDActionElement,
        cloneGroupAction: MyAntDActionElement,
        lockRuleAction: MyAntDActionElement,
        lockGroupAction: MyAntDActionElement,
        removeRuleAction: MyAntDActionElement,
        removeGroupAction: MyAntDActionElement,
      }}
    />
  );
}
```

This list shows which library components' props are accepted by the compatibility components, in addition to those defined by `react-querybuilder`.

| Component                          | Base props (from RQB)    | Rendered library component                                      |
| ---------------------------------- | ------------------------ | --------------------------------------------------------------- |
| **`@react-querybuilder/antd`**     |                          |                                                                 |
| `AntDActionElement`                | `ActionProps`            | `import { Button } from 'antd'`                                 |
| `AntDDragHandle`                   | `DragHandleProps`        | `import { HolderOutlined } from '@ant-design/icons'`            |
| `AntDNotToggle`                    | `NotToggleProps`         | `import { Switch } from 'antd'`                                 |
| `AntDValueSelector`                | `VersatileSelectorProps` | `import { Select } from 'antd'`                                 |
| **`@react-querybuilder/chakra`**   |                          |                                                                 |
| `ChakraActionElement`              | `ActionProps`            | `import { Button } from '@chakra-ui/react'`                     |
| `ChakraDragHandle` (removed in v8) | `DragHandleProps`        | `import { IconButton } from '@chakra-ui/react'`                 |
| `ChakraNotToggle`                  | `NotToggleProps`         | `import { Switch } from '@chakra-ui/react'`                     |
| `ChakraValueSelector`              | `VersatileSelectorProps` | `import { Select } from '@chakra-ui/react'`                     |
| **`@react-querybuilder/fluent`**   |                          |                                                                 |
| `FluentActionElement`              | `ActionProps`            | `import { Button } from '@fluentui/react-components'`           |
| `FluentDragHandle`                 | `DragHandleProps`        | `import { Text } from '@fluentui/react-components'`             |
| `FluentNotToggle`                  | `NotToggleProps`         | `import { Switch } from '@fluentui/react-components'`           |
| `FluentValueSelector`              | `VersatileSelectorProps` | `import { Dropdown, Select } from '@fluentui/react-components'` |
| **`@react-querybuilder/mantine`**  |                          |                                                                 |
| `MantineActionElement`             | `ActionProps`            | `import { Button } from '@mantine/core'`                        |
| `MantineNotToggle`                 | `NotToggleProps`         | `import { Switch } from '@mantine/core'`                        |
| `MantineValueSelector`             | `VersatileSelectorProps` | `import { Select } from '@mantine/core'`                        |
| **`@react-querybuilder/material`** |                          |                                                                 |
| `MaterialActionElement`            | `ActionProps`            | `import { Button } from '@mui/material'`                        |
| `MaterialDragHandle`               | `DragHandleProps`        | `import { DragIndicator } from '@mui/icons-material'`           |
| `MaterialNotToggle`                | `NotToggleProps`         | `import { Switch } from '@mui/material'`                        |
| `MaterialValueSelector`            | `VersatileSelectorProps` | `import { Select } from '@mui/material'`                        |
| **`@react-querybuilder/tremor`**   |                          |                                                                 |
| `TremorActionElement`              | `ActionProps`            | `import { Button } from '@tremor/react'`                        |
| `TremorNotToggle`                  | `NotToggleProps`         | `import { Switch } from '@tremor/react'`                        |
| `TremorValueSelector`              | `VersatileSelectorProps` | `import { MultiSelect, Select } from '@tremor/react'`           |

## React Native

`@react-querybuilder/native` works best with React Native 0.89 or later:

- `structuredClone` is only available as a global from 0.89. Cloning or inserting rules and groups throws an error without it.
- [Undo/redo](./tips/undo-redo) uses `Array.prototype.toSorted`, which 0.89 polyfills if the JavaScript engine doesn't provide it.

With earlier versions, load polyfills for both before rendering the query builder. Projects that only use `react-native-web` depend on their target browsers instead, and may still need polyfills. For example, Safari 15.4 has `structuredClone` but not `toSorted`, which is also used by `useAsyncOptionList`. See [Supported environments](./intro#supported-environments).

## Preload MUI components

:::tip

As of v6.2.0, MUI components are loaded synchronously in traditional environments. However, preloading MUI components _may_ still be necessary when using React Server Components, even if the component file rendering the query builder includes the `"use client"` directive.

:::

Prior to v6.2.0, the `@react-querybuilder/material` compatibility package loaded components from `@mui/material` asynchronously to properly inherit the theme context ([issue](https://github.com/react-querybuilder/react-querybuilder/issues/321)/[PR](https://github.com/react-querybuilder/react-querybuilder/pull/324)). This meant the query builder was initially rendered with default components, then—very quickly, if all went well—the MUI components would replace them.

To avoid rendering default components and render MUI components immediately instead, import the MUI components in your application code and assign them as properties of the `muiComponents` prop on the `QueryBuilderMaterial` context provider. (Individual MUI compatibility components—`MaterialValueEditor`, `MaterialActionElement`, etc.—also accept an optional `muiComponents` prop.)

```tsx
import { createTheme, ThemeProvider } from '@mui/material/styles';
import { QueryBuilderMaterial } from '@react-querybuilder/material';
import { QueryBuilder } from 'react-querybuilder';
import { defaultQuery, fields } from './constants';
// highlight-start
import CloseIcon from '@mui/icons-material/Close';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import DragIndicator from '@mui/icons-material/DragIndicator';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp';
import LockIcon from '@mui/icons-material/Lock';
import LockOpenIcon from '@mui/icons-material/LockOpen';
import RedoIcon from '@mui/icons-material/Redo';
import UndoIcon from '@mui/icons-material/Undo';
import VolumeOffIcon from '@mui/icons-material/VolumeOff';
import VolumeUpIcon from '@mui/icons-material/VolumeUp';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import InputLabel from '@mui/material/InputLabel'; // (after 8.9.2)
import ListSubheader from '@mui/material/ListSubheader';
import MenuItem from '@mui/material/MenuItem';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import Select from '@mui/material/Select';
import Switch from '@mui/material/Switch';
import TextareaAutosize from '@mui/material/TextareaAutosize';
// (Use `Input` instead of `TextField` in versions lower than 7.7.1)
import TextField from '@mui/material/TextField';

const muiComponents = {
  Button,
  Checkbox,
  CloseIcon,
  ContentCopyIcon,
  DragIndicator,
  FormControl,
  FormControlLabel,
  InputLabel, // (after 8.9.2)
  KeyboardArrowDownIcon,
  KeyboardArrowUpIcon,
  ListSubheader,
  LockIcon,
  LockOpenIcon,
  MenuItem,
  Radio,
  RadioGroup,
  RedoIcon, // (after 8.22.0)
  Select,
  Switch,
  TextareaAutosize,
  TextField, // (Use `Input` instead of `TextField` in versions lower than 7.7.1)
  UndoIcon, // (after 8.22.0)
  VolumeOffIcon, // (after 8.29.3)
  VolumeUpIcon, // (after 8.29.3)
};
// highlight-end

const muiTheme = createTheme();

export function App() {
  return (
    <ThemeProvider theme={muiTheme}>
      {/* highlight-start */}
      <QueryBuilderMaterial muiComponents={muiComponents}>
        {/* highlight-end */}
        <QueryBuilder fields={fields} defaultQuery={defaultQuery} />
      </QueryBuilderMaterial>
    </ThemeProvider>
  );
}
```

## shadcn/ui

Because [shadcn/ui](https://ui.shadcn.com/) components are copied directly into your project rather than installed as a dependency, React Query Builder provides a **shadcn registry** instead of an npm compatibility package.

### Installation

Run the following command in your project (requires shadcn CLI and an existing shadcn/ui setup):

```bash npm2yarn
npx shadcn add https://react-querybuilder.js.org/r/query-builder.json
```

This installs the React Query Builder components into your project's configured components directory (e.g. `src/components/query-builder/`) and automatically pulls in the required shadcn primitives (`button`, `checkbox`, `input`, `label`, `radio-group`, `select`, `switch`, `textarea`).

### Usage

```tsx
import { QueryBuilder } from 'react-querybuilder';
import { defaultQuery, fields } from './constants';
import 'react-querybuilder/dist/query-builder.css';
import { QueryBuilderShadcn } from '@/components/query-builder';

export function App() {
  return (
    <QueryBuilderShadcn>
      <QueryBuilder fields={fields} defaultQuery={defaultQuery} />
    </QueryBuilderShadcn>
  );
}
```

### Manual usage

If you prefer not to use the CLI, copy the component files from [`website/registry/default/query-builder/`](https://github.com/react-querybuilder/react-querybuilder/tree/main/website/registry/default/query-builder) in the React Query Builder repository into your project.

The `shadcnControlElements` named export is also available for the [`controlElements` prop](./components/querybuilder#controlelements):

```tsx
import { QueryBuilder } from 'react-querybuilder';
import { shadcnControlElements } from '@/components/query-builder';

export function App() {
  return <QueryBuilder controlElements={shadcnControlElements} fields={fields} />;
}
```

[^prime]: Verified with PrimeReact v10 and PrimeIcons v7 only (the latest open source versions). Later versions require a license and are untested.
