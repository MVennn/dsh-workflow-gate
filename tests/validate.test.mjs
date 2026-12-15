import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate } from '../tools/validate.mjs';

test('repository facade validates', () => { assert.deepEqual(validate(), []); });
