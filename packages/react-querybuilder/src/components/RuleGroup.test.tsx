import type { RuleGroupICArray, RuleGroupType, RuleGroupTypeIC } from '@react-querybuilder/core';
import {
  TestID,
  add,
  defaultCombinators,
  defaultControlClassnames,
  standardClassnames as sc,
  defaultTranslations as t,
} from '@react-querybuilder/core';
import {
  consoleMocks,
  createRule,
  getRuleGroupProps,
  ruleGroupClassnames,
  waitABeat,
} from '@rqb-testing';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as React from 'react';
import { messages } from '../messages';
import { RuleGroup } from './RuleGroup';
import { render } from './testUtils';

const user = userEvent.setup();

const { consoleError } = consoleMocks();

it('has correct accessible description', () => {
  // Root group
  const { rerender } = render(<RuleGroup {...getRuleGroupProps()} path={[]} />);
  expect(screen.getByTestId(TestID.ruleGroup)).toHaveAccessibleDescription('Query builder');
  // Sub group
  rerender(<RuleGroup {...getRuleGroupProps()} path={[0]} />);
  expect(screen.getByTestId(TestID.ruleGroup)).toHaveAccessibleDescription('Rule group at path 0');
});

it('has correct classNames', () => {
  render(<RuleGroup {...getRuleGroupProps()} />);
  expect(screen.getByTestId(TestID.ruleGroup)).toHaveClass(sc.ruleGroup, 'custom-ruleGroup-class');
  expect(screen.getByTestId(TestID.ruleGroup).querySelector(`.${sc.header}`)!.classList).toContain(
    ruleGroupClassnames.header
  );
  expect(screen.getByTestId(TestID.ruleGroup).querySelector(`.${sc.body}`)!.classList).toContain(
    ruleGroupClassnames.body
  );
});

it('respects suppressStandardClassnames', () => {
  render(<RuleGroup {...getRuleGroupProps({ suppressStandardClassnames: true })} />);
  const ruleGroup = screen.getByTestId(TestID.ruleGroup);
  expect(ruleGroup).not.toHaveClass(sc.ruleGroup);
  expect(ruleGroup.querySelectorAll('div')[0].classList).not.toContain(sc.header);
  expect(ruleGroup.querySelectorAll('div')[1].classList).not.toContain(sc.body);
});

describe('when 2 rules exist', () => {
  it('has 2 <Rule /> elements', () => {
    const props = getRuleGroupProps();
    render(
      <RuleGroup
        {...props}
        ruleGroup={{ combinator: 'and', rules: [createRule(1), createRule(2)] }}
      />
    );
    expect(screen.getAllByTestId(TestID.rule)).toHaveLength(2);
  });

  it('has the first rule with the correct values', () => {
    const props = getRuleGroupProps();
    render(
      <RuleGroup
        {...props}
        ruleGroup={{ combinator: 'and', rules: [createRule(1), createRule(2)] }}
      />
    );
    const firstRule = screen.getAllByTestId(TestID.rule)[0];
    expect(firstRule.dataset.ruleId).toBe('rule_id_1');
    expect(firstRule.querySelector(`.${sc.fields}`)).toHaveValue('field1');
    expect(firstRule.querySelector(`.${sc.operators}`)).toHaveValue('operator1');
    expect(firstRule.querySelector(`.${sc.value}`)).toHaveValue('value_1');
  });
});

describe('onCombinatorChange', () => {
  it('calls onPropChange from the schema with expected values', async () => {
    const onPropChange = vi.fn();
    const { container } = render(<RuleGroup {...getRuleGroupProps({}, { onPropChange })} />);

    await user.selectOptions(
      container.querySelector(`.${sc.combinators}`)!,
      'any_combinator_value'
    );
    expect(onPropChange).toHaveBeenCalledWith('combinator', 'any_combinator_value', [0], undefined);
  });
});

describe('onNotToggleChange', () => {
  it('calls onPropChange from the schema with expected values', async () => {
    const onPropChange = vi.fn();
    render(<RuleGroup {...getRuleGroupProps({ showNotToggle: true }, { onPropChange })} />);

    await user.click(screen.getByLabelText('Not'));
    expect(onPropChange).toHaveBeenCalledWith('not', true, [0], undefined);
  });
});

describe('addRule', () => {
  it('calls onRuleAdd from the schema with expected values', async () => {
    const onRuleAdd = vi.fn();
    render(<RuleGroup {...getRuleGroupProps({}, { onRuleAdd })} />);

    await user.click(screen.getByText(t.addRule.label));
    expect(onRuleAdd).toHaveBeenCalledTimes(1);
    expect(onRuleAdd).toHaveBeenLastCalledWith(
      expect.objectContaining({
        id: expect.any(String),
        field: 'field_0',
        operator: 'operator_0',
        value: 'value_0',
      }),
      [0],
      undefined
    );
  });
});

describe('addGroup', () => {
  it('calls onGroupAdd from the schema with expected values', async () => {
    const onGroupAdd = vi.fn();
    render(<RuleGroup {...getRuleGroupProps({}, { onGroupAdd })} />);

    await user.click(screen.getByText(t.addGroup.label));
    expect(onGroupAdd).toHaveBeenCalledTimes(1);
    expect(onGroupAdd).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: expect.any(String), rules: [] }),
      [0],
      undefined
    );
  });
});

describe('cloneGroup', () => {
  it('calls moveRule from the schema with expected values', async () => {
    const moveRule = vi.fn();
    render(<RuleGroup {...getRuleGroupProps({ showCloneButtons: true }, { moveRule })} />);

    await user.click(screen.getByText(t.cloneRuleGroup.label));
    expect(moveRule).toHaveBeenCalledWith([0], [1], true, undefined);
  });
});

describe('ungroup', () => {
  it('calls ungroupRuleGroup from the schema with expected values', async () => {
    const ungroupRuleGroup = vi.fn();
    render(
      <RuleGroup {...getRuleGroupProps({ showUngroupButtons: true }, { ungroupRuleGroup })} />
    );

    await user.click(screen.getByText(t.ungroupRuleGroup.label));
    expect(ungroupRuleGroup).toHaveBeenCalledWith([0], undefined);
  });

  it('does not call ungroupRuleGroup when disabled', async () => {
    const ungroupRuleGroup = vi.fn();
    render(
      <RuleGroup
        {...getRuleGroupProps({ showUngroupButtons: true }, { ungroupRuleGroup })}
        disabled
      />
    );

    await user.click(screen.getByText(t.ungroupRuleGroup.label));
    expect(ungroupRuleGroup).not.toHaveBeenCalled();
  });
});

describe('showUngroupButtons', () => {
  it('does not display the ungroup button by default', () => {
    const { container } = render(
      <RuleGroup {...getRuleGroupProps({ showUngroupButtons: false })} />
    );
    expect(container.querySelectorAll(`.${sc.ungroup}`)).toHaveLength(0);
  });

  it('has the correct classNames', () => {
    render(<RuleGroup {...getRuleGroupProps({ showUngroupButtons: true })} />);
    expect(screen.getByTestId(TestID.ungroup)).toHaveClass(sc.ungroup, 'custom-ungroup-class');
  });
});

describe('shiftRuleUp/Down', () => {
  it('calls moveRule with the right params', async () => {
    const moveRule = vi.fn();
    const { rerender } = render(
      <RuleGroup {...getRuleGroupProps({ showShiftActions: true }, { moveRule })} disabled />
    );

    await user.click(screen.getByText(t.shiftActionUp.label));
    await user.click(screen.getByText(t.shiftActionDown.label));
    expect(moveRule).not.toHaveBeenCalled();
    rerender(
      <RuleGroup {...getRuleGroupProps({ showShiftActions: true }, { moveRule })} shiftUpDisabled />
    );

    await user.click(screen.getByText(t.shiftActionUp.label));
    expect(moveRule).not.toHaveBeenCalled();
    rerender(
      <RuleGroup
        {...getRuleGroupProps({ showShiftActions: true }, { moveRule })}
        shiftDownDisabled
      />
    );

    await user.click(screen.getByText(t.shiftActionDown.label));
    expect(moveRule).not.toHaveBeenCalled();
    rerender(<RuleGroup {...getRuleGroupProps({ showShiftActions: true }, { moveRule })} />);

    await user.click(screen.getByText(t.shiftActionUp.label));
    expect(moveRule).toHaveBeenLastCalledWith([0], 'up', false, undefined);

    await user.click(screen.getByText(t.shiftActionDown.label));
    expect(moveRule).toHaveBeenLastCalledWith([0], 'down', false, undefined);

    await user.keyboard('{Alt>}');
    await user.click(screen.getByText(t.shiftActionUp.label));
    await user.keyboard('{/Alt}');
    expect(moveRule).toHaveBeenLastCalledWith([0], 'up', true, undefined);

    await user.keyboard('{Alt>}');
    await user.click(screen.getByText(t.shiftActionDown.label));
    await user.keyboard('{/Alt}');
    expect(moveRule).toHaveBeenLastCalledWith([0], 'down', true, undefined);
  });
});

describe('removeGroup', () => {
  it('calls onGroupRemove from the schema with expected values', async () => {
    const onGroupRemove = vi.fn();
    render(<RuleGroup {...getRuleGroupProps({}, { onGroupRemove })} />);

    await user.click(screen.getByText(t.removeGroup.label));
    expect(onGroupRemove).toHaveBeenCalledWith([0]);
  });
});

describe('showCombinatorsBetweenRules', () => {
  it('does not display combinators when there is only one rule', async () => {
    const { container } = render(
      <RuleGroup
        {...getRuleGroupProps({ showCombinatorsBetweenRules: true })}
        ruleGroup={{ combinator: 'and', rules: [{ field: 'test', value: 'Test', operator: '=' }] }}
      />
    );
    expect(container.querySelectorAll(`.${sc.combinators}`)).toHaveLength(0);
  });

  it('displays combinators when there is more than one rule', () => {
    const { container } = render(
      <RuleGroup
        {...getRuleGroupProps({ showCombinatorsBetweenRules: true })}
        ruleGroup={{
          combinator: 'and',
          rules: [
            { rules: [], combinator: 'and' },
            { field: 'test', value: 'Test', operator: '=' },
            { rules: [], combinator: 'and' },
          ],
        }}
      />
    );
    expect(container.querySelectorAll(`.${sc.combinators}`)).toHaveLength(2);
  });
});

describe('showNotToggle', () => {
  it('does not display "not" toggle by default', () => {
    const { container } = render(<RuleGroup {...getRuleGroupProps({ showNotToggle: false })} />);
    expect(container.querySelectorAll(`.${sc.notToggle}`)).toHaveLength(0);
  });

  it('has the correct classNames', () => {
    render(<RuleGroup {...getRuleGroupProps({ showNotToggle: true })} />);
    expect(screen.getByTestId(TestID.notToggle)).toHaveClass(
      sc.notToggle,
      'custom-notToggle-class'
    );
  });
});

describe('showCloneButtons', () => {
  it('does not display clone buttons by default', () => {
    const { container } = render(<RuleGroup {...getRuleGroupProps({ showCloneButtons: false })} />);
    expect(container.querySelectorAll(`.${sc.cloneGroup}`)).toHaveLength(0);
  });

  it('has the correct classNames', () => {
    render(<RuleGroup {...getRuleGroupProps({ showCloneButtons: true })} />);
    expect(screen.getByTestId(TestID.cloneGroup)).toHaveClass(
      sc.cloneGroup,
      'custom-cloneGroup-class'
    );
  });
});

describe('independent combinators', () => {
  it('renders combinator selector for string elements', () => {
    const queryIC: RuleGroupTypeIC = {
      rules: [{ field: 'firstName', operator: '=', value: 'Test' }, 'and', { rules: [] }],
    };
    render(
      <RuleGroup {...getRuleGroupProps({ independentCombinators: true })} ruleGroup={queryIC} />
    );
    const inlineCombinator = screen.getByTestId(TestID.inlineCombinator);
    const combinatorSelector = screen.getByTestId(TestID.combinators);
    expect(inlineCombinator).toHaveClass(sc.betweenRules);
    expect(combinatorSelector).toHaveValue('and');
  });

  it('respects suppressStandardClassnames', () => {
    const queryIC: RuleGroupTypeIC = {
      rules: [{ field: 'firstName', operator: '=', value: 'Test' }, 'and', { rules: [] }],
    };
    render(
      <RuleGroup
        {...getRuleGroupProps({
          independentCombinators: true,
          suppressStandardClassnames: true,
          classNames: { ...defaultControlClassnames, ...sc, betweenRules: 'custom-between-rules' },
        })}
        ruleGroup={queryIC}
      />
    );
    const inlineCombinator = screen.getByTestId(TestID.inlineCombinator);
    expect(inlineCombinator).not.toHaveClass(sc.betweenRules);
    expect(inlineCombinator).toHaveClass('custom-between-rules');
  });

  it('calls handleOnChange for string elements', async () => {
    const onPropChange = vi.fn();
    const rules: RuleGroupICArray = [
      { field: 'firstName', operator: '=', value: 'Test' },
      'and',
      { field: 'lastName', operator: '=', value: 'Test' },
    ];
    render(
      <RuleGroup
        {...getRuleGroupProps({ independentCombinators: true }, { onPropChange })}
        ruleGroup={{ rules }}
      />
    );

    await user.selectOptions(screen.getByTitle(t.combinators.title), [screen.getByText('OR')]);
    expect(onPropChange).toHaveBeenCalledWith('combinator', 'or', [0, 1], undefined);
  });

  it('clones independent combinator groups', async () => {
    const moveRule = vi.fn();
    render(
      <RuleGroup
        {...getRuleGroupProps(
          { independentCombinators: true, showCloneButtons: true },
          { moveRule }
        )}
      />
    );

    await user.click(screen.getByText(t.cloneRuleGroup.label));
    expect(moveRule).toHaveBeenCalledWith([0], [1], true, undefined);
  });
});

describe('disabled', () => {
  it('has the correct classname', () => {
    render(<RuleGroup {...getRuleGroupProps()} disabled />);
    expect(screen.getByTestId(TestID.ruleGroup)).toHaveClass(sc.disabled);
  });

  it('disables by paths', () => {
    render(
      <RuleGroup
        {...getRuleGroupProps({ disabledPaths: [[0, 0]] })}
        ruleGroup={{ combinator: 'and', rules: [{ field: 'f1', operator: '=', value: 'v1' }] }}
      />
    );
    expect(screen.getByTestId(TestID.rule)).toHaveClass(sc.disabled);
  });

  it('does not try to update the query', async () => {
    const onRuleAdd = vi.fn();
    const onRuleRemove = vi.fn();
    const onGroupAdd = vi.fn();
    const onGroupRemove = vi.fn();
    const onPropChange = vi.fn();
    const moveRule = vi.fn();
    render(
      <RuleGroup
        {...getRuleGroupProps(
          { showCloneButtons: true, showNotToggle: true },
          { onRuleAdd, onRuleRemove, onGroupAdd, onGroupRemove, onPropChange, moveRule }
        )}
        disabled
        ruleGroup={{
          combinator: 'and',
          rules: [
            { field: 'firstName', operator: '=', value: 'Steve' },
            { field: 'lastName', operator: '=', value: 'Vai' },
          ],
        }}
      />
    );

    await user.click(screen.getByTestId(TestID.addRule));
    await user.click(screen.getByTestId(TestID.addGroup));
    await user.click(screen.getByTestId(TestID.cloneGroup));
    await user.click(screen.getByTestId(TestID.removeGroup));
    await user.click(screen.getByTestId(TestID.notToggle));
    await user.click(screen.getAllByTestId(TestID.cloneRule)[0]);
    await user.click(screen.getAllByTestId(TestID.removeRule)[0]);
    await user.selectOptions(screen.getByTestId(TestID.combinators), 'or');
    expect(onRuleAdd).not.toHaveBeenCalled();
    expect(onGroupAdd).not.toHaveBeenCalled();
    expect(onGroupRemove).not.toHaveBeenCalled();
    expect(onPropChange).not.toHaveBeenCalled();
    expect(moveRule).not.toHaveBeenCalled();
  });

  it('does not try to update independent combinators', async () => {
    const onRuleAdd = vi.fn();
    const onRuleRemove = vi.fn();
    const onGroupAdd = vi.fn();
    const onGroupRemove = vi.fn();
    const onPropChange = vi.fn();
    const moveRule = vi.fn();
    render(
      <RuleGroup
        {...getRuleGroupProps(
          { showCloneButtons: true, showNotToggle: true, independentCombinators: true },
          { onRuleAdd, onRuleRemove, onGroupAdd, onGroupRemove, onPropChange, moveRule }
        )}
        disabled
        ruleGroup={{
          rules: [
            { field: 'firstName', operator: '=', value: 'Steve' },
            'and',
            { field: 'lastName', operator: '=', value: 'Vai' },
          ],
        }}
      />
    );

    await user.selectOptions(screen.getByTestId(TestID.combinators), 'or');
    expect(onPropChange).not.toHaveBeenCalled();
  });
});

describe('lock buttons', () => {
  it('does not disable the lock button if the parent group is not disabled', () => {
    render(<RuleGroup {...getRuleGroupProps({ showLockButtons: true })} disabled />);
    expect(screen.getByTestId(TestID.lockGroup)).toBeEnabled();
  });

  it('disables the lock button if the parent group is disabled even if the current group is not', async () => {
    const onPropChange = vi.fn();
    render(
      <RuleGroup
        {...getRuleGroupProps({ showLockButtons: true }, { onPropChange })}
        parentDisabled
      />
    );
    expect(screen.getByTestId(TestID.lockGroup)).toBeDisabled();

    await user.click(screen.getByTestId(TestID.lockGroup));
    expect(onPropChange).not.toHaveBeenCalled();
  });

  it('sets the disabled property', async () => {
    const onPropChange = vi.fn();
    render(<RuleGroup {...getRuleGroupProps({ showLockButtons: true }, { onPropChange })} />);

    await user.click(screen.getByTestId(TestID.lockGroup));
    expect(onPropChange).toHaveBeenCalledWith('disabled', true, [0], undefined);
  });

  it('unsets the disabled property', async () => {
    const onPropChange = vi.fn();
    render(
      <RuleGroup {...getRuleGroupProps({ showLockButtons: true }, { onPropChange })} disabled />
    );

    await user.click(screen.getByTestId(TestID.lockGroup));
    expect(onPropChange).toHaveBeenCalledWith('disabled', false, [0], undefined);
  });
});

describe('"data-*" attributes', () => {
  it('leaves the "data-not" attribute undefined by default', () => {
    render(
      <RuleGroup
        {...getRuleGroupProps({})}
        ruleGroup={{ combinator: 'or', not: false, rules: [] }}
      />
    );
    expect(screen.getByTestId(TestID.ruleGroup).dataset.not).toBeUndefined();
  });

  it('sets the "data-not" attribute correctly', () => {
    render(
      <RuleGroup
        {...getRuleGroupProps({})}
        ruleGroup={{ combinator: 'or', not: true, rules: [] }}
      />
    );
    expect(screen.getByTestId(TestID.ruleGroup).dataset.not).toBe('true');
  });
});

describe('dnd warnings', () => {
  it('warns about using dnd without react-dnd', async () => {
    render(
      <RuleGroup
        {...getRuleGroupProps({ enableDragAndDrop: true })}
        ruleGroup={{ combinator: 'and', rules: [] }}
      />
    );
    await waitABeat();
    expect(consoleError).toHaveBeenCalledWith(messages.errorEnabledDndWithoutReactDnD);
  });
});

it('warns about deprecated props', async () => {
  // @ts-expect-error ruleGroup is required
  render(<RuleGroup {...getRuleGroupProps()} ruleGroup={undefined} rules={[]} combinator="or" />);
  await waitABeat();
  expect(consoleError).toHaveBeenCalledWith(messages.errorDeprecatedRuleGroupProps);
  expect(screen.getByTestId(TestID.combinators)).toHaveValue('or');
});

it('sets default combinator when ruleGroup does not have one', () => {
  render(
    <RuleGroup
      {...getRuleGroupProps(/* *not* `independentCombinators` */)}
      ruleGroup={{ rules: [] }}
      combinator="or"
    />
  );
  expect(screen.getByTestId(TestID.combinators)).toHaveValue('and');
});

it('handles a missing combinator without cloning rules', () => {
  const rule = { ...createRule(1), fn: () => {} };
  render(
    <RuleGroup
      {...getRuleGroupProps()}
      ruleGroup={{ rules: [rule, createRule(2)] } as unknown as RuleGroupType}
    />
  );
  expect(screen.getAllByTestId(TestID.rule)).toHaveLength(2);
  expect(screen.getByTestId(TestID.combinators)).toHaveValue('and');
});

it('warns about deprecated props (independent combinators)', async () => {
  const addListener = vi.fn();
  render(
    <RuleGroup
      {...getRuleGroupProps(
        { independentCombinators: true },
        {
          onRuleAdd: (rOrG, parentPath) => {
            addListener(
              add({ rules: [{ field: 'f', operator: '=', value: 'v' }] }, rOrG, parentPath)
            );
          },
        }
      )}
      path={[]}
      // @ts-expect-error ruleGroup prop is required
      ruleGroup={undefined}
      rules={[{ field: 'f', operator: '=', value: 'v' }]}
      combinator={undefined}
    />
  );
  await waitABeat();
  expect(consoleError).toHaveBeenCalledWith(messages.errorDeprecatedRuleGroupProps);

  await user.click(screen.getByTestId(TestID.addRule));
  expect(addListener).toHaveBeenCalledTimes(1);
  expect(addListener).toHaveBeenLastCalledWith(
    expect.objectContaining({
      rules: expect.arrayContaining([
        expect.anything(),
        defaultCombinators[0].name,
        expect.anything(),
      ]),
    })
  );
});
