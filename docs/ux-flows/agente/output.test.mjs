import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { select, transaction } from './output.mjs';

const flow = { id: 'mail', steps: [{ shot: 'start', run: async () => {} }] };

test('a bad argument or path never falls through to every flow', () => {
  for (const arg of ['--no-doc', 'mailx', '', '../mail']) assert.throws(() => select([flow], ['mail', arg]));
  for (const id of ['..', 'a/b', 'CON', 'test\\x', '']) assert.throws(() => select([{ ...flow, id }], []));
  assert.throws(() => select([{ ...flow, steps: [{ ...flow.steps[0], shot: '../x' }] }], []));
  assert.throws(() => select([flow, flow], []));
  assert.throws(() => select([{ ...flow, initArg: { ignored: true } }], []));
  assert.throws(() => select([{ ...flow, steps: [{ ...flow.steps[0], settle: -1 }] }], []));
  assert.deepEqual(select([flow, { ...flow, id: 'mail-new' }], ['mail']), [flow]);
});

test('both a failed capture and a failed replacement preserve the original set', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'qamille-capture-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const files = ['first.png', 'second.png'];
  for (const file of files) fs.writeFileSync(path.join(root, file), 'original');
  for (const stage of ['capture', 'publish', 'success']) {
    const job = transaction(root, async (write) => {
      for (const file of files) fs.writeFileSync(write(file), 'new');
      if (stage === 'capture') throw new Error('capture failed');
      if (stage === 'publish') write('missing.png');
    });
    if (stage === 'success') await job;
    else await assert.rejects(job);
    for (const file of files) assert.equal(fs.readFileSync(path.join(root, file), 'utf8'), stage === 'success' ? 'new' : 'original');
  }
});
