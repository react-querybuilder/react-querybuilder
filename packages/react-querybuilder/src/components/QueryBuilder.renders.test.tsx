import type { Path, RuleGroupType, RuleType, ValidationMap } from '@react-querybuilder/core';
import { update } from '@react-querybuilder/core';
import { act, fireEvent, render, screen } from '@testing-library/react';
import * as React from 'react';
import type { ControlElementsProp, Schema, ValueEditorProps } from '../types';
import { getCompatContextProvider } from '../utils/getCompatContextProvider';
import { QueryBuilder } from './QueryBuilder';
import { QueryBuilderContext } from './QueryBuilderContext';

const ruleCount = 500;

const fields = [{ name: 'f1', label: 'Field 1' }];

const makeQuery = (count = ruleCount): RuleGroupType => ({
  id: 'root',
  combinator: 'and',
  rules: Array.from({ length: count }, (_, i) => ({
    id: `r${i}`,
    field: 'f1',
    operator: '=',
    value: `v${i}`,
  })),
});

let valueEditorRenders = 0;
let schema: Schema<never, string>;
const renderedPaths: Record<string, Path> = {};

const ValueEditor = (props: ValueEditorProps) => {
  valueEditorRenders++;
  schema = props.schema as never;
  renderedPaths[props.rule.id!] = props.path;
  return (
    <input
      data-testid={props.rule.id}
      data-valid={
        typeof props.validation === 'object' && props.validation
          ? String(props.validation.valid)
          : undefined
      }
      value={props.value}
      onChange={e => props.handleOnChange(e.target.value)}
    />
  );
};

const controlElements: ControlElementsProp<never, string> = {
  fieldSelector: null,
  operatorSelector: null,
  removeRuleAction: null,
  valueEditor: ValueEditor as never,
};

const type = (id: string, value: string) =>
  fireEvent.change(screen.getByTestId(id), { target: { value } });

const countRenders = (fn: () => void) => {
  valueEditorRenders = 0;
  fn();
  return valueEditorRenders;
};

const commonProps = { fields, controlElements: controlElements as never };

describe('editing one value', () => {
  it('renders one value editor with stable props', () => {
    const onQueryChange = vi.fn();
    render(
      <QueryBuilder {...commonProps} defaultQuery={makeQuery()} onQueryChange={onQueryChange} />
    );
    expect(countRenders(() => type('r5', 'new'))).toBe(1);
    expect(onQueryChange.mock.lastCall![0].rules[5].value).toBe('new');
  });

  it('renders one value editor with inline event callbacks', () => {
    const App = () => {
      const [query, setQuery] = React.useState(makeQuery);
      return (
        <QueryBuilder
          {...commonProps}
          query={query}
          onQueryChange={q => setQuery(q)}
          onAddRule={() => true}
          onAddGroup={() => true}
          onRemove={() => true}
          onMoveRule={() => true}
          onMoveGroup={() => true}
          onGroupRule={() => true}
          onGroupGroup={() => true}
          onUngroup={() => true}
          onLog={() => {}}
        />
      );
    };
    render(<App />);
    expect(countRenders(() => type('r5', 'new'))).toBe(1);
    expect(screen.getByTestId('r5')).toHaveValue('new');
  });

  it('renders one value editor when the validator returns an equal map', () => {
    const validator = (q: { rules: unknown[] }): ValidationMap =>
      Object.fromEntries(
        (q.rules as RuleType[]).map(r => [r.id!, { valid: r.value !== '', reasons: ['blank'] }])
      );
    render(<QueryBuilder {...commonProps} defaultQuery={makeQuery()} validator={validator} />);
    expect(countRenders(() => type('r5', 'new'))).toBe(1);
    expect(screen.getByTestId('r5')).toHaveAttribute('data-valid', 'true');

    // Changed results still propagate
    type('r5', '');
    expect(screen.getByTestId('r5')).toHaveAttribute('data-valid', 'false');
    expect(screen.getByTestId('r6')).toHaveAttribute('data-valid', 'true');
  });
});

describe('adding and removing rules', () => {
  it('renders the new and previously last value editors when appending', () => {
    render(<QueryBuilder {...commonProps} defaultQuery={makeQuery()} />);
    // Previously last rule re-renders because `shiftDownDisabled` changes
    expect(countRenders(() => fireEvent.click(screen.getByTestId('add-rule')))).toBe(2);
  });

  it('updates paths of rules following a removed rule', () => {
    render(
      <QueryBuilder
        {...commonProps}
        controlElements={{ ...controlElements, removeRuleAction: undefined } as never}
        defaultQuery={makeQuery(4)}
      />
    );
    fireEvent.click(screen.getAllByTestId('remove-rule')[1]);
    expect(renderedPaths.r2).toEqual([1]);
    type('r3', 'new');
    expect((schema.getQuery() as RuleGroupType).rules[2]).toMatchObject({ id: 'r3', value: 'new' });
  });
});

describe('event callbacks', () => {
  it('calls the latest callbacks through a stable schema', () => {
    const first = { onQueryChange: vi.fn(), onAddRule: vi.fn(() => true) };
    const second = { onQueryChange: vi.fn(), onAddRule: vi.fn(() => false) };
    const defaultQuery = makeQuery(2);
    const { rerender } = render(
      <QueryBuilder {...commonProps} defaultQuery={defaultQuery} {...first} />
    );
    const initialSchema = schema;
    first.onQueryChange.mockClear();

    const renders = countRenders(() =>
      rerender(<QueryBuilder {...commonProps} defaultQuery={defaultQuery} {...second} />)
    );
    expect(renders).toBe(0);

    act(() => initialSchema.dispatchQuery(update(initialSchema.getQuery(), 'value', 'x', [0])));
    expect(first.onQueryChange).not.toHaveBeenCalled();
    expect(second.onQueryChange).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('add-rule'));
    expect(first.onAddRule).not.toHaveBeenCalled();
    expect(second.onAddRule).toHaveBeenCalledTimes(1);
    expect(screen.queryAllByTestId('rule')).toHaveLength(2);
  });

  it('calls the latest `onQueryChange` from descendant effects', () => {
    const EffectEditor = (props: ValueEditorProps) => {
      const { context, handleOnChange } = props;
      React.useEffect(() => {
        if (context === 'go') handleOnChange('from effect');
      }, [context, handleOnChange]);
      return null;
    };
    const effectControls = { ...controlElements, valueEditor: EffectEditor } as never;
    const first = vi.fn();
    const second = vi.fn();
    const props = { fields, controlElements: effectControls, defaultQuery: makeQuery(1) };
    const { rerender } = render(<QueryBuilder {...props} onQueryChange={first} />);
    first.mockClear();
    rerender(<QueryBuilder {...props} onQueryChange={second} context="go" />);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('still re-renders when a prop that affects rendering changes', () => {
    const defaultQuery = makeQuery(3);
    const { rerender } = render(
      <QueryBuilder {...commonProps} defaultQuery={defaultQuery} getOperators={() => null} />
    );
    expect(
      countRenders(() =>
        rerender(
          <QueryBuilder {...commonProps} defaultQuery={defaultQuery} getOperators={() => null} />
        )
      )
    ).toBe(3);
  });
});

describe('context', () => {
  let consumerRenders = 0;
  const Consumer = React.memo(function Consumer() {
    React.useContext(QueryBuilderContext);
    consumerRenders++;
    return null;
  });

  beforeEach(() => {
    consumerRenders = 0;
  });

  it('does not re-render consumers within `QueryBuilder` on no-op renders', () => {
    const consumerControls = { ruleGroup: Consumer } as never;
    const defaultQuery = makeQuery(1);
    const ui = () => (
      <QueryBuilder
        fields={fields}
        controlElements={consumerControls}
        defaultQuery={defaultQuery}
      />
    );
    const { rerender } = render(ui());
    // Store subscription settles on mount
    consumerRenders = 0;
    for (let i = 0; i < 5; i++) rerender(ui());
    expect(consumerRenders).toBe(0);
  });

  it('does not re-render consumers within compatibility providers on no-op renders', () => {
    const Provider = getCompatContextProvider({ controlClassnames: { rule: 'compat' } });
    const consumer = <Consumer />;
    const { rerender } = render(<Provider>{consumer}</Provider>);
    for (let i = 0; i < 5; i++) {
      rerender(<Provider translations={{}}>{consumer}</Provider>);
    }
    expect(consumerRenders).toBe(1);

    rerender(<Provider showCloneButtons>{consumer}</Provider>);
    expect(consumerRenders).toBe(2);
  });
});
