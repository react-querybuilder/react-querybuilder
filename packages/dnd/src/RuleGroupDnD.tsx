import * as React from 'react';
import { useContext, useMemo } from 'react';
import type { RuleGroupProps } from 'react-querybuilder';
import { clsx, getParentPath, standardClassnames, TestID } from 'react-querybuilder';
import { DragPreviewContext } from './DragPreviewContext';
import { QueryBuilderDndContext } from './QueryBuilderDndContext';
import { useInsertionTarget } from './useInsertionTarget';

// Only the rendered count matters for detecting a trailing combinator. Passing the
// array would invalidate every sibling group's memoization on each keystroke.
const ParentRuleCount = React.createContext(0);

const DropAfterGroup = ({
  path,
  schema,
  ruleGroup,
}: Pick<RuleGroupProps, 'path' | 'schema' | 'ruleGroup'>) => {
  const { dragPreviewState } = useContext(DragPreviewContext);
  const insertionPath = useMemo(() => [...getParentPath(path), path.at(-1)! + 1], [path]);
  const { dropRef, dropMonitorId, isOver, dropEffect, dropNotAllowed } = useInsertionTarget({
    path: insertionPath,
    schema,
    afterGroup: ruleGroup,
  });
  const sc = schema.suppressStandardClassnames ? undefined : standardClassnames;
  const cc = schema.classNames;
  const showIndicator = isOver && !dragPreviewState;

  return (
    <div
      ref={dropRef}
      aria-hidden="true"
      data-testid={TestID.dropAfterGroup}
      data-dropmonitorid={dropMonitorId}
      className={clsx(
        sc?.dropAfterGroup,
        cc.dropAfterGroup,
        showIndicator && [sc?.dndOver, cc.dndOver],
        showIndicator && dropEffect === 'copy' && [sc?.dndCopy, cc.dndCopy],
        dropNotAllowed && !dragPreviewState && [sc?.dndDropNotAllowed, cc.dndDropNotAllowed]
      )}
    />
  );
};

/**
 * Rule group component for drag-and-drop. Renders the provided rule group component
 * ({@link react-querybuilder!RuleGroup RuleGroup} by default), but forwards the drag-and-drop
 * context so that child rules and groups will render within the appropriate drag-and-drop wrappers.
 *
 * @group Components
 */
export const RuleGroupDnD = (props: RuleGroupProps): React.JSX.Element => {
  const rqbDndContext = useContext(QueryBuilderDndContext);
  const { dragPreviewState } = useContext(DragPreviewContext);

  const {
    adapter,
    canDrop,
    baseControls: { ruleGroup: BaseRuleGroupComponent },
    copyModeModifierKey,
    copyModeAfterHoverMs,
    groupModeModifierKey,
    groupModeAfterHoverMs,
    hideDefaultDragPreview,
    onRuleDrop,
  } = rqbDndContext;

  // When updateWhileDragging is active and this is the root group,
  // swap ruleGroup/rules with the shadow query so the tree re-renders
  // with the dragged item at its preview position.
  const effectiveProps = useMemo(() => {
    if (
      props.path.length === 0 &&
      dragPreviewState &&
      dragPreviewState.qbId === props.schema.qbId
    ) {
      const sq = dragPreviewState.shadowQuery;
      return {
        ...props,
        ruleGroup: sq,
        rules: sq.rules,
      };
    }
    return props;
  }, [props, dragPreviewState]);

  // Hook provided by the context adapter; stable for a given adapter (pluggable-backend pattern).
  // oxlint-disable-next-line hooks
  const dndRefs = adapter!.useRuleGroupDnD({
    disabled: !!effectiveProps.parentDisabled || !!effectiveProps.disabled,
    path: effectiveProps.path,
    schema: effectiveProps.schema,
    actions: effectiveProps.actions,
    ruleGroup: effectiveProps.ruleGroup,
    canDrop,
    copyModeModifierKey: copyModeModifierKey ?? 'alt',
    copyModeAfterHoverMs,
    groupModeModifierKey: groupModeModifierKey ?? 'ctrl',
    groupModeAfterHoverMs,
    hideDefaultDragPreview,
    onRuleDrop,
  });

  // When updateWhileDragging is active, suppress isDragging and isOver
  // indicators — the visual feedback is the item moving in the tree.
  const overriddenDndRefs = dragPreviewState
    ? { ...dndRefs, isDragging: false, isOver: false, dropNotAllowed: false }
    : dndRefs;

  const parentRuleCount = useContext(ParentRuleCount);
  const { path, schema, ruleGroup } = effectiveProps;
  // An existing inline combinator already owns this insertion path and drop ID.
  const hasCombinatorAfter =
    (schema.independentCombinators || schema.showCombinatorsBetweenRules) &&
    path.at(-1)! < parentRuleCount - 1;
  const showDropAfter =
    path.length > 0 &&
    schema.enableDragAndDrop &&
    !effectiveProps.parentDisabled &&
    !hasCombinatorAfter;
  const dropAfter = useMemo(
    () =>
      showDropAfter ? (
        <DropAfterGroup path={path} schema={schema} ruleGroup={ruleGroup} />
      ) : undefined,
    [path, ruleGroup, schema, showDropAfter]
  );

  return (
    <ParentRuleCount.Provider value={ruleGroup.rules.length}>
      <BaseRuleGroupComponent {...effectiveProps} {...overriddenDndRefs} dropAfter={dropAfter} />
    </ParentRuleCount.Provider>
  );
};

/**
 * @group Hooks
 * @deprecated Access via the adapter instead: `adapter.useRuleGroupDnD(params)`.
 */
export { type AdapterUseRuleGroupDnDResult as UseRuleGroupDnDResult } from './adapter';
