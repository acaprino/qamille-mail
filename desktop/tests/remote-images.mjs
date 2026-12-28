// What the block of the remote images takes out of the style of a message, and what it offers to load (src/lib/remote-images.ts,
// playbook PU16). The document as a whole, in a browser, is tests/mail-html.mjs and tests/live/posta.mjs.
import assert from 'node:assert/strict';
import test from 'node:test';
import { blockCss, boxFor, isRemote, releasePictures, withoutPictures } from '../src/lib/remote-images.ts';

test('PU16 an address of the web is remote, one the message carries is not', () => {
  for (const address of ['https://a.example/x.png', ' HTTP://a.example/x.png', '//a.example/x.png', '\\\\a.example\\x.png', '\n\tht\ttps://a.example'])
    assert.ok(isRemote(address), address);
  for (const address of ['data:image/gif;base64,R0//lGOD', 'cid:logo@studio', '#sfumatura', 'foto.png', '']) assert.ok(!isRemote(address), address);
});

test('PU16 no address of the web stays in the style, and a picture among them is offered', () => {
  for (const css of [
    'td{background:url(https://a.example/x.png) no-repeat}',
    'td{background:url( "//a.example/x.png" )}',
    "td{background-image:image-set('https://a.example/x.png' 1x, 'https://a.example/y.png' 2x)}",
    '@font-face{font-family:F;src:url(https://a.example/f.woff2)} p{list-style:url(http://a.example/x.png)}',
    // A comment that names a rule without a picture
    '/* Gmail ignores @import */ p{margin:0} td{background:url(https://a.example/x.png)}',
    '/* @font-face { for Outlook */ td{background:url(https://a.example/x.png)}',
  ]) {
    const blocked = blockCss(css);
    assert.ok(!/a\.example/.test(blocked.css), blocked.css);
    assert.ok(blocked.pictures, css);
  }
});

test('PU16 a font or another sheet is taken out and offers no picture', () => {
  for (const css of [
    '@font-face { font-family: F; src: url("https://a.example/f.woff2") format("woff2") }',
    '@import url(https://a.example/s.css); p{color:red}',
    '@import "https://a.example/s.css";',
  ]) {
    const blocked = blockCss(css);
    assert.ok(!/a\.example/.test(blocked.css), blocked.css);
    assert.ok(!blocked.pictures, css);
  }
});

test('PU16 a picture beside something that only looks like one the message carries is offered too', () => {
  const data = 'data:image/gif;base64,R0lGOD//lh=';
  for (const [text, local] of [
    ['.data:hover{background:url(https://a.example/x.png)}', '.data:hover{background:url(about:invalid)}'],
    ['a{background:url(https:/a.example/x.png)}', 'a{background:url(about:invalid)}'],
    [`${data} 1x, https://a.example/x.png 2x`, `${data} 1x, about:invalid 2x`],
    [`a{background:url( "${data}" ), url('//a.example/x.png')}`, `a{background:url( "${data}" ), url('about:invalid')}`],
    ['a[href^="https://"]{background:url(https://a.example/x.png)}', 'a[href^="https://"]{background:url(about:invalid)}'],
    ['p:before{content:"["}p{background:url(https://a.example/x.png)}', 'p:before{content:"["}p{background:url(about:invalid)}'],
  ]) assert.deepEqual(blockCss(text), { css: local, pictures: true });
});

test('PU16 a rule about web links and an address in a comment are no pictures', () => {
  for (const css of [
    'a[href^="http://"]{color:#06c}', "a[href^='https://']{color:red}", 'a[href*="https://www.example.com/"]:after{content:attr(href)}',
    '/* https://a.example/reset */p{margin:0}', 'p{margin:0}/* //a.example',
  ]) assert.deepEqual(blockCss(css), { css, pictures: false });
});

test('what the message carries keeps its bytes', () => {
  for (const css of ['td{background:url(data:image/png;base64,AA//BB==)}', 'td{background:url("cid:logo@studio")}', 'p{color:red}/* nota */', ''])
    assert.deepEqual(blockCss(css), { css, pictures: false });
  assert.equal(
    blockCss('a{background:url(data:image/png;base64,AA//BB==)}b{background:url(https://a.example/x)}').css,
    'a{background:url(data:image/png;base64,AA//BB==)}b{background:url(about:invalid)}',
  );
});

test('PU16 an answer of the assistant asks for no picture, whatever the mail it quotes holds', () => {
  // The second: a backslash before the mark escapes it, and one more would free it again.
  for (const [quoted, drawn] of [
    ['Fattura ![](https://a.example/x.gif)', 'Fattura !\\[](https://a.example/x.gif)'],
    ['\\![](https://a.example/x.gif)', '\\!\\[](https://a.example/x.gif)'],
    ['[![a](https://a.example/x.gif)](https://a.example/)', '[!\\[a](https://a.example/x.gif)](https://a.example/)'],
    ['Ciao! [Apri](https://a.example/)', 'Ciao! [Apri](https://a.example/)'],
    ['`vec![1]`', '`vec![1]`'],
    ['```rust\nlet a = vec![1, 2];\n```\n![1](https://a.example/x.gif)', '```rust\nlet a = vec![1, 2];\n```\n!\\[1](https://a.example/x.gif)'],
    ['![a [b]](https://a.example/x.gif)', '!\\[a [b]](https://a.example/x.gif)'],
  ]) assert.equal(withoutPictures(quoted), drawn);
});

test('a long style, whatever it leaves open, does not stop the window', () => {
  for (const part of ['@font-face{', '@font-face', '@import ', 'data:', '"data:', '" ', '//', 'https:', '@font-face {src:url(', '[', '[a', ']', '/*', '/* ']) {
    const started = performance.now();
    blockCss(part.repeat(100_000));
    assert.ok(performance.now() - started < 1000, part);
  }
});

test('PU16 a picture held in a draft goes back to its address, and nothing else of the text changes', () => {
  const address = 'https://a.example/è/x.gif?a=1&b="<2>"';
  const box = boxFor(address);
  assert.match(box, /^data:image\/png;base64,[\w+/=]+$/);
  const page = (src) => `<p>Prima <img alt="Logo" src="${src}" width="40"></p><p><img src="data:image/png;base64,iVBORw0KGgo="></p>`;
  assert.equal(releasePictures(page(box) + page(box)), page('https://a.example/è/x.gif?a=1&#38;b=&#34;&#60;2&#62;&#34;').repeat(2));
  // Something else after the same box stays as it is.
  assert.equal(releasePictures(page(`${box}A`)), page(`${box}A`));
});
