import type { QueryHistoryState, RuleGroupType } from '../types';
import { clearHistory, recordHistory, redoHistory, undoHistory } from './queryHistory';
import { add, update } from './queryTools';

const q0: RuleGroupType = {
  id: 'g',
  combinator: 'and',
  rules: [
    { id: 'r1', field: 'f1', operator: '=', value: 'a' },
    { id: 'r2', field: 'f1', operator: '=', value: 'b' },
  ],
};

const initial: QueryHistoryState<RuleGroupType> = Object.freeze({
  past: Object.freeze([]) as never,
  present: q0,
  future: Object.freeze([]) as never,
  lastSig: undefined,
  lastAt: 0,
});

const setValue = (q: RuleGroupType, value: string) => update(q, 'value', value, [0]);
const addRule = (q: RuleGroupType) => add(q, { field: 'f1', operator: '=', value: 'new' }, []);

describe('recordHistory', () => {
  it('records a change without modifying the original', () => {
    const q1 = setValue(q0, 'x');
    const history = recordHistory(initial, q1, 1000);
    expect(history).toEqual({
      past: [q0],
      present: q1,
      future: [],
      lastSig: 'r1:value',
      lastAt: 1000,
    });
    expect(initial.past).toEqual([]);
    expect(history.past[0]).toBe(q0);
  });

  it('returns the same history if the query is already current', () => {
    expect(recordHistory(initial, q0, 1000)).toBe(initial);
  });

  it('only updates `present` if nothing observable changed', () => {
    const copy = { ...q0 };
    const history = recordHistory(initial, copy, 1000);
    expect(history).toEqual(initial);
    expect(history.present).toBe(copy);
  });

  it('coalesces within the window', () => {
    const q1 = setValue(q0, 'x');
    const q2 = setValue(q1, 'xy');
    const first = recordHistory(initial, q1, 1000);
    expect(recordHistory(first, q2, 1100)).toMatchObject({ past: [q0], present: q2, lastAt: 1100 });
    expect(recordHistory(first, q2, 1100, { coalesceMs: 100 }).past).toEqual([q0, q1]);
  });

  it('discards the oldest entry beyond `maxHistory`', () => {
    const q1 = addRule(q0);
    const q2 = addRule(q1);
    const first = recordHistory(initial, q1, 1000, { maxHistory: 1 });
    expect(recordHistory(first, q2, 2000, { maxHistory: 1 }).past).toEqual([q1]);
  });

  it('discards the redo stack', () => {
    const undone = undoHistory(recordHistory(initial, addRule(q0), 1000));
    expect(undone.future).toHaveLength(1);
    expect(recordHistory(undone, addRule(q0), 2000).future).toEqual([]);
  });
});

describe('undoHistory, redoHistory, and clearHistory', () => {
  const q1 = addRule(q0);
  const q2 = addRule(q1);
  const recorded = recordHistory(recordHistory(initial, q1, 1000), q2, 2000);

  it('moves through the stacks', () => {
    const undone = undoHistory(recorded);
    expect(undone).toMatchObject({ past: [q0], present: q1, future: [q2], lastSig: undefined });
    expect(undoHistory(undone)).toMatchObject({ past: [], present: q0, future: [q1, q2] });
    expect(redoHistory(undoHistory(undone))).toEqual(undone);
    expect(redoHistory(undone)).toEqual({ ...recorded, lastSig: undefined });
  });

  it('returns the same history if there is nothing to restore', () => {
    expect(undoHistory(initial)).toBe(initial);
    expect(redoHistory(recorded)).toBe(recorded);
  });

  it('clears the stacks but not the query', () => {
    expect(clearHistory(undoHistory(recorded))).toMatchObject({
      past: [],
      present: q1,
      future: [],
      lastSig: undefined,
    });
  });
});
