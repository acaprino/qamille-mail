// The notices of Rust's background work reach the page also when they are said before it listens.
import assert from 'node:assert/strict';
import test from 'node:test';
import { installBackgroundNotices } from '../src/lib/background-notices.ts';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test('what was said before the page listens is shown once it does, and later notices as they come', async () => {
  const [log, shown] = [[], []];
  let hear, attach;
  const attached = new Promise((resolve) => (attach = resolve));
  const stop = installBackgroundNotices({
    say: (text) => shown.push(text),
    failed: (error) => assert.fail(String(error)),
    listen: async (name, handler) => { log.push(`listen ${name}`); await attached; hear = handler; return () => log.push(`unlisten ${name}`); },
    call: async (command) => { log.push(command); return ['first', 'second']; },
  });
  await settle();
  assert.deepEqual(log, ['listen background-notice']);
  attach();
  await settle();
  assert.deepEqual(log, ['listen background-notice', 'take_background_notices']);
  hear({ payload: 'third' });
  assert.deepEqual(shown, ['first', 'second', 'third']);
  stop();
  assert.equal(log.at(-1), 'unlisten background-notice');
});

test('a page that went before it listened leaves the notices to the next one, and a failure is said', async () => {
  const [log, failures] = [[], []];
  let attach;
  const attached = new Promise((resolve) => (attach = resolve));
  const page = (call) => installBackgroundNotices({
    say: (text) => assert.fail(text),
    failed: (error) => failures.push(error.message),
    listen: async () => { await attached; return () => log.push('unlisten'); },
    call,
  });
  page(async (command) => { log.push(command); return ['lost']; })();
  attach();
  await settle();
  assert.deepEqual([log, failures], [['unlisten'], []]);
  page(async () => { throw new Error('refused'); });
  await settle();
  assert.deepEqual(failures, ['refused']);
});
