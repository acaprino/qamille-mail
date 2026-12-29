import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { forwardFrameActivity, watchWindowIdle } from '../src/lib/window-idle.ts';

function setup(t, hidden = false, change = async () => {}) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  const document = Object.assign(new EventTarget(), { hidden });
  const view = Object.assign(new EventTarget(), { document, performance: { now: () => Date.now() } });
  const calls = [];
  const stop = watchWindowIdle(view, async (idle) => {
    calls.push(idle);
    await change(idle);
  });
  t.after(stop);
  return {
    view, calls, stop,
    tick: async (ms) => { t.mock.timers.tick(ms); await setImmediate(); },
    hide: (hidden) => { document.hidden = hidden; document.dispatchEvent(new Event('visibilitychange')); },
  };
}

test('one minute from the last input, then just one wake-up even while typing', async (t) => {
  const { view, calls, tick } = setup(t);
  await tick(50_000);
  view.dispatchEvent(new Event('pointermove'));
  await tick(59_999);
  assert.deepEqual(calls, [false]);
  await tick(1);
  await tick(60_000);
  assert.deepEqual(calls, [false, true]);
  for (let n = 0; n < 100; n++) view.dispatchEvent(new Event('keydown'));
  await tick(0);
  assert.deepEqual(calls, [false, true, false]);
});

test('hidden startup, quick hide/show, focus and disposal leave no stale timeout', async (t) => {
  const { view, calls, tick, hide, stop } = setup(t, true);
  await tick(60_000);
  assert.deepEqual(calls, []);
  hide(false);
  await tick(50_000);
  hide(true);
  view.dispatchEvent(new Event('focus'));
  await tick(20_000);
  hide(false);
  await tick(60_000);
  view.dispatchEvent(new Event('focus'));
  await tick(0);
  assert.deepEqual(calls, [false, false, true, false]);
  stop();
  view.dispatchEvent(new Event('pointerdown'));
  await tick(60_000);
  assert.equal(calls.length, 4);
});

test('reading inside a message frame counts as activity in the main window', async (t) => {
  const { view, calls, tick } = setup(t);
  const frame = new EventTarget();
  forwardFrameActivity(frame, view);
  await tick(60_000);
  frame.dispatchEvent(new Event('wheel'));
  await tick(0);
  assert.deepEqual(calls, [false, true, false]);
});

test('input during a pending Low request restores Normal after it finishes', async (t) => {
  const low = Promise.withResolvers();
  const { view, calls, tick } = setup(t, false, (idle) => idle ? low.promise : undefined);
  await tick(0);
  await tick(60_000);
  view.dispatchEvent(new Event('pointerdown'));
  await tick(0);
  assert.deepEqual(calls, [false, true]);
  low.resolve();
  await tick(0);
  assert.deepEqual(calls, [false, true, false]);
});

test('a failed restore is retried once without an IPC on every pointer movement', async (t) => {
  let fail = false;
  const { view, calls, tick } = setup(t, false, () => {
    if (fail) throw new Error('controller unavailable');
  });
  await tick(0);
  await tick(60_000);
  fail = true;
  view.dispatchEvent(new Event('input'));
  await tick(0);
  for (let n = 0; n < 100; n++) view.dispatchEvent(new Event('pointermove'));
  await tick(5_000);
  assert.deepEqual(calls, [false, true, false, false]);
  fail = false;
  view.dispatchEvent(new Event('focus'));
  await tick(0);
  assert.deepEqual(calls, [false, true, false, false, false]);
});
