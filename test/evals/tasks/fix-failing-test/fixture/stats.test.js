import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sum, mean } from './stats.js';

test('sum', () => { assert.equal(sum([1, 2, 3]), 6); assert.equal(sum([]), 0); });
test('mean', () => { assert.equal(mean([2, 4]), 3); assert.equal(mean([]), 0); });
