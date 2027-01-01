// What Settings → Compute says of a self-hosted server: its functions and their state, whatever model runs them.
import assert from 'node:assert/strict';
import test from 'node:test';
import { assistantModel, functionState, indexCoverage, semanticStatus } from '../src/lib/server-functions.ts';

test('words and meaning each use their own count, even while the total is unknown', () => {
  assert.equal(indexCoverage(1700, 2000).it, '1700 di 2000 email (85%)');
  assert.equal(indexCoverage(0, 2000).en, '0 of 2000 messages (0%)');
  assert.equal(indexCoverage(1700, null).it, '1700 email');
  assert.equal(indexCoverage(null, 2000).percent, null);
  assert.equal(indexCoverage(0, 0).percent, null);
});

test('a missing model, a failed installation, a refused session and an offline server are distinct', () => {
  const model = { installed: false, reason: 'model_missing', running: false, total_bytes: 10, done_bytes: 4, error: null };
  assert.match(semanticStatus(model).it, /manca il modello/);
  assert.match(semanticStatus({ ...model, error: 'HTTP status 503' }).it, /installare/);
  assert.match(semanticStatus({ ...model, reason: 'model_downloading', running: true }).en, /40%/);
  assert.match(semanticStatus({ ...model, reason: 'unauthorized' }).it, /Accedi/);
  assert.match(semanticStatus({ ...model, reason: 'compute_unreachable' }).en, /cannot reach/);
  assert.match(semanticStatus({ ...model, reason: 'compute_invalid_answer' }).en, /incompatible/);
  assert.match(semanticStatus({ ...model, reason: null }).en, /could not check/);
});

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
