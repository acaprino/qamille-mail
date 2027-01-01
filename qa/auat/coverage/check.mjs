import assert from 'node:assert/strict';
import { checkPairs, links } from './links.mjs';

const { cases, flows } = await links();
const connected = cases.filter(c => c.run);
const missing = cases.filter(c => /^(GUI|FLT|IND|KBD|OLD|REG|ADM|REM|SMP)-/.test(c.id) && !c.run);
assert.deepEqual(missing.map(c => c.id), []);
// A missing binding or stale step count must turn the check red.
const changed = patch => cases.map(c => c.id === 'GUI-001' ? { ...c, ...patch } : c);
assert.throws(() => checkPairs(changed({ run: undefined }), flows), /UX-001/);
assert.throws(() => checkPairs(changed({ texts: ['wrong'] }), flows), assert.AssertionError);
console.log(cases.length + ' casi, ' + connected.length + ' collegati, ' + flows.length +
  ' percorsi, ' + flows.reduce((n, f) => n + f.steps.length, 0) + ' passaggi.');
