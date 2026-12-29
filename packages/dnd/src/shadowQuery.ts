import type {
  DndDropTargetType,
  DraggedItem,
  DropEffect,
  Path,
  RuleGroupTypeAny,
} from 'react-querybuilder';
import {
  getCommonAncestorPath,
  getParentPath,
  group,
  isRuleGroupTypeIC,
  move,
} from 'react-querybuilder';
import { resolveTargetPath } from './dndLogic';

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
const isNoOp = (draggedPath: Path, destinationPath: Path, independent: boolean): boolean => {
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

  // The next rule slot also resolves to the source position after removal.
  return destIdx === dragIdx || destIdx === dragIdx + (independent ? 2 : 1);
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

  // Normalize independent combinator slots before checking for a return to
  // the original gap. Moving there again can change the adjacent combinator.
  const previewPath = [...destinationPath];
  const independent = isRuleGroupTypeIC(originalQuery);
  if (independent && previewPath.at(-1)! % 2 === 1) {
    previewPath[previewPath.length - 1] += 1;
  }
  if (!isClone && isNoOp(draggedPath, previewPath, independent)) {
    return renderedQuery === originalQuery
      ? null
      : { shadowQuery: originalQuery, previewPath: draggedPath };
  }

  try {
    const shadowQuery = move(originalQuery, draggedPath, destinationPath, { clone: isClone });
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
