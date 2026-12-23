import type { ValidationMap } from '../types';
import { validationMapsAreEqual } from './validationMapsAreEqual';

const reason = { code: 1 };

class Result {
  #valid: boolean;
  constructor(valid: boolean) {
    this.#valid = valid;
  }
  get valid() {
    return this.#valid;
  }
}

it.each<[string, ValidationMap, ValidationMap]>([
  ['empty maps', {}, {}],
  ['booleans', { a: true, b: false }, { b: false, a: true }],
  ['results without reasons', { a: { valid: true } }, { a: { valid: true } }],
  [
    'results with reasons',
    { a: { valid: false, reasons: ['x', reason] } },
    { a: { valid: false, reasons: ['x', reason] } },
  ],
])('is true for equal %s', (_, a, b) => {
  expect(validationMapsAreEqual(a, b)).toBe(true);
  expect(validationMapsAreEqual(a, a)).toBe(true);
});

it.each<[string, ValidationMap, ValidationMap]>([
  ['key count', { a: true }, { a: true, b: true }],
  ['keys', { a: true }, { b: true }],
  ['booleans', { a: true }, { a: false }],
  ['result types', { a: true }, { a: { valid: true } }],
  ['validity', { a: { valid: true } }, { a: { valid: false } }],
  ['inherited validity', { a: new Result(true) }, { a: new Result(false) }],
  [
    'reasons length',
    { a: { valid: false, reasons: [] } },
    { a: { valid: false, reasons: Array.from({ length: 1 }) } },
  ],
  [
    'sparse reasons length',
    { a: { valid: false, reasons: [] } },
    { a: { valid: false, reasons: new Array(1) } },
  ],
  ['empty and absent reasons', { a: { valid: false } }, { a: { valid: false, reasons: [] } }],
  ['presence of reasons', { a: { valid: false } }, { a: { valid: false, reasons: ['x'] } }],
  ['reasons', { a: { valid: false, reasons: ['x'] } }, { a: { valid: false, reasons: ['y'] } }],
  [
    'reason identity',
    { a: { valid: false, reasons: [{ code: 1 }] } },
    { a: { valid: false, reasons: [{ code: 1 }] } },
  ],
  [
    'additional properties',
    { a: { valid: false, message: 'x' } as never },
    { a: { valid: false, message: 'y' } as never },
  ],
])('is false for different %s', (_, a, b) => {
  expect(validationMapsAreEqual(a, b)).toBe(false);
  expect(validationMapsAreEqual(b, a)).toBe(false);
});
