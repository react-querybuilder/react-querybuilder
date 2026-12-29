import type {
  DndDropTargetType,
  DraggedItem,
  DropEffect,
  Path,
  RuleGroupTypeAny,
} from 'react-querybuilder';
import {
  findPath,
  getCommonAncestorPath,
  getParentPath,
  getPathOfID,
  group,
  isRuleGroupTypeIC,
  move,
} from 'react-querybuilder';

/**
 * Computes the destination path for a quadrant-based drag target.
 *
 * - **Rule, upper quadrant**: Insert before the target rule.
 * - **Rule, lower quadrant**: Insert after the target rule.
 * - **RuleGroup header**: Insert as first child of the group (position 0).
 * - **Inline combinator or group edge**: Already an insertion path.
 */
export const computeDestinationFromQuadrant = (
  targetPath: Path,
  targetType: DndDropTargetType,
  quadrant: 'upper' | 'lower'
): Path => {
  if (targetType === 'ruleGroup') {
    // Group header → insert as first child
    return [...targetPath, 0];
  }

  // Rule target
  const parentPath = getParentPath(targetPath);
  const targetIndex = targetPath.at(-1)!;

  if (targetType === 'inlineCombinator' || quadrant === 'upper') {
    // Insert before the target
    return [...parentPath, targetIndex];
  }
  // Insert after the target
  return [...parentPath, targetIndex + 1];
};

/**
 * Checks whether the dragged item is already at the computed destination,
 * meaning no visual change would occur.
 */
const isNoOp = (draggedPath: Path, destinationPath: Path): boolean => {
  if (draggedPath.length !== destinationPath.length) return false;

  const parentDragged = getParentPath(draggedPath);
  const parentDest = getParentPath(destinationPath);

  // Different parents → not a no-op
  // v8 ignore next -- unreachable: paths of equal length always have equal-length parents
  if (parentDragged.length !== parentDest.length) return false;
  for (let i = 0; i < parentDragged.length; i++) {
    if (parentDragged[i] !== parentDest[i]) return false;
  }

  const dragIdx = draggedPath.at(-1)!;
  const destIdx = destinationPath.at(-1)!;

  // Moving to same position or position+1 (which resolves to same after removal)
  return destIdx === dragIdx || destIdx === dragIdx + 1;
};

// Hover paths come from the rendered preview, but each move starts from the
// original query. An insertion gap belongs to the sibling immediately before it.
const resolveTargetPath = (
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

/**
 * Computes a shadow query given the current drag state and target position.
 *
 * Uses the existing `move()` and `group()` utilities from `@react-querybuilder/core`
 * to produce an immutable preview of the query with the dragged item at its
 * prospective position.
 *
 * @returns The shadow query and the path where the dragged item now lives,
 *          or `null` if the move would be a no-op.
 */
export const computeShadowQuery = ({
  originalQuery,
  renderedQuery = originalQuery,
  // draggedItem,
  draggedPath,
  targetPath: renderedPath,
  targetType,
  quadrant,
  dropEffect,
  groupItems,
}: {
  originalQuery: RuleGroupTypeAny;
  /** The query that supplied the current hover target. */
  renderedQuery?: RuleGroupTypeAny;
  draggedItem: DraggedItem;
  draggedPath: Path;
  targetPath: Path;
  targetType: DndDropTargetType;
  quadrant: 'upper' | 'lower';
  dropEffect: DropEffect;
  groupItems: boolean;
}): { shadowQuery: RuleGroupTypeAny; previewPath: Path } | null => {
  const targetPath = resolveTargetPath(originalQuery, renderedQuery, renderedPath, targetType);
  if (!targetPath) return null;
  const destinationPath = computeDestinationFromQuadrant(targetPath, targetType, quadrant);
  const isClone = dropEffect === 'copy';

  if (groupItems && targetType !== 'inlineCombinator') {
    // Group mode: create a new group containing both items
    try {
      const shadowQuery = group(originalQuery, draggedPath, targetPath, { clone: isClone });
      // After grouping, the dragged item is inside the new group.
      // The new group is at targetPath, and the source item is at index 0 or 1
      // depending on relative positions. For preview purposes, use targetPath.
      return { shadowQuery, previewPath: targetPath };
    } catch {
      // v8 ignore next
      return null;
    }
  }

  // Normal move/copy
  if (!isClone && isNoOp(draggedPath, destinationPath)) {
    return null;
  }

  try {
    const shadowQuery = move(originalQuery, draggedPath, destinationPath, { clone: isClone });
    // Match moveInPlace: an independent combinator points to the next rule slot.
    const previewPath = [...destinationPath];
    const independent = isRuleGroupTypeIC(originalQuery);
    if (independent && previewPath.at(-1)! % 2 === 1) {
      previewPath[previewPath.length - 1] += 1;
    }

    // Removing a sibling can shift the destination itself or one of its ancestors.
    const depth = getCommonAncestorPath(draggedPath, destinationPath).length;
    if (!isClone && draggedPath.length === depth + 1 && draggedPath[depth] < previewPath[depth]) {
      previewPath[depth] -= independent ? 2 : 1;
    }
    return { shadowQuery, previewPath };
  } catch {
    // v8 ignore next
    return null;
  }
};
