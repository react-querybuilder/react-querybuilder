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

  it('trims to a lowered `maxHistory`', () => {
    const q1 = addRule(q0);
    const q2 = addRule(q1);
    const q3 = setValue(q2, 'x');
    const q4 = setValue(q3, 'xy');
    const full = [q1, q2, q3].reduce((h, q, i) => recordHistory(h, q, i * 1000), initial);
    expect(full.past).toEqual([q0, q1, q2]);
    // Separate entry
    expect(recordHistory(full, q4, 9000, { maxHistory: 1 }).past).toEqual([q3]);
    expect(recordHistory(full, q4, 9000, { maxHistory: 0 }).past).toEqual([]);
    // Coalesced
    expect(recordHistory(full, q4, 2100, { maxHistory: 1 }).past).toEqual([q2]);
  });

  it('only coalesces edits to the same rule when rules lack `id`s', () => {
    const rule = { field: 'f1', operator: '=', value: '' };
    const noIDs: RuleGroupType = { combinator: 'and', rules: [rule, { ...rule }] };
    const q1 = update(noIDs, 'value', 'x', [0]);
    const q2 = update(q1, 'value', 'xy', [0]);
    const q3 = update(q2, 'value', 'z', [1]);
    const first = recordHistory({ ...initial, present: noIDs }, q1, 1000);
    const second = recordHistory(first, q2, 1100);
    expect(second.past).toEqual([noIDs]);
    expect(recordHistory(second, q3, 1200).past).toEqual([noIDs, q2]);
  });

  it('does not coalesce edits to a rule whose `id` resembles the path of another', () => {
    const rule = { field: 'f1', operator: '=', value: '' };
    const query: RuleGroupType = { combinator: 'and', rules: [{ ...rule, id: '[1]' }, rule] };
    const q1 = update(query, 'value', 'x', [0]);
    const q2 = update(q1, 'value', 'y', [1]);
    const first = recordHistory({ ...initial, present: query }, q1, 1000);
    expect(recordHistory(first, q2, 1100).past).toEqual([query, q1]);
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
