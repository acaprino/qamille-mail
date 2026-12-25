// What Settings → Compute says of a self-hosted server: its functions and their state, whatever model runs them.
import assert from 'node:assert/strict';
import test from 'node:test';
import { assistantModel, functionState } from '../src/lib/server-functions.ts';

test('a function is on, on its way or not set up', () => {
  assert.equal(functionState({ state: 'ready', percent: 100 }).it, 'attiva');
  assert.equal(functionState({ state: 'loading', percent: null }).it, 'attiva');
  assert.equal(functionState({ state: 'downloading', percent: 40 }).it, 'in preparazione, 40%');
  assert.equal(functionState({ state: 'downloading', percent: null }).en, 'getting ready');
  assert.equal(functionState({ state: 'missing', percent: null }).it, 'non configurata');
  assert.equal(functionState(null).it, 'non configurata');
});

test('the assistant of a connected service is on, the built-in one follows its model', () => {
  const ready = { kind: 'ready', label: 'OpenAI', external: true };
  assert.equal(functionState(assistantModel(ready, null)).it, 'attiva');
  assert.equal(functionState(assistantModel(ready, { state: 'downloading', percent: 5 })).it, 'in preparazione, 5%');
  assert.equal(assistantModel({ kind: 'unavailable' }, { state: 'ready', percent: 100 }), null);
  assert.equal(assistantModel(null, null), null);
});
