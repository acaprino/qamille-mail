// What is as tall as the window in a received message (src/lib/message-height.ts). The message in its frame is tests/mail-html.mjs,
// in a browser.
import assert from 'node:assert/strict';
import test from 'node:test';
import { onFixedWindow } from '../src/lib/message-height.ts';

test('a length on the height of the window is one on a window of 600 pixels', () => {
  for (const [css, fixed] of [
    ['min-height:100vh', 'min-height:600px'],
    ['.w{height:calc(100VH - 20px);margin:-.5vh 0 1.5dvh}', '.w{height:calc(600px - 20px);margin:-3px 0 9px}'],
    ['height: 50svh; block-size: 1e2lvb', 'height: 300px; block-size: 600px'],
    ['width:50vmax;height:50vmin', 'width:calc(50 * max(6px, 1vw));height:calc(50 * min(6px, 1vw))'],
    ["/* don't */ .w{min-height:100vh}", "/* don't */ .w{min-height:600px}"],
    ['a:before{content:"\\""}.w{min-height:100vh}', 'a:before{content:"\\""}.w{min-height:600px}'],
  ]) assert.equal(onFixedWindow(css), fixed);
});

test('what is fixed to the window is placed on it as the rest, and counts for the height of the message', () => {
  for (const [css, placed] of [
    ['.card{position : FIXED;top:50%}', '.card{position : absolute;top:50%}'],
    ['top:0;position:fixed!important', 'top:0;position:absolute!important'],
  ]) assert.equal(onFixedWindow(css), placed);
});

test('names, addresses, quoted texts and the other lengths stay as they are', () => {
  for (const css of [
    '.h-100vh{width:100vw}', '#a100vh{height:100%}', 'td{background:url(https://a.example/x-100vh.png)}', 'td{background:url( "a 100vh.png" )}',
    "p:after{content:'100vh'}", '/* 100vh */', 'p{height:100px;margin:2em}', 'p{height:100vhs}', '',
    'td{background-attachment:fixed;--position:fixed}', '/* position:fixed */',
  ]) assert.equal(onFixedWindow(css), css);
});

test('a long style, whatever it leaves open, does not stop the window', () => {
  for (const part of ['"', "'", 'url(', '/*', '1', '"\\', '1e', '-', '1.', 'position', 'position ', 'position:']) {
    const started = performance.now();
    onFixedWindow(part.repeat(300_000));
    assert.ok(performance.now() - started < 1000, part);
  }
});
