// Files dropped or pasted into the composer (src/lib/file-drop.ts). Run: node --test tests/file-drop.mjs (from desktop/).
import assert from 'node:assert/strict';
import test from 'node:test';
import { carriesFiles, fileFrame } from '../src/lib/file-drop.ts';

test('only plain files are attached: copied cells and images moved in the editor stay text', () => {
  assert.equal(carriesFiles({ types: ['Files'] }), true);
  assert.equal(carriesFiles({ types: ['text/plain', 'text/html', 'Files'] }), false);
  assert.equal(carriesFiles({ types: ['text/plain'] }), false);
  assert.equal(carriesFiles(null), false);
});

test('the frame holds the names, the sizes and the bytes in order', async () => {
  const frame = await fileFrame([new File(['12'], 'nota è.txt'), new File([], 'empty.txt'), new File(['345'], 'image.png')], ['a.eml']);
  const length = new DataView(frame.buffer).getUint32(0, true);
  assert.deepEqual(JSON.parse(new TextDecoder().decode(frame.subarray(4, 4 + length))), {
    existing: ['a.eml'],
    files: [{ name: 'nota è.txt', size: 2 }, { name: 'empty.txt', size: 0 }, { name: 'image.png', size: 3 }],
  });
  assert.equal(new TextDecoder().decode(frame.subarray(4 + length)), '12345');
});

test('a file over the limit is refused unread, and a folder says what it is', async () => {
  const unread = () => assert.fail('read');
  await assert.rejects(fileFrame([{ name: 'big.iso', size: 25 * 1024 * 1024 + 1, arrayBuffer: unread }], []), /exceed the 25 MB limit/);
  await assert.rejects(fileFrame([{ name: 'folder', size: 0, arrayBuffer: () => Promise.reject(new Error('NotFoundError')) }], []), /not folders/);
});
