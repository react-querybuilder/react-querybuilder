// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import * as React from 'react';
import type { ValueEditorProps } from 'react-querybuilder';
import type { ConditionProps, RulesEngine, SchemaRE } from '../types';
import { RulesEngineBuilder } from './RulesEngineBuilder';

const conditionCount = 20;
const rulesPerCondition = 10;

const makeRE = (): RulesEngine => ({
  id: 're',
  conditions: Array.from({ length: conditionCount }, (_, c) => ({
    id: `c${c}`,
    antecedent: {
      id: `c${c}g`,
      combinator: 'and',
      rules: Array.from({ length: rulesPerCondition }, (__, r) => ({
        id: `c${c}r${r}`,
        field: 'f1',
        operator: '=',
        value: `v${r}`,
      })),
    },
  })),
});

let valueEditorRenders = 0;

const ValueEditor = (props: ValueEditorProps) => {
  valueEditorRenders++;
  return (
    <input
      data-testid={props.rule.id}
      value={props.value}
      onChange={e => props.handleOnChange(e.target.value)}
    />
  );
};

const queryBuilderProps = {
  fields: [{ name: 'f1', label: 'Field 1' }],
  controlElements: { fieldSelector: null, operatorSelector: null, valueEditor: ValueEditor },
} as never;

const typeAndCount = () => {
  valueEditorRenders = 0;
  fireEvent.change(screen.getByTestId('c3r5'), { target: { value: 'new' } });
  expect(screen.getByTestId('c3r5')).toHaveValue('new');
  return valueEditorRenders;
};

describe('editing one value', () => {
  it('renders one value editor with stable props', () => {
    render(
      <RulesEngineBuilder defaultRulesEngine={makeRE()} queryBuilderProps={queryBuilderProps} />
    );
    expect(typeAndCount()).toBe(1);
  });

  it('renders one value editor with inline event callbacks', () => {
    const App = () => {
      const [re, setRE] = React.useState(makeRE);
      return (
        <RulesEngineBuilder
          rulesEngine={re}
          onRulesEngineChange={next => setRE(next)}
          onAddCondition={() => true}
          onRemoveCondition={() => true}
          onMoveCondition={() => true}
          queryBuilderProps={queryBuilderProps}
        />
      );
    };
    render(<App />);
    expect(typeAndCount()).toBe(1);
  });
});

describe('conditions', () => {
  let bodyRenders = 0;
  let schema: SchemaRE;
  const Body = React.memo(function Body(props: ConditionProps) {
    bodyRenders++;
    schema = props.schema;
    return null;
  });
  const components = { conditionBuilderBody: Body };

  it('renders the new and previously last conditions when appending', () => {
    render(<RulesEngineBuilder defaultRulesEngine={makeRE()} components={components} />);
    bodyRenders = 0;
    act(() => schema.addCondition([]));
    expect(bodyRenders).toBe(2);
  });

  it('calls the latest callbacks through a stable schema', () => {
    const first = { onRulesEngineChange: vi.fn(), onAddCondition: vi.fn(() => true) };
    const second = { onRulesEngineChange: vi.fn(), onAddCondition: vi.fn(() => true) };
    const props = { defaultRulesEngine: makeRE(), components };
    const { rerender } = render(<RulesEngineBuilder {...props} {...first} />);
    const initialSchema = schema;
    first.onRulesEngineChange.mockClear();

    bodyRenders = 0;
    rerender(<RulesEngineBuilder {...props} {...second} />);
    expect(bodyRenders).toBe(0);

    act(() => initialSchema.addCondition([]));
    expect(first.onAddCondition).not.toHaveBeenCalled();
    expect(first.onRulesEngineChange).not.toHaveBeenCalled();
    expect(second.onAddCondition).toHaveBeenCalledTimes(1);
    expect(second.onRulesEngineChange).toHaveBeenCalledTimes(1);
  });
});
