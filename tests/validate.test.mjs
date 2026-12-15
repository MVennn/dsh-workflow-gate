import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkFacade } from '../tools/ci/check.mjs';

test('repository facade validates', () => { assert.deepEqual(checkFacade(), []); });
