import { userEventSetup } from '@rqb-testing';
import { act, render, screen } from '@testing-library/react';
import * as React from 'react';
import * as ReactDnD from 'react-dnd';
import * as ReactDnDHTML5Backend from 'react-dnd-html5-backend';
import {
  simulateDrag,
  simulateDragDrop,
  simulateDragHover,
  wrapWithTestBackend,
} from 'react-dnd-test-utils';
import type {
  FullCombinator,
  FullField,
  FullOperator,
  QueryBuilderProps,
  RuleGroupProps,
  RuleGroupType,
  RuleGroupTypeIC,
} from 'react-querybuilder';
import { QueryBuilder, RuleGroup, TestID, standardClassnames as sc } from 'react-querybuilder';
import { QueryBuilderDnD } from './QueryBuilderDnD';
import type { QueryBuilderDndProps } from './types';

const user = userEventSetup();

const [QBforDnD, getDndBackendOriginal] = wrapWithTestBackend(
  ({
    canDrop,
    ...props
  }: QueryBuilderProps<RuleGroupType, FullField, FullOperator, FullCombinator> &
    Pick<QueryBuilderDndProps, 'canDrop'>) => (
    <QueryBuilderDnD dnd={{ ...ReactDnD, ...ReactDnDHTML5Backend }} canDrop={canDrop}>
      <QueryBuilder enableMountQueryChange={false} {...props} />
    </QueryBuilderDnD>
  )
);
const [QBforDnDIC, getDndBackendOriginalIC] = wrapWithTestBackend(
  ({
    canDrop,
    ...props
  }: QueryBuilderProps<RuleGroupTypeIC, FullField, FullOperator, FullCombinator> &
    Pick<QueryBuilderDndProps, 'canDrop'>) => (
    <QueryBuilderDnD dnd={{ ...ReactDnD, ...ReactDnDHTML5Backend }} canDrop={canDrop}>
      <QueryBuilder enableMountQueryChange={false} {...props} />
    </QueryBuilderDnD>
  )
);

// This is just a type guard against `undefined`
const getDndBackend = () => getDndBackendOriginal()!;
const getDndBackendIC = () => getDndBackendOriginalIC()!;

const getHandlerId = (el: HTMLElement, dragDrop: 'drag' | 'drop') => () =>
  el.getAttribute(`data-${dragDrop}monitorid`);

afterEach(() => {
  // Clear pressed keys
  globalThis.dispatchEvent(new Event('blur'));
});

it('does not have the drag class if not dragging', () => {
  render(<QBforDnD />);
  const ruleGroup = screen.getByTestId(TestID.ruleGroup);
  expect(ruleGroup).not.toHaveClass(sc.dndDragging);
});

it('has the drag class if dragging', () => {
  const dndDragging = 'my-dnd-dragging-class';
  render(
    <QBforDnD
      query={{ combinator: 'and', rules: [{ combinator: 'and', rules: [] }] }}
      controlClassnames={{ dndDragging }}
    />
  );
  const ruleGroup = screen.getAllByTestId(TestID.ruleGroup)[1];
  simulateDrag(getHandlerId(ruleGroup, 'drag'), getDndBackend());
  expect(ruleGroup).toHaveClass(sc.dndDragging, dndDragging);
  act(() => {
    getDndBackend().simulateEndDrag();
  });
});

it('has the copy class if hovered over while Alt key is pressed', async () => {
  const dndCopy = 'my-dnd-copy-class';
  render(
    <QBforDnD
      defaultQuery={{
        combinator: 'and',
        rules: [
          { combinator: 'and', rules: [] },
          { field: 'f1', operator: '=', value: 'v1' },
        ],
      }}
      controlClassnames={{ dndCopy }}
    />
  );
  const rule = screen.getByTestId(TestID.rule);
  const ruleGroupTarget = screen.getAllByTestId(TestID.ruleGroup)[1];
  await user.keyboard('{Alt>}');
  simulateDragHover(
    getHandlerId(rule, 'drag'),
    getHandlerId(ruleGroupTarget, 'drop'),
    getDndBackend()
  );
  expect(ruleGroupTarget.querySelector(`.${sc.header}`)).toHaveClass(sc.dndCopy, dndCopy);
  act(() => {
    getDndBackend().simulateEndDrag();
  });
  await user.keyboard('{/Alt}');
});

it('has the copy class if hovered over while Ctrl key is pressed', async () => {
  const dndGroup = 'my-dnd-group-class';
  render(
    <QBforDnD
      defaultQuery={{
        combinator: 'and',
        rules: [
          { combinator: 'and', rules: [] },
          { field: 'f1', operator: '=', value: 'v1' },
        ],
      }}
      controlClassnames={{ dndGroup }}
    />
  );
  const rule = screen.getByTestId(TestID.rule);
  const ruleGroupTarget = screen.getAllByTestId(TestID.ruleGroup)[1];
  await user.keyboard('{Control>}');
  simulateDragHover(
    getHandlerId(rule, 'drag'),
    getHandlerId(ruleGroupTarget, 'drop'),
    getDndBackend()
  );
  expect(ruleGroupTarget).toHaveClass(sc.dndGroup, dndGroup);
  act(() => {
    getDndBackend().simulateEndDrag();
  });
  await user.keyboard('{/Control}');
});

describe('dropping after a group', () => {
  const first = { combinator: 'or', rules: [] };
  const second = { combinator: 'and', rules: [] };
  const rule = { field: 'firstName', operator: '=', value: 'Steve' };

  it.each([true, false])('moves a group past the last group (between rules: %s)', show => {
    const onQueryChange = vi.fn();
    render(
      <QBforDnD
        query={{ combinator: 'and', rules: [first, second] }}
        showCombinatorsBetweenRules={show}
        onQueryChange={onQueryChange}
      />
    );
    const groups = screen.getAllByTestId(TestID.ruleGroup);
    const targets = screen.getAllByTestId(TestID.dropAfterGroup);
    expect(targets).toHaveLength(show ? 1 : 2);
    expect(groups[2]).toContainElement(targets.at(-1)!);
    simulateDragDrop(
      getHandlerId(groups[1], 'drag'),
      getHandlerId(targets.at(-1)!, 'drop'),
      getDndBackend()
    );
    expect(onQueryChange).toHaveBeenCalledWith({ combinator: 'and', rules: [second, first] });
  });

  it('moves the last child out of its group without skipping the next sibling', () => {
    const onQueryChange = vi.fn();
    render(
      <QBforDnD
        query={{ combinator: 'and', rules: [{ ...first, rules: [rule] }, second] }}
        onQueryChange={onQueryChange}
      />
    );
    simulateDragDrop(
      getHandlerId(screen.getByTestId(TestID.rule), 'drag'),
      getHandlerId(screen.getAllByTestId(TestID.dropAfterGroup)[0], 'drop'),
      getDndBackend()
    );
    expect(onQueryChange).toHaveBeenCalledWith({ combinator: 'and', rules: [first, rule, second] });
  });

  it('keeps independent combinators between siblings and adds a target only at the end', () => {
    const onQueryChange = vi.fn();
    const group: RuleGroupTypeIC = { rules: [] };
    render(
      <QBforDnDIC
        query={{ rules: [group, 'and', { rules: [rule] }] }}
        onQueryChange={onQueryChange}
      />
    );
    simulateDragDrop(
      getHandlerId(screen.getByTestId(TestID.rule), 'drag'),
      getHandlerId(screen.getByTestId(TestID.dropAfterGroup), 'drop'),
      getDndBackendIC()
    );
    expect(onQueryChange).toHaveBeenCalledWith({ rules: [group, 'and', group, 'and', rule] });
  });

  it('honors canDrop with the preceding group and the insertion path', () => {
    const onQueryChange = vi.fn();
    const canDrop = vi.fn(() => false);
    render(
      <QBforDnD
        query={{ combinator: 'and', rules: [rule, first] }}
        canDrop={canDrop}
        onQueryChange={onQueryChange}
      />
    );
    simulateDragDrop(
      getHandlerId(screen.getByTestId(TestID.rule), 'drag'),
      getHandlerId(screen.getByTestId(TestID.dropAfterGroup), 'drop'),
      getDndBackend()
    );
    expect(canDrop).toHaveBeenCalledWith(
      expect.objectContaining({ hovering: expect.objectContaining({ ...first, path: [2] }) })
    );
    expect(onQueryChange).not.toHaveBeenCalled();
  });

  it('allows a drop below a locked group but not inside it', () => {
    const onQueryChange = vi.fn();
    const locked = { ...first, disabled: true, rules: [second] };
    render(
      <QBforDnD
        query={{ combinator: 'and', rules: [rule, locked] }}
        onQueryChange={onQueryChange}
      />
    );
    const edge = screen.getByTestId(TestID.dropAfterGroup);
    const groups = screen.getAllByTestId(TestID.ruleGroup);
    expect(groups[1]).toContainElement(edge);
    expect(groups[2]).not.toContainElement(edge);
    simulateDragDrop(
      getHandlerId(screen.getByTestId(TestID.rule), 'drag'),
      getHandlerId(edge, 'drop'),
      getDndBackend()
    );
    expect(onQueryChange).toHaveBeenCalledWith({ combinator: 'and', rules: [locked, rule] });
  });

  it('omits group edges inside a subquery where drag and drop is disabled', () => {
    render(
      <QBforDnD
        fields={[{ name: 'f1', label: 'F1', matchModes: true }]}
        defaultQuery={{
          combinator: 'and',
          rules: [
            first,
            {
              field: 'f1',
              operator: '=',
              match: { mode: 'all' },
              value: { combinator: 'and', rules: [second] },
            },
          ],
        }}
      />
    );
    const groups = screen.getAllByTestId(TestID.ruleGroup);
    expect(groups).toHaveLength(3);
    expect(groups[1]).toContainElement(screen.getByTestId(TestID.dropAfterGroup));
  });

  it('does not rerender a sibling group when editing a rule', async () => {
    const rendered = vi.fn();
    const Group = React.memo((props: RuleGroupProps) => {
      if (props.path.length > 0) rendered();
      return <RuleGroup {...props} />;
    });
    const [Builder] = wrapWithTestBackend(() => (
      <QueryBuilderDnD
        dnd={{ ...ReactDnD, ...ReactDnDHTML5Backend }}
        controlElements={{ ruleGroup: Group }}>
        <QueryBuilder defaultQuery={{ combinator: 'and', rules: [rule, first] }} />
      </QueryBuilderDnD>
    ));
    render(<Builder />);
    expect(rendered).toHaveBeenCalled();
    rendered.mockClear();
    await user.type(screen.getByDisplayValue('Steve'), 'n');
    expect(screen.getByDisplayValue('Steven')).toBeInTheDocument();
    expect(rendered).not.toHaveBeenCalled();
  });

  it.each([true, false])(
    'indicates a copy at the group edge (suppress standard classes: %s)',
    async suppress => {
      const onQueryChange = vi.fn();
      render(
        <QBforDnD
          query={{ combinator: 'and', rules: [rule, first] }}
          suppressStandardClassnames={suppress}
          controlClassnames={{ dropAfterGroup: 'edge', dndOver: 'over', dndCopy: 'copy' }}
          onQueryChange={onQueryChange}
        />
      );
      const edge = screen.getByTestId(TestID.dropAfterGroup);
      await user.keyboard('{Alt>}');
      const backend = getDndBackend();
      simulateDragHover(
        getHandlerId(screen.getByTestId(TestID.rule), 'drag'),
        getHandlerId(edge, 'drop'),
        backend
      );
      expect(edge).toHaveClass('edge', 'over', 'copy');
      expect(edge.classList.contains(sc.dndCopy)).toBe(!suppress);
      act(() => {
        backend.simulateDrop();
        backend.simulateEndDrag();
      });
      await user.keyboard('{/Alt}');
      expect(onQueryChange).toHaveBeenCalledWith({
        combinator: 'and',
        rules: [rule, first, expect.objectContaining(rule)],
      });
    }
  );

  it('rejects dropping a group at its own edge', () => {
    const onQueryChange = vi.fn();
    render(
      <QBforDnD query={{ combinator: 'and', rules: [first] }} onQueryChange={onQueryChange} />
    );
    const edge = screen.getByTestId(TestID.dropAfterGroup);
    const backend = getDndBackend();
    simulateDragHover(
      getHandlerId(screen.getAllByTestId(TestID.ruleGroup)[1], 'drag'),
      getHandlerId(edge, 'drop'),
      backend
    );
    expect(edge).toHaveClass(sc.dndDropNotAllowed);
    act(() => {
      backend.simulateDrop();
      backend.simulateEndDrag();
    });
    expect(onQueryChange).not.toHaveBeenCalled();
  });
});

it('handles a dropped rule group on a rule group', () => {
  const onQueryChange = vi.fn();
  render(
    <QBforDnD
      onQueryChange={onQueryChange}
      query={{
        combinator: 'and',
        rules: [
          { combinator: 'and', rules: [] },
          { combinator: 'and', rules: [] },
        ],
      }}
    />
  );
  const ruleGroups = screen.getAllByTestId(TestID.ruleGroup);
  simulateDragDrop(
    getHandlerId(ruleGroups[2], 'drag'),
    getHandlerId(ruleGroups[1], 'drop'),
    getDndBackend()
  );
  for (const rg of ruleGroups) {
    expect(rg).not.toHaveClass(sc.dndDragging);
    expect(rg).not.toHaveClass(sc.dndOver);
  }
  expect(onQueryChange).toHaveBeenCalledWith({
    combinator: 'and',
    rules: [{ combinator: 'and', rules: [{ combinator: 'and', rules: [] }] }],
  });
});

it('copies a dropped rule group on a rule group', async () => {
  const onQueryChange = vi.fn();
  render(
    <QBforDnD
      onQueryChange={onQueryChange}
      query={{
        combinator: 'and',
        rules: [
          { combinator: 'and', rules: [] },
          { combinator: 'and', rules: [] },
        ],
      }}
    />
  );
  const ruleGroups = screen.getAllByTestId(TestID.ruleGroup);
  await user.keyboard('{Alt>}');
  simulateDragDrop(
    getHandlerId(ruleGroups[2], 'drag'),
    getHandlerId(ruleGroups[1], 'drop'),
    getDndBackend()
  );
  await user.keyboard('{/Alt}');
  for (const rg of ruleGroups) {
    expect(rg).not.toHaveClass(sc.dndDragging);
    expect(rg).not.toHaveClass(sc.dndOver);
  }
  expect(onQueryChange).toHaveBeenCalledWith({
    combinator: 'and',
    rules: [
      { combinator: 'and', rules: [{ id: expect.any(String), combinator: 'and', rules: [] }] },
      { combinator: 'and', rules: [] },
    ],
  });
});

it('groups a dropped rule group on a rule group', async () => {
  const onQueryChange = vi.fn();
  render(
    <QBforDnD
      onQueryChange={onQueryChange}
      query={{
        combinator: 'and',
        rules: [
          { combinator: 'and', rules: [] },
          { combinator: 'and', rules: [] },
        ],
      }}
    />
  );
  const ruleGroups = screen.getAllByTestId(TestID.ruleGroup);
  await user.keyboard('{Control>}');
  simulateDragDrop(
    getHandlerId(ruleGroups[2], 'drag'),
    getHandlerId(ruleGroups[1], 'drop'),
    getDndBackend()
  );
  await user.keyboard('{/Control}');
  for (const rg of ruleGroups) {
    expect(rg).not.toHaveClass(sc.dndDragging);
    expect(rg).not.toHaveClass(sc.dndOver);
  }
  expect(onQueryChange).toHaveBeenCalledWith({
    combinator: 'and',
    rules: [
      {
        id: expect.any(String),
        combinator: 'and',
        rules: [
          { id: expect.any(String), combinator: 'and', rules: [] },
          { id: expect.any(String), combinator: 'and', rules: [] },
        ],
      },
    ],
  });
});

it('copies a dropped rule group on a rule group for grouping', async () => {
  const onQueryChange = vi.fn();
  render(
    <QBforDnD
      onQueryChange={onQueryChange}
      query={{
        combinator: 'and',
        rules: [
          { combinator: 'and', rules: [] },
          { combinator: 'and', rules: [] },
        ],
      }}
    />
  );
  const ruleGroups = screen.getAllByTestId(TestID.ruleGroup);
  await user.keyboard('{Control>}{Alt>}');
  simulateDragDrop(
    getHandlerId(ruleGroups[2], 'drag'),
    getHandlerId(ruleGroups[1], 'drop'),
    getDndBackend()
  );
  await user.keyboard('{/Alt}{/Control}');
  for (const rg of ruleGroups) {
    expect(rg).not.toHaveClass(sc.dndDragging);
    expect(rg).not.toHaveClass(sc.dndOver);
  }
  expect(onQueryChange).toHaveBeenCalledWith({
    combinator: 'and',
    rules: [
      {
        id: expect.any(String),
        combinator: 'and',
        rules: [
          { id: expect.any(String), combinator: 'and', rules: [] },
          { id: expect.any(String), combinator: 'and', rules: [] },
        ],
      },
      { combinator: 'and', rules: [] },
    ],
  });
});

it('aborts move if dropped on itself', () => {
  const onQueryChange = vi.fn();
  render(
    <QBforDnD
      onQueryChange={onQueryChange}
      query={{ combinator: 'and', rules: [{ combinator: 'and', rules: [] }] }}
    />
  );
  const ruleGroup = screen.getAllByTestId(TestID.ruleGroup)[1];
  simulateDragDrop(
    getHandlerId(ruleGroup, 'drag'),
    getHandlerId(ruleGroup, 'drop'),
    getDndBackend()
  );
  expect(ruleGroup).not.toHaveClass(sc.dndDragging);
  expect(ruleGroup).not.toHaveClass(sc.dndOver);
  expect(onQueryChange).not.toHaveBeenCalled();
});

it('aborts move if source item is first child of this group', () => {
  const onQueryChange = vi.fn();
  render(
    <QBforDnD
      onQueryChange={onQueryChange}
      query={{
        combinator: 'and',
        rules: [{ combinator: 'and', rules: [{ id: 'rg1', combinator: 'and', rules: [] }] }],
      }}
    />
  );
  const ruleGroups = screen.getAllByTestId(TestID.ruleGroup);
  simulateDragDrop(
    getHandlerId(ruleGroups[2], 'drag'),
    getHandlerId(ruleGroups[1], 'drop'),
    getDndBackend()
  );
  expect(onQueryChange).not.toHaveBeenCalled();
});

it('handles drops on combinator between rules', () => {
  const onQueryChange = vi.fn();
  render(
    <QBforDnD
      onQueryChange={onQueryChange}
      showCombinatorsBetweenRules
      query={{
        combinator: 'and',
        rules: [
          {
            combinator: 'and',
            rules: [
              { id: '0', field: 'firstName', operator: '=', value: '0' },
              { id: '1', field: 'firstName', operator: '=', value: '1' },
              { id: '2', field: 'firstName', operator: '=', value: '2' },
            ],
          },
        ],
      }}
    />
  );
  const rules = screen.getAllByTestId(TestID.rule);
  const combinatorEls = screen.getAllByTestId(TestID.inlineCombinator);
  simulateDragDrop(
    getHandlerId(rules[2], 'drag'),
    getHandlerId(combinatorEls[1], 'drop'),
    getDndBackend()
  );
  expect(onQueryChange).not.toHaveBeenCalled();
  simulateDragDrop(
    getHandlerId(rules[2], 'drag'),
    getHandlerId(combinatorEls[0], 'drop'),
    getDndBackend()
  );
  expect(onQueryChange).toHaveBeenCalledWith({
    combinator: 'and',
    rules: [
      {
        combinator: 'and',
        rules: [
          { id: '0', field: 'firstName', operator: '=', value: '0' },
          { id: '2', field: 'firstName', operator: '=', value: '2' },
          { id: '1', field: 'firstName', operator: '=', value: '1' },
        ],
      },
    ],
  });
});

it('handles rule group drops on independent combinators', () => {
  const onQueryChange = vi.fn();
  render(
    <QBforDnDIC
      onQueryChange={onQueryChange}
      defaultQuery={{
        rules: [
          {
            rules: [
              { id: 'Steve', field: 'firstName', operator: '=', value: 'Steve' },
              'and',
              { id: 'Vai', field: 'lastName', operator: '=', value: 'Vai' },
            ],
          },
          'and',
          { rules: [] },
        ],
      }}
    />
  );
  const ruleGroups = screen.getAllByTestId(TestID.ruleGroup);
  const combinatorEls = screen.getAllByTestId(TestID.inlineCombinator);
  simulateDragDrop(
    getHandlerId(ruleGroups[2], 'drag'),
    getHandlerId(combinatorEls[0], 'drop'),
    getDndBackendIC()
  );
  expect(ruleGroups[2]).not.toHaveClass(sc.dndDragging);
  expect(combinatorEls[1]).not.toHaveClass(sc.dndOver);
  expect(onQueryChange).toHaveBeenCalledWith({
    id: expect.any(String),
    rules: [
      {
        id: expect.any(String),
        rules: [
          { id: 'Steve', field: 'firstName', operator: '=', value: 'Steve' },
          'and',
          { id: expect.any(String), rules: [] },
          'and',
          { id: 'Vai', field: 'lastName', operator: '=', value: 'Vai' },
        ],
      },
    ],
  });
});

it('handles rule drops on independent combinators', () => {
  const onQueryChange = vi.fn();
  render(
    <QBforDnDIC
      onQueryChange={onQueryChange}
      defaultQuery={{
        rules: [
          {
            rules: [
              { id: 'Steve', field: 'firstName', operator: '=', value: 'Steve' },
              'and',
              { id: 'Vai', field: 'lastName', operator: '=', value: 'Vai' },
              'and',
              { id: '28', field: 'age', operator: '>', value: 28 },
            ],
          },
        ],
      }}
    />
  );
  const rules = screen.getAllByTestId(TestID.rule);
  const combinatorEls = screen.getAllByTestId(TestID.inlineCombinator);
  simulateDragDrop(
    getHandlerId(rules[2], 'drag'),
    getHandlerId(combinatorEls[0], 'drop'),
    getDndBackendIC()
  );
  expect(onQueryChange).toHaveBeenCalledWith({
    id: expect.any(String),
    rules: [
      {
        id: expect.any(String),
        rules: [
          { id: 'Steve', field: 'firstName', operator: '=', value: 'Steve' },
          'and',
          { id: '28', field: 'age', operator: '>', value: 28 },
          'and',
          { id: 'Vai', field: 'lastName', operator: '=', value: 'Vai' },
        ],
      },
    ],
  });
});

it('prevents drops when locked', () => {
  const onQueryChange = vi.fn();
  render(
    <QBforDnD
      onQueryChange={onQueryChange}
      disabled={[[0]]}
      query={{
        combinator: 'and',
        rules: [
          { combinator: 'and', rules: [] },
          { combinator: 'and', rules: [] },
        ],
      }}
    />
  );
  const ruleGroups = screen.getAllByTestId(TestID.ruleGroup);
  expect(ruleGroups[1]).toHaveClass(sc.disabled);
  simulateDragDrop(
    getHandlerId(ruleGroups[2], 'drag'),
    getHandlerId(ruleGroups[1], 'drop'),
    getDndBackend()
  );
  expect(onQueryChange).not.toHaveBeenCalled();
});

it('respects custom canDrop', () => {
  const onQueryChange = vi.fn();
  const canDrop = vi.fn(() => false);
  render(
    <QBforDnD
      canDrop={canDrop}
      onQueryChange={onQueryChange}
      query={{
        combinator: 'and',
        rules: [
          { combinator: 'and', rules: [] },
          { combinator: 'and', rules: [] },
        ],
      }}
    />
  );
  const ruleGroups = screen.getAllByTestId(TestID.ruleGroup);
  simulateDragDrop(
    getHandlerId(ruleGroups[2], 'drag'),
    getHandlerId(ruleGroups[1], 'drop'),
    getDndBackend()
  );
  expect(canDrop).toHaveBeenCalledWith({
    dragging: { path: [1], combinator: 'and', rules: [], qbId: expect.any(String) },
    hovering: {
      path: [0],
      combinator: 'and',
      rules: [],
      qbId: expect.any(String),
      id: expect.any(String),
    },
  });
  expect(onQueryChange).not.toHaveBeenCalled();
});

it('respects custom canDrop on inline combinators', () => {
  const onQueryChange = vi.fn();
  const canDrop = vi.fn(() => false);
  render(
    <QBforDnD
      canDrop={canDrop}
      onQueryChange={onQueryChange}
      showCombinatorsBetweenRules
      defaultQuery={{
        combinator: 'and',
        rules: [
          { combinator: 'and', rules: [] },
          { combinator: 'and', rules: [] },
          { combinator: 'and', rules: [], not: true },
        ],
      }}
    />
  );
  const ruleGroups = screen.getAllByTestId(TestID.ruleGroup);
  const combinators = screen.getAllByTestId(TestID.inlineCombinator);
  simulateDragDrop(
    getHandlerId(ruleGroups[3], 'drag'),
    getHandlerId(combinators[0], 'drop'),
    getDndBackend()
  );
  expect(canDrop).toHaveBeenCalledWith({
    dragging: {
      path: [2],
      combinator: 'and',
      rules: [],
      not: true,
      qbId: expect.any(String),
      id: expect.any(String),
    },
    hovering: {
      path: [0],
      combinator: 'and',
      rules: [],
      qbId: expect.any(String),
      id: expect.any(String),
    },
  });
  expect(onQueryChange).not.toHaveBeenCalled();
});

it('respects custom canDrop on independent combinators', () => {
  const onQueryChange = vi.fn();
  const canDrop = vi.fn(() => false);
  render(
    <QBforDnDIC
      canDrop={canDrop}
      onQueryChange={onQueryChange}
      defaultQuery={{
        rules: [{ rules: [] }, 'and', { rules: [] }, 'or', { rules: [], not: true }],
      }}
    />
  );
  const ruleGroups = screen.getAllByTestId(TestID.ruleGroup);
  const combinators = screen.getAllByTestId(TestID.inlineCombinator);
  simulateDragDrop(
    getHandlerId(ruleGroups[3], 'drag'),
    getHandlerId(combinators[0], 'drop'),
    getDndBackendIC()
  );
  expect(canDrop).toHaveBeenCalledWith({
    dragging: { path: [4], rules: [], not: true, qbId: expect.any(String), id: expect.any(String) },
    hovering: { path: [0], rules: [], qbId: expect.any(String), id: expect.any(String) },
  });
  expect(onQueryChange).not.toHaveBeenCalled();
});

it('respects updated canDrop function between renders', () => {
  const firstCanDrop = vi.fn(() => false);
  const secondCanDrop = vi.fn(() => false);

  const query = {
    combinator: 'and',
    rules: [
      { combinator: 'and', rules: [] },
      { combinator: 'and', rules: [] },
    ],
  };

  const { rerender } = render(<QBforDnD canDrop={firstCanDrop} query={query} />);

  // First drag attempt - should use firstCanDrop
  const ruleGroups = screen.getAllByTestId(TestID.ruleGroup);
  simulateDragDrop(
    getHandlerId(ruleGroups[2], 'drag'),
    getHandlerId(ruleGroups[1], 'drop'),
    getDndBackend()
  );

  const firstCanDropCallCount = firstCanDrop.mock.calls.length;

  // Rerender with secondCanDrop
  rerender(<QBforDnD canDrop={secondCanDrop} query={query} />);

  // Second drag attempt - should use secondCanDrop
  simulateDragDrop(
    getHandlerId(ruleGroups[2], 'drag'),
    getHandlerId(ruleGroups[1], 'drop'),
    getDndBackend()
  );

  // Verify that only secondCanDrop was called in the second attempt
  expect(firstCanDrop).toHaveBeenCalledTimes(firstCanDropCallCount);
  expect(secondCanDrop).toHaveBeenCalled();
});
