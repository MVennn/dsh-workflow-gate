import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createUserMessage } from '../lib/turn-anchor.js';

test('createUserMessage assigns a fresh id to injected messages', () => {
  const a = createUserMessage({ content: [], source: { kind: 'plugin:workflow-gate:anchor', form: 'notice' } });
  const b = createUserMessage({ content: [] });
  assert.equal(a.role, 'user');
  assert.equal(typeof a.id, 'string');
  assert.match(a.id, /^[0-9a-f-]{36}$/);
  assert.notEqual(a.id, b.id);
});
