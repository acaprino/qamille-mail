import assert from 'node:assert/strict';
import test from 'node:test';
import { registerHooks } from 'node:module';

// The words come from the interface's language, which needs React: here they are always the English ones.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === './i18n') return { url: 'data:text/javascript,export const tr = (it, en) => en;', shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
const { questionTitle, warningText } = await import('../src/lib/send-review.ts');

const recipients = { kind: 'recipients', actual: 501, limit: 500 };

test('PU08: the title is about the provider only when nothing else is asked', () => {
  assert.equal(questionTitle([recipients]), 'The provider may reject this certified message');
  assert.equal(questionTitle([{ kind: 'missing_subject' }, recipients]), 'Check your message?');
  assert.equal(questionTitle([{ kind: 'missing_attachment' }]), 'Check your message?');
  assert.equal(questionTitle([{ kind: 'empty_file', name: 'vuoto.txt' }]), 'Check your message?');
});

test('every warning of the core has its own sentence', () => {
  const said = [
    { kind: 'missing_attachment' }, { kind: 'missing_subject' }, recipients, { kind: 'field', actual: 3, limit: 2 },
    { kind: 'size', bytes: 50_000_000, recipients: 3, limit: 100_000_000 }, { kind: 'file', name: 'setup.exe' },
    { kind: 'empty_file', name: 'vuoto.txt' },
  ].map(warningText);
  assert.equal(new Set(said).size, said.length);
  assert.ok(said.every((text) => text.endsWith('.')));
  assert.match(said[2], /501 recipients.*500/);
  assert.match(said[5], /“setup\.exe”/);
  assert.match(said[6], /“vuoto\.txt” is empty/);
});
