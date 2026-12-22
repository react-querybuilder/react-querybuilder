// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import * as React from 'react';
import { queryBuilderStore } from 'react-querybuilder';
import type { RqbState } from '../redux/types';
import type { ConditionProps, RulesEngine, RulesEngineProps, SchemaRE } from '../types';
import { RulesEngineBuilder } from './RulesEngineBuilder';

const consequentTypes = [
  { name: 'log', label: 'Log' },
  { name: 'warn', label: 'Warn' },
];

const makeRE = (...types: string[]): RulesEngine => ({
  conditions: types.map(type => ({
    antecedent: { combinator: 'and', rules: [] },
    consequent: { type },
  })),
});

const storedREs = () =>
  Object.values((queryBuilderStore.getState() as unknown as RqbState).rulesEngines);

/** Condition body exposing its props without rendering a nested query builder. */
const makeProbe = () => {
  const probe: { schema: SchemaRE; ids: (string | undefined)[] } = {
    schema: undefined as unknown as SchemaRE,
    ids: [],
  };
  const Body = (props: ConditionProps) => {
    React.useEffect(() => {
      probe.schema = props.schema;
      probe.ids[props.conditionPath[0]] = props.condition.id;
    });
    return null;
  };
  return { probe, components: { conditionBuilderBody: Body } };
};

const Controlled = ({
  initial,
  onChange,
  ...props
}: RulesEngineProps & { initial: RulesEngine; onChange?: (re: RulesEngine) => void }) => {
  const [re, setRE] = React.useState(initial);
  const onRulesEngineChange = React.useCallback(
    (next: RulesEngine) => {
      onChange?.(next);
      setRE(next);
    },
    [onChange]
  );
  return (
    <RulesEngineBuilder {...props} rulesEngine={re} onRulesEngineChange={onRulesEngineChange} />
  );
};

describe('generated ids', () => {
  it.each([1, 2])('mounts a controlled rules engine without ids (%d conditions)', count => {
    const onChange = vi.fn<(re: RulesEngine) => void>();
    render(
      <Controlled
        initial={makeRE(...Array.from({ length: count }, () => 'log'))}
        onChange={onChange}
        consequentTypes={consequentTypes}
      />
    );
    expect(screen.getAllByText('Then')).toHaveLength(count);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].id).toBeTruthy();
  });

  it('keeps ids stable across re-renders', () => {
    const { probe, components } = makeProbe();
    const re = makeRE('log', 'warn');
    const { rerender } = render(<RulesEngineBuilder rulesEngine={re} components={components} />);
    const ids = [...probe.ids];
    expect(ids.every(Boolean)).toBe(true);
    rerender(<RulesEngineBuilder rulesEngine={re} components={components} showBranches />);
    expect(probe.ids).toEqual(ids);
  });

  it('keeps ids stable with an inline idGenerator', () => {
    const { probe, components } = makeProbe();
    const re = makeRE('log', 'warn');
    let n = 0;
    const renderRE = (rulesEngine: RulesEngine, prefix: string) => (
      <RulesEngineBuilder
        rulesEngine={rulesEngine}
        components={components}
        idGenerator={() => `${prefix}${n++}`}
      />
    );
    const { rerender } = render(renderRE(re, 'a'));
    const ids = [...probe.ids];
    expect(ids.every(id => id?.startsWith('a'))).toBe(true);
    rerender(renderRE(re, 'b'));
    expect(probe.ids).toEqual(ids);
    // New rules engine is prepared with the latest generator
    rerender(renderRE(makeRE('log', 'warn'), 'c'));
    expect(probe.ids.every(id => id?.startsWith('c'))).toBe(true);
  });

  it('retains ids on the first update when the mount change is disabled', () => {
    const { probe, components } = makeProbe();
    const onChange = vi.fn<(re: RulesEngine) => void>();
    render(
      <Controlled
        initial={makeRE('log')}
        onChange={onChange}
        components={components}
        enableMountRulesEngineChange={false}
      />
    );
    const ids = [...probe.ids];
    act(() => probe.schema.updateCondition([0], 'consequent', { type: 'warn' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].conditions[0].id).toBe(ids[0]);
    expect(probe.ids).toEqual(ids);
  });
});

describe('updateCondition', () => {
  it('retains multiple updates from the same tick', () => {
    const { probe, components } = makeProbe();
    const onChange = vi.fn<(re: RulesEngine) => void>();
    render(
      <Controlled initial={makeRE('log', 'log')} onChange={onChange} components={components} />
    );
    act(() => {
      probe.schema.updateCondition([0], 'consequent', { type: 'first' });
      probe.schema.updateCondition([1], 'consequent', { type: 'second' });
    });
    expect(onChange.mock.lastCall![0].conditions.map(c => c.consequent?.type)).toEqual([
      'first',
      'second',
    ]);
  });

  it('keeps the schema stable after an update', () => {
    const { probe, components } = makeProbe();
    render(<RulesEngineBuilder defaultRulesEngine={makeRE('log')} components={components} />);
    const { schema } = probe;
    act(() => schema.updateCondition([0], 'consequent', { type: 'warn' }));
    expect(storedREs()[0].conditions[0].consequent?.type).toBe('warn');
    expect(probe.schema).toBe(schema);
  });

  it.each([true, false])('never emits undefined on mount (mount change: %s)', enabled => {
    const onChange = vi.fn<(re: RulesEngine) => void>();
    render(
      <Controlled
        initial={makeRE('log', 'warn')}
        onChange={onChange}
        enableMountRulesEngineChange={enabled}
      />
    );
    expect(onChange).toHaveBeenCalledTimes(enabled ? 1 : 0);
    expect(onChange).not.toHaveBeenCalledWith(undefined);
  });

  it('does not revert to the previous rules engine when the prop is replaced', () => {
    const onChange = vi.fn<(re: RulesEngine) => void>();
    let replace: (re: RulesEngine) => void = () => {};
    const Wrapper = () => {
      const [re, setRE] = React.useState(() => makeRE('log', 'log'));
      replace = setRE;
      const onRulesEngineChange = React.useCallback((next: RulesEngine) => {
        onChange(next);
        setRE(next);
      }, []);
      return (
        <RulesEngineBuilder
          rulesEngine={re}
          onRulesEngineChange={onRulesEngineChange}
          consequentTypes={consequentTypes}
        />
      );
    };
    render(<Wrapper />);
    onChange.mockClear();
    act(() => replace(makeRE('warn', 'warn', 'warn')));
    expect(screen.getAllByText('Then')).toHaveLength(3);
    expect(screen.getAllByDisplayValue('Warn')).toHaveLength(3);
    for (const [re] of onChange.mock.calls) {
      expect(re.conditions.map(c => c.consequent?.type)).toEqual(['warn', 'warn', 'warn']);
    }
  });
});

describe('teardown', () => {
  it('removes state from the store on unmount', () => {
    const { unmount } = render(<RulesEngineBuilder defaultRulesEngine={makeRE('log')} />);
    expect(storedREs()).toHaveLength(1);
    unmount();
    expect(storedREs()).toHaveLength(0);
  });

  it('works uncontrolled in StrictMode', () => {
    const onRulesEngineChange = vi.fn();
    const { unmount } = render(
      <React.StrictMode>
        <RulesEngineBuilder
          defaultRulesEngine={makeRE('log')}
          onRulesEngineChange={onRulesEngineChange}
        />
      </React.StrictMode>
    );
    expect(onRulesEngineChange).toHaveBeenCalledTimes(1);
    expect(storedREs()).toHaveLength(1);
    fireEvent.click(screen.getByText('+ Condition'));
    expect(screen.getByText('Else If')).toBeInTheDocument();
    expect(storedREs()[0].conditions).toHaveLength(2);
    unmount();
    expect(storedREs()).toHaveLength(0);
  });
});

describe('getConsequentTypes', () => {
  it('renders per-condition lists and falls back to consequentTypes', () => {
    const getConsequentTypes: RulesEngineProps['getConsequentTypes'] = ([index]) =>
      index === 0 ? [{ name: 'custom', label: 'Custom' }] : null;
    render(
      <Controlled
        initial={makeRE('custom', 'log')}
        consequentTypes={consequentTypes}
        getConsequentTypes={getConsequentTypes}
      />
    );
    const optionsOf = (displayValue: string) =>
      within(screen.getByDisplayValue(displayValue))
        .getAllByRole('option')
        .map(o => o.textContent);
    expect(optionsOf('Custom')).toEqual(['Custom']);
    expect(optionsOf('Log')).toEqual(['Log', 'Warn']);
  });

  it('seeds new conditions based on the path where they are inserted', () => {
    const { probe, components } = makeProbe();
    const getConsequentTypes: RulesEngineProps['getConsequentTypes'] = path => [
      { name: `t${path.join('-')}`, label: 'T' },
    ];
    render(
      <RulesEngineBuilder
        defaultRulesEngine={makeRE('t0')}
        components={components}
        getConsequentTypes={getConsequentTypes}
        addConsequentToNewConditions
      />
    );
    act(() => probe.schema.addCondition([]));
    act(() => probe.schema.addCondition([0]));
    act(() => probe.schema.addCondition([0]));
    const { conditions } = storedREs()[0];
    expect(conditions[1].consequent?.type).toBe('t1');
    expect(conditions[0].conditions?.map(c => c.consequent?.type)).toEqual(['t0-0', 't0-1']);
  });

  it('renders default consequents with the same list used to create them', () => {
    const getConsequentTypes: RulesEngineProps['getConsequentTypes'] = path => [
      {
        name: `custom${path.length}`,
        label: `Custom ${path.length}`,
        properties: [{ name: 'message', label: `Message ${path.length}` }],
      },
    ];
    const antecedent = { combinator: 'and', rules: [] };
    render(
      <Controlled
        initial={{
          conditions: [
            { antecedent, conditions: [{ antecedent }], defaultConsequent: { type: 'custom1' } },
          ],
        }}
        consequentTypes={consequentTypes}
        getConsequentTypes={getConsequentTypes}
      />
    );
    expect(screen.getByDisplayValue('Custom 1')).toBeInTheDocument();
    expect(screen.getByLabelText('Message 1')).toBeInTheDocument();
    fireEvent.click(screen.getByText('+ Else'));
    expect(screen.getByDisplayValue('Custom 0')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Message 0'), { target: { value: 'hi' } });
    expect(storedREs()[0].defaultConsequent).toEqual({
      type: 'custom0',
      params: { message: 'hi' },
    });
  });
});
