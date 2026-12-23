import type { RuleGroupTypeAny } from './ruleGroupsIC';

/**
 * Options controlling how query changes are recorded for undo/redo.
 *
 * Shared by the `react-querybuilder/history` entry point and the
 * {@link index!QueryManager QueryManager} utility.
 */
export interface QueryHistoryOptions {
  /**
   * Maximum number of undo steps to retain. Older entries are discarded.
   *
   * @default 50
   */
  maxHistory?: number;
  /**
   * Consecutive changes to the same property of the same rule within this many milliseconds
   * are merged into a single undo step, so that (for example) typing a multi-character value
   * produces one history entry rather than one per keystroke.
   *
   * Set to `0` to record every change separately.
   *
   * @default 500
   */
  coalesceMs?: number;
}

/**
 * Undo/redo history for a single query, as managed by {@link recordHistory}, {@link undoHistory},
 * {@link redoHistory}, and {@link clearHistory}.
 */
export interface QueryHistoryState<RG extends RuleGroupTypeAny = RuleGroupTypeAny> {
  /** Previous queries, oldest first. The last element is what {@link undoHistory} restores. */
  past: RG[];
  /** The current query. */
  present: RG;
  /** Undone queries, newest first. The first element is what {@link redoHistory} restores. */
  future: RG[];
  /** Signature of the most recent change, used to decide whether the next one can coalesce. */
  lastSig: string | undefined;
  /** Timestamp of the most recent change, used to decide whether the next one can coalesce. */
  lastAt: number;
}
