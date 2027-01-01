import type {
  DndDropTargetType,
  DraggedItem,
  DropEffect,
  DropResult,
  Path,
  QueryActions,
  RuleGroupTypeAny,
  RuleType,
  Schema,
} from 'react-querybuilder';
import {
  add,
  findPath,
  getParentPath,
  getPathOfID,
  group,
  insert,
  isAncestor,
  pathsAreEqual,
} from 'react-querybuilder';
import type { DndAdapterInlineCombinatorDnDParams } from './adapter';
import { isHotkeyPressed } from './isHotkeyPressed';
import type { CustomCanDropParams, DragPreviewState, OnRuleDropCallback } from './types';

// A group edge already knows its anchor without subscribing to all the siblings.
export const getInsertionAnchor = ({
  afterGroup,
  rules,
  path,
}: DndAdapterInlineCombinatorDnDParams): RuleType | RuleGroupTypeAny =>
  afterGroup ?? (rules?.[path.at(-1)! - 1] as RuleType | RuleGroupTypeAny);

// Hover paths come from the rendered preview, but each move starts from the
// original query. An insertion gap belongs to the sibling immediately before it.
export const resolveTargetPath = (
  original: RuleGroupTypeAny,
  rendered: RuleGroupTypeAny,
  path: Path,
  type: DndDropTargetType
): Path | null => {
  if (original === rendered) return path;
  const after = type === 'inlineCombinator' && path.at(-1)! > 0;
  const anchor = after ? [...getParentPath(path), path.at(-1)! - 1] : path;
  const id = findPath(anchor, rendered)?.id;
  if (!id || findPath(anchor, original)?.id === id) return path;

  const originalAnchor = getPathOfID(id, original);
  // New copies and groups exist only in the preview.
  if (!originalAnchor) return null;
  return after ? [...getParentPath(originalAnchor), originalAnchor.at(-1)! + 1] : originalAnchor;
};

type ValidationPreview = Pick<DragPreviewState, 'originalQuery' | 'shadowQuery' | 'qbId'>;

// A drop at the source gap is only a no-op until another preview has moved the item.
const hasChangedPreview = (preview?: ValidationPreview | null) =>
  preview?.shadowQuery !== preview?.originalQuery;

// Preview paths and the original drag source must belong to the same builder.
// Standard drops may still transfer items across builders.
export const isPreviewTarget = (preview: ValidationPreview, targetQbId: unknown): boolean =>
  targetQbId === undefined || targetQbId === preview.qbId;

export const getTargetId = (qbId: string, type: DndDropTargetType, path: Path): string =>
  `${type}-${qbId}-${path.join('_')}`;

/**
 * Identifies a hover target for the hover timers. Preview targets are identified by their
 * original path, since the rendered path can change under a stationary pointer. Returns
 * `null` for items that exist only in the preview.
 */
export const getHoverTargetId = (
  preview: ValidationPreview | null,
  qbId: string,
  type: DndDropTargetType,
  path: Path
): string | null => {
  if (!preview || !isPreviewTarget(preview, qbId)) return getTargetId(qbId, type, path);
  const resolved = resolveTargetPath(preview.originalQuery, preview.shadowQuery, path, type);
  return resolved && getTargetId(preview.qbId, type, resolved);
};

const validationPath = (
  preview: ValidationPreview | null | undefined,
  qbId: string,
  path: Path,
  type: DndDropTargetType
) => {
  if (!preview) return path;
  if (!isPreviewTarget(preview, qbId)) return null;
  return resolveTargetPath(preview.originalQuery, preview.shadowQuery, path, type);
};

const getHoveringItemPath = (type: DndDropTargetType, path: Path): Path =>
  type === 'inlineCombinator' ? [...getParentPath(path), path.at(-1)! - 1] : path;

// `path` refers to the original query, so the contents must too. The rendered item may
// already include (or be missing) the dragged item.
const getHovering = (
  preview: ValidationPreview | null | undefined,
  qbId: string,
  path: Path,
  type: DndDropTargetType,
  renderedItem: RuleType | RuleGroupTypeAny
): CustomCanDropParams['hovering'] => {
  const original = preview && findPath(getHoveringItemPath(type, path), preview.originalQuery);
  return { ...(original ?? renderedItem), path, qbId } as CustomCanDropParams['hovering'];
};

// #region canDrop validators

/**
 * Determines whether a drag item can be dropped on a rule target.
 */
export const canDropOnRule = ({
  dragging,
  path: renderedPath,
  dragPreviewState,
  schema,
  canDrop,
  groupModeModifierKey,
  disabled,
  rule,
}: {
  dragging: DraggedItem;
  path: Path;
  dragPreviewState?: ValidationPreview | null;
  // oxlint-disable-next-line typescript/no-explicit-any
  schema: Schema<any, any>;
  canDrop?: (params: CustomCanDropParams) => boolean;
  groupModeModifierKey: string;
  disabled: boolean;
  rule: RuleType;
}): boolean => {
  const path = validationPath(dragPreviewState, schema.qbId, renderedPath, 'rule');
  if (!path) return false;

  if (
    (isHotkeyPressed(groupModeModifierKey) && disabled) ||
    (dragging &&
      typeof canDrop === 'function' &&
      !canDrop({
        dragging,
        hovering: getHovering(dragPreviewState, schema.qbId, path, 'rule', rule),
      }))
  ) {
    return false;
  }

  if (schema.qbId !== dragging.qbId) return true;

  const parentHoverPath = getParentPath(path);
  const parentItemPath = getParentPath(dragging.path);
  const hoverIndex = path.at(-1);
  const itemIndex = dragging.path.at(-1)!;

  // Disallow drop if...
  // prettier-ignore
  return !(
    // 1) item is ancestor of drop target, OR
    isAncestor(dragging.path, path) ||
    // 2) item is hovered over itself, OR
    (pathsAreEqual(path, dragging.path)) ||
    // 3) dropping after the previous rule would leave the item in place
    (!hasChangedPreview(dragPreviewState) && !isHotkeyPressed(groupModeModifierKey) &&
      pathsAreEqual(parentHoverPath, parentItemPath) &&
      (hoverIndex === itemIndex - 1 ||
        (schema.independentCombinators && hoverIndex === itemIndex - 2)))
  );
};

/**
 * Determines whether a drag item can be dropped on a rule group target.
 */
export const canDropOnRuleGroup = ({
  dragging,
  path: renderedPath,
  dragPreviewState,
  schema,
  canDrop,
  disabled,
  ruleGroup,
}: {
  dragging: DraggedItem;
  path: Path;
  dragPreviewState?: ValidationPreview | null;
  // oxlint-disable-next-line typescript/no-explicit-any
  schema: Schema<any, any>;
  canDrop?: (params: CustomCanDropParams) => boolean;
  disabled: boolean;
  ruleGroup: RuleGroupTypeAny;
}): boolean => {
  const path = validationPath(dragPreviewState, schema.qbId, renderedPath, 'ruleGroup');
  if (!path) return false;

  if (
    disabled ||
    (dragging &&
      typeof canDrop === 'function' &&
      !canDrop({
        dragging,
        hovering: getHovering(dragPreviewState, schema.qbId, path, 'ruleGroup', ruleGroup),
      }))
  ) {
    return false;
  }

  if (schema.qbId !== dragging.qbId) return true;

  const parentItemPath = getParentPath(dragging.path);
  const itemIndex = dragging.path.at(-1);
  // Disallow drop if...
  // prettier-ignore
  return !(
    // 1) item is ancestor of drop target, OR
    isAncestor(dragging.path, path) ||
    // 2) dropping at the parent header would leave the first child in place, OR
    (!hasChangedPreview(dragPreviewState) && pathsAreEqual(path, parentItemPath) && itemIndex === 0) ||
    // 3) the group is dropped on itself
    pathsAreEqual(path, dragging.path)
  );
};

/**
 * Determines whether a drag item can be dropped on an inline combinator target.
 */
export const canDropOnInlineCombinator = ({
  dragging,
  path: renderedPath,
  dragPreviewState,
  schema,
  canDrop,
  groupModeModifierKey,
  hoveringItem,
}: {
  dragging: DraggedItem;
  path: Path;
  dragPreviewState?: ValidationPreview | null;
  // oxlint-disable-next-line typescript/no-explicit-any
  schema: Schema<any, any>;
  canDrop?: (params: CustomCanDropParams) => boolean;
  groupModeModifierKey: string;
  hoveringItem: RuleType | RuleGroupTypeAny;
}): boolean => {
  const path = validationPath(dragPreviewState, schema.qbId, renderedPath, 'inlineCombinator');
  if (!path) return false;

  const { path: itemPath } = dragging;
  if (
    isHotkeyPressed(groupModeModifierKey) ||
    (dragging &&
      typeof canDrop === 'function' &&
      !canDrop({
        dragging,
        hovering: getHovering(
          dragPreviewState,
          schema.qbId,
          path,
          'inlineCombinator',
          hoveringItem
        ),
      }))
  ) {
    return false;
  }
  if (schema.qbId !== dragging.qbId) return true;
  const parentHoverPath = getParentPath(path);
  const parentItemPath = getParentPath(itemPath);
  const hoverIndex = path.at(-1)!;
  const itemIndex = itemPath.at(-1)!;

  // Returning to the original insertion gap undoes an earlier preview.
  if (
    hasChangedPreview(dragPreviewState) &&
    pathsAreEqual(parentHoverPath, parentItemPath) &&
    hoverIndex === itemIndex - (schema.independentCombinators ? 1 : 0)
  )
    return true;

  // Disallow drop if...
  // prettier-ignore
  return !(
    // 1) the item is an ancestor of the drop target,
    isAncestor(itemPath, path) ||
    // 2) the item is hovered over itself (which should never
    // happen since combinators don't have drag handles),
    pathsAreEqual(itemPath, path) ||
    (pathsAreEqual(parentHoverPath, parentItemPath) && hoverIndex - 1 === itemIndex) ||
    // 3) independentCombinators is true and the drop target is just above the hovering item
    (schema.independentCombinators &&
      pathsAreEqual(parentHoverPath, parentItemPath) &&
      hoverIndex === itemIndex - 1)
  );
};

/**
 * Determines whether the custom `canDrop` rejects a live preview release target. The dragged
 * item and its descendants are exempt, since releasing there accepts the visible preview.
 */
export const isDropVetoed = ({
  dragging,
  type,
  path: renderedPath,
  dragPreviewState,
  schema,
  canDrop,
  hoveringItem,
}: {
  dragging: DraggedItem;
  type: DndDropTargetType;
  path: Path;
  dragPreviewState: ValidationPreview | null;
  // oxlint-disable-next-line typescript/no-explicit-any
  schema: Schema<any, any>;
  canDrop?: (params: CustomCanDropParams) => boolean;
  hoveringItem: RuleType | RuleGroupTypeAny;
}): boolean => {
  if (typeof canDrop !== 'function') return false;
  const path = validationPath(dragPreviewState, schema.qbId, renderedPath, type);
  if (!path) return false;
  const itemPath = getHoveringItemPath(type, path);
  if (pathsAreEqual(itemPath, dragging.path) || isAncestor(dragging.path, itemPath)) return false;
  return !canDrop({
    dragging,
    hovering: getHovering(dragPreviewState, schema.qbId, path, type, hoveringItem),
  });
};

// #endregion

// #region Drop result builders

/**
 * Builds a {@link DropResult} for a given target.
 */
export const buildDropResult = ({
  type,
  path,
  schema,
  copyModeModifierKey,
  groupModeModifierKey,
  copyModeOverride,
  groupModeOverride,
}: {
  type: DndDropTargetType;
  path: Path;
  // oxlint-disable-next-line typescript/no-explicit-any
  schema: Schema<any, any>;
  copyModeModifierKey: string;
  groupModeModifierKey: string;
  copyModeOverride?: boolean;
  groupModeOverride?: boolean;
}): DropResult => {
  const { qbId, getQuery, dispatchQuery } = schema;
  return {
    type,
    path,
    qbId,
    getQuery,
    dispatchQuery,
    groupItems: groupModeOverride || isHotkeyPressed(groupModeModifierKey),
    dropEffect: copyModeOverride || isHotkeyPressed(copyModeModifierKey) ? 'copy' : 'move',
  };
};

/**
 * Collects the current drop state from modifier keys.
 */
export const collectDropState = (
  copyModeModifierKey: string,
  groupModeModifierKey: string,
  copyModeOverride?: boolean,
  groupModeOverride?: boolean
): { dropEffect: DropEffect; groupItems: boolean } => ({
  dropEffect: copyModeOverride || isHotkeyPressed(copyModeModifierKey) ? 'copy' : 'move',
  groupItems: groupModeOverride || isHotkeyPressed(groupModeModifierKey),
});

// #endregion

// #region Drop handling

/**
 * Computes the destination path for a drop operation based on the drop target
 * type and whether grouping mode is active.
 */
export const getDestinationPath = (dropResult: DropResult, groupItems: boolean): Path => {
  const parentHoverPath = getParentPath(dropResult.path);
  const hoverIndex = dropResult.path.at(-1)!;

  if (groupItems) {
    return dropResult.path;
  }
  if (dropResult.type === 'ruleGroup') {
    return [...dropResult.path, 0];
  }
  if (dropResult.type === 'inlineCombinator') {
    return [...parentHoverPath, hoverIndex];
  }
  // rule
  return [...parentHoverPath, hoverIndex + 1];
};

/**
 * Handles the actual query mutation when a drop completes.
 * Supports move, copy, group, and cross-query-builder operations.
 */
export const handleDrop = ({
  item,
  dropResult,
  schema,
  actions,
  copyModeModifierKey,
  groupModeModifierKey,
  copyModeOverride,
  groupModeOverride,
  onRuleDrop,
}: {
  item: DraggedItem;
  dropResult: DropResult | null;
  // oxlint-disable-next-line typescript/no-explicit-any
  schema: Schema<any, any>;
  actions: QueryActions;
  copyModeModifierKey: string;
  groupModeModifierKey: string;
  copyModeOverride?: boolean;
  groupModeOverride?: boolean;
  onRuleDrop?: OnRuleDropCallback;
}): void => {
  if (!dropResult) return;

  const dropEffect = copyModeOverride || isHotkeyPressed(copyModeModifierKey) ? 'copy' : 'move';
  // An inline combinator is an insertion point, not an item to group with, even if a
  // hover timer fired.
  const groupItems =
    dropResult.type !== 'inlineCombinator' &&
    (groupModeOverride || isHotkeyPressed(groupModeModifierKey));
  const destinationPath = getDestinationPath(dropResult, groupItems);
  const isCrossBuilder = schema.qbId !== dropResult.qbId;

  if (!isCrossBuilder) {
    if (groupItems) {
      actions.groupRule(item.path, destinationPath, dropEffect === 'copy');
    } else {
      actions.moveRule(item.path, destinationPath, dropEffect === 'copy');
    }
  } else {
    const otherBuilderQuery = dropResult.getQuery();
    // v8 ignore else
    if (otherBuilderQuery) {
      if (groupItems) {
        dropResult.dispatchQuery(
          group(
            add(otherBuilderQuery, item, []),
            [otherBuilderQuery.rules.length],
            destinationPath,
            { clone: false }
          )
        );
      } else {
        dropResult.dispatchQuery(insert(otherBuilderQuery, item, destinationPath));
      }
      // v8 ignore else
      if (dropEffect !== 'copy') {
        actions.onRuleRemove(item.path);
      }
    }
  }

  onRuleDrop?.({
    draggedItem: item,
    sourceQbId: schema.qbId,
    targetQbId: dropResult.qbId,
    sourcePath: item.path,
    targetPath: destinationPath,
    dropEffect,
    groupItems,
    isCrossBuilder,
  });
};

/**
 * Creates the drag item from the current path and schema, used by
 * drag-start callbacks.
 */
export const getDragItem = (
  path: Path,
  // oxlint-disable-next-line typescript/no-explicit-any
  schema: Schema<any, any>
): DraggedItem => ({
  ...findPath(path, schema.getQuery())!,
  path,
  qbId: schema.qbId,
});

// #endregion
