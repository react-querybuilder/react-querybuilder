import type { Classname, Path } from './basic';
import type { RuleGroupType, RuleType } from './ruleGroups';
import type { RuleGroupTypeAny } from './ruleGroupsIC';
import type { RequiredDeep } from './typeUtils';

/**
 * Base interface for all rule subcomponents.
 *
 * @group Props
 */
export interface CommonRuleSubComponentProps {
  rule: RuleType;
}

/**
 * Classnames applied to each component.
 *
 * @group Props
 */
export interface Classnames {
  /**
   * Classnames applied to the root `<div>` element.
   */
  queryBuilder: Classname;
  /**
   * Classnames applied to the `<div>` containing the RuleGroup.
   */
  ruleGroup: Classname;
  /**
   * Classnames applied to the `<div>` containing the RuleGroup header controls.
   */
  header: Classname;
  /**
   * Classnames applied to the `<div>` containing the RuleGroup child rules/groups.
   */
  body: Classname;
  /**
   * Classnames applied to the `<select>` control for combinators.
   */
  combinators: Classname;
  /**
   * Classnames applied to the `<button>` to add a Rule.
   */
  addRule: Classname;
  /**
   * Classnames applied to the `<button>` to add a RuleGroup.
   */
  addGroup: Classname;
  /**
   * Classnames applied to the `<button>` to clone a Rule.
   */
  cloneRule: Classname;
  /**
   * Classnames applied to the `<button>` to clone a RuleGroup.
   */
  cloneGroup: Classname;
  /**
   * Classnames applied to the `<button>` to ungroup a RuleGroup.
   */
  ungroup: Classname;
  /**
   * Classnames applied to the `<button>` to remove a RuleGroup.
   */
  removeGroup: Classname;
  /**
   * Classnames applied to the `<div>` containing the Rule.
   */
  rule: Classname;
  /**
   * Classnames applied to the `<select>` control for fields.
   */
  fields: Classname;
  /**
   * Classnames applied to the `<select>` control for match modes.
   */
  matchMode: Classname;
  /**
   * Classnames applied to the `<input>` for match thresholds.
   */
  matchThreshold: Classname;
  /**
   * Classnames applied to the `<select>` control for operators.
   */
  operators: Classname;
  /**
   * Classnames applied to the `<input>` for the rule value.
   */
  value: Classname;
  /**
   * Classnames applied to the `<button>` to remove a Rule.
   */
  removeRule: Classname;
  /**
   * Classnames applied to the `<label>` on the "not" toggle.
   */
  notToggle: Classname;
  /**
   * Classnames applied to the `<span>` handle for dragging rules/groups.
   */
  shiftActions: Classname;
  /**
   * Classname(s) to be applied to the undo/redo actions container.
   */
  undoRedoActions: Classname;
  /**
   * Classname(s) to be applied to the "undo" button.
   */
  undoAction: Classname;
  /**
   * Classname(s) to be applied to the "redo" button.
   */
  redoAction: Classname;
  /**
   * Classnames applied to the `<span>` handle for dragging rules/groups.
   */
  dragHandle: Classname;
  /**
   * Classnames applied to the `<button>` to lock/disable a Rule.
   */
  lockRule: Classname;
  /**
   * Classnames applied to the `<button>` to lock/disable a RuleGroup.
   */
  lockGroup: Classname;
  /**
   * Classnames applied to the `<button>` to mute a Rule.
   */
  muteRule: Classname;
  /**
   * Classnames applied to the `<button>` to mute a RuleGroup.
   */
  muteGroup: Classname;
  /**
   * Classnames applied to the `<select>` control for value sources.
   */
  valueSource: Classname;
  /**
   * Classnames applied to all action elements.
   */
  actionElement: Classname;
  /**
   * Classnames applied to all select elements.
   */
  valueSelector: Classname;
  /**
   * Classname(s) applied to inline combinator elements.
   */
  betweenRules: Classname;
  /** Bottom-edge drop target for inserting a sibling after a nested group. */
  dropAfterGroup?: Classname;
  /**
   * Classname(s) applied to valid rules and groups.
   */
  valid: Classname;
  /**
   * Classname(s) applied to invalid rules and groups.
   */
  invalid: Classname;
  /**
   * Classname(s) applied to rules and groups while being dragged.
   */
  dndDragging: Classname;
  /**
   * Classname(s) applied to rules and groups hovered over by a dragged element.
   */
  dndOver: Classname;
  /**
   * Classname(s) applied to rules and groups hovered over by a dragged element
   * when the drop effect is "copy" (modifier key is pressed).
   */
  dndCopy: Classname;
  /**
   * Classname(s) applied to rules and groups hovered over by a dragged element
   * when the Ctrl key is pressed, indicating the items will form a new group.
   */
  dndGroup: Classname;
  /**
   * Classname(s) applied to rules and groups that cannot accept a drop from
   * the dragged element hovering over it.
   */
  dndDropNotAllowed: Classname;
  /**
   * Classname(s) applied to a rule or group at its prospective position
   * during an active drag when `updateWhileDragging` is enabled.
   */
  dndPreviewPosition: Classname;
  /**
   * Classname(s) applied to a dragged rule or group at its original position
   * to hide it when `updateWhileDragging` is enabled.
   */
  dndHidden: Classname;
  /**
   * Classname(s) applied to disabled elements.
   */
  disabled: Classname;
  /**
   * Classname(s) applied to muted elements.
   */
  muted: Classname;
  /**
   * Classname(s) applied to each element in a series of value editors.
   */
  valueListItem: Classname;
  /**
   * Not applied, but see CSS styles.
   */
  branches: Classname;
  /**
   * Classname(s) applied to rules that render a subquery.
   */
  hasSubQuery: Classname;
  /**
   * Classname(s) applied to async components in their "loading" state.
   */
  loading: Classname;
  /**
   * Classname(s) applied to value editors for relative date/time values.
   */
  valueDateTimeRelative: Classname;
}

/**
 * Placeholder strings for option lists.
 *
 * @group Props
 */
export interface Placeholder {
  /**
   * Value for the placeholder field option if autoSelectField is false,
   * or the placeholder operator option if autoSelectOperator is false.
   */
  placeholderName?: string;
  /**
   * Label for the placeholder field option if autoSelectField is false,
   * or the placeholder operator option if autoSelectOperator is false.
   */
  placeholderLabel?: string;
  /**
   * Label for the placeholder field optgroup if autoSelectField is false,
   * or the placeholder operator optgroup if autoSelectOperator is false.
   */
  placeholderGroupLabel?: string;
}

/**
 * A translation for a component with `title` only.
 *
 * @group Props
 */
export interface BaseTranslation {
  title?: string;
}
/**
 * A translation for a component with `title` and `label`.
 *
 * @group Props
 */
export interface BaseTranslationWithLabel<LabelType = string> extends BaseTranslation {
  label?: LabelType;
}
/**
 * A translation for a component with `title` and a placeholder.
 *
 * @group Props
 */
export interface BaseTranslationWithPlaceholders extends BaseTranslation, Placeholder {}
/**
 * The shape of the `translations` prop.
 *
 * @group Props
 */
export interface BaseTranslations<LabelType = string> {
  fields: BaseTranslationWithPlaceholders;
  operators: BaseTranslationWithPlaceholders;
  values: BaseTranslationWithPlaceholders;
  matchMode: BaseTranslation;
  matchThreshold: BaseTranslation & { placeholderName?: string };
  value: BaseTranslation;
  removeRule: BaseTranslationWithLabel<LabelType>;
  removeGroup: BaseTranslationWithLabel<LabelType>;
  addRule: BaseTranslationWithLabel<LabelType>;
  addGroup: BaseTranslationWithLabel<LabelType>;
  combinators: BaseTranslation;
  notToggle: BaseTranslationWithLabel<LabelType>;
  cloneRule: BaseTranslationWithLabel<LabelType>;
  cloneRuleGroup: BaseTranslationWithLabel<LabelType>;
  ungroupRuleGroup: BaseTranslationWithLabel<LabelType>;
  shiftActionUp: BaseTranslationWithLabel<LabelType>;
  shiftActionDown: BaseTranslationWithLabel<LabelType>;
  undo: BaseTranslationWithLabel<LabelType>;
  redo: BaseTranslationWithLabel<LabelType>;
  dragHandle: BaseTranslationWithLabel<LabelType>;
  lockRule: BaseTranslationWithLabel<LabelType>;
  lockGroup: BaseTranslationWithLabel<LabelType>;
  lockRuleDisabled: BaseTranslationWithLabel<LabelType>;
  lockGroupDisabled: BaseTranslationWithLabel<LabelType>;
  muteRule: BaseTranslationWithLabel<LabelType>;
  muteGroup: BaseTranslationWithLabel<LabelType>;
  unmuteRule: BaseTranslationWithLabel<LabelType>;
  unmuteGroup: BaseTranslationWithLabel<LabelType>;
  valueSourceSelector: BaseTranslation;
}
/**
 * The full `translations` interface with all properties required.
 *
 * @group Props
 */
export type BaseTranslationsFull<LabelType = string> = RequiredDeep<BaseTranslations<LabelType>>;

/**
 * Functions included in the `actions` prop passed to every subcomponent.
 *
 * @group Props
 */
/* oxlint-disable typescript/no-explicit-any */
export interface QueryActions {
  onGroupAdd(group: RuleGroupTypeAny, parentPath: Path, context?: any): void;
  onGroupRemove(path: Path): void;
  onPropChange(
    prop: Exclude<keyof RuleType | keyof RuleGroupType, 'id' | 'path'>,
    value: any,
    path: Path,
    context?: any
  ): void;
  onRuleAdd(rule: RuleType, parentPath: Path, context?: any): void;
  onRuleRemove(path: Path): void;
  moveRule(oldPath: Path, newPath: Path | 'up' | 'down', clone?: boolean, context?: any): void;
  groupRule(sourcePath: Path, targetPath: Path, clone?: boolean, context?: any): void;
  ungroupRuleGroup(path: Path, context?: any): void;
}
/* oxlint-enable typescript/no-explicit-any */

export interface QueryBuilderFlags {
  /**
   * Set to `false` to avoid calling the `onQueryChange` callback
   * when the component mounts.
   *
   * @default true
   */
  enableMountQueryChange?: boolean;
  /**
   * By default, when the last `QueryBuilder` component using a given `qbId` unmounts, its
   * query is removed from the internal Redux store. Set this to `true` to retain the query
   * state after unmount, which allows a subsequent `QueryBuilder` with the same `qbId` to
   * pick up where the previous one left off.
   *
   * Only meaningful in conjunction with an explicit `qbId` prop, since automatically generated
   * `qbId`s are never reused.
   *
   * @default false
   */
  preserveQueryStateOnUnmount?: boolean;
  /**
   * Enables drag-and-drop features.
   *
   * @default false
   */
  enableDragAndDrop?: boolean;
  /**
   * Enables debug logging for query builders (and React DnD when applicable).
   *
   * @default false
   */
  debugMode?: boolean;
  /**
   * Show group combinator selectors in the body of the group, between each child rule/group,
   * instead of in the group header.
   *
   * @default false
   */
  showCombinatorsBetweenRules?: boolean;
  /**
   * Show the "not" (aka inversion) toggle for rule groups.
   *
   * @default false
   */
  showNotToggle?: boolean;
  /**
   * Show the "Shift up"/"Shift down" actions.
   *
   * @default false
   */
  showShiftActions?: boolean;
  /**
   * Show the "Undo"/"Redo" actions in the header of the outermost group.
   *
   * Requires the `QueryBuilderHistory` component from `react-querybuilder/history`, which
   * provides the controls and records the history they navigate. Defaults to `true` when a
   * `QueryBuilderHistory` ancestor is present (pass `false` explicitly to opt out).
   *
   * @default false
   */
  showUndoRedo?: boolean;
  /**
   * Show the "Clone rule" and "Clone group" buttons.
   *
   * @default false
   */
  showCloneButtons?: boolean;
  /**
   * Show the "Ungroup" button on each non-root group, which replaces the group with its
   * own rules in the parent group.
   *
   * @default false
   */
  showUngroupButtons?: boolean;
  /**
   * Show the "Lock rule" and "Lock group" buttons.
   *
   * @default false
   */
  showLockButtons?: boolean;
  /**
   * Show the "Mute rule" and "Mute group" buttons.
   *
   * @default false
   */
  showMuteButtons?: boolean;
  /**
   * Reset the `operator` and `value` when the `field` changes.
   *
   * @default true
   */
  resetOnFieldChange?: boolean;
  /**
   * Reset the `value` when the `operator` changes.
   *
   * @default false
   */
  resetOnOperatorChange?: boolean;
  /**
   * Select the first field in the array automatically.
   *
   * @default true
   */
  autoSelectField?: boolean;
  /**
   * Select the first operator in the array automatically.
   *
   * @default true
   */
  autoSelectOperator?: boolean;
  /**
   * Select the first value in the array automatically. Only applicable when the value editor renders a select list.
   *
   * @default false
   */
  autoSelectValue?: boolean;
  /**
   * Adds a new default rule automatically to each new group.
   *
   * @default false
   */
  addRuleToNewGroups?: boolean;
  /**
   * Store list-type values as native arrays instead of comma-separated strings.
   *
   * @default false
   */
  listsAsArrays?: boolean;
  /**
   * Prevent _any_ assignment of standard classes to elements. This includes conditional
   * and event-based classes for validation, drag-and-drop, etc.
   *
   * @default false
   */
  suppressStandardClassnames?: boolean;
}
