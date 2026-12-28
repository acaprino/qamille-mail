// HTML mail renders sanitized in an isolated frame, with its remote images blocked until the person asks for them.
import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { openAllGroups } from './support/groups.mjs';

const port = 28163;
const url = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  cwd: path.resolve(import.meta.dirname, '..'), windowsHide: true, stdio: 'pipe',
});
let output = '';
server.stdout.on('data', data => output += data);
server.stderr.on('data', data => output += data);
let browser;
try {
  for (let i = 0; i < 60; i++) {
    if (server.exitCode != null) throw new Error(output);
    try { if ((await fetch(url)).ok) break; } catch {}
    if (i === 59) throw new Error(`Preview did not start: ${output}`);
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--force-prefers-reduced-motion'] });
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1440, height: 1000 }, colorScheme: 'dark' });
  const errors = [];
  const remoteRequests = [];
  page.on('pageerror', error => errors.push(error.message));
  // The route sees a request only when the frame's policy lets it out.
  await page.route('https://images.example.com/**', route => {
    remoteRequests.push(route.request().url());
    assert.equal(route.request().headers().referer, undefined, 'An image request does not name the app');
    // Never answered: the frame's `load` never comes, and the message must be whole and usable all the same.
    if (route.request().url().endsWith('/slow.png')) return;
    return route.fulfill({ status: 404, body: '' });
  });
  if (process.env.DEBUG_HTML) page.on('requestfailed', r => console.log('FAILED', r.url(), r.failure()?.errorText));
  await page.addInitScript(() => {
    localStorage.setItem('qamille:mail-display', 'threads');
    window.openedLinks = [];
  });
  await page.route(/\/src\/lib\/preview\.ts(?:\?|$)/, async route => {
    const response = await route.fetch();
    const source = await response.text();
    assert.match(source, /export async function previewCommand\(/);
    await route.fulfill({ response, body: source.replace('export async function previewCommand(', 'async function originalPreviewCommand(') + `
      export async function previewCommand(command, args = {}) {
        if (command === 'open_link') { window.openedLinks.push(args.url); return; }
        if (command === 'save_draft' && window.failNextSave) { window.failNextSave = false; throw new Error('The disk is full.'); }
        if (command === 'message_pictures') {
          // Two at a time, as the program gives what fits in one answer. The drawing is a kind that is not shown.
          const gif = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
          const carried = { 'logo@studio': gif, 'foto@studio': gif, 'disegno@studio': null, 'grande@studio': gif + 'A'.repeat(4 * 1024 * 1024) };
          (window.askedPictures ??= []).push(args);
          return args.cids.filter((cid) => cid in carried).slice(0, 2).map((cid) => ({ cid, src: carried[cid] }));
        }
        return originalPreviewCommand(command, args);
      }
    ` });
  });
  await page.goto(url);
  await expect(page.locator('.message-body')).toBeVisible();
  // The newsletter also holds every other kind of link a message can have: an image map, an SVG link
  // (xlink:href), a link to a later part of the message, and the anchor another one names with name=.
  const sample = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../src/lib/sample.json'), 'utf8'));
  const newsletter = sample.emails.find(email => email.id === 8);
  assert.ok(newsletter.body_html.includes('</div></body>'));
  const gif = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  const links = `<p><img id="logo" src="cid:logo%40studio" alt=""><img id="again" src="CID:logo@studio" alt=""><img id="photo" src="cid:foto@studio" alt=""><img id="drawing" src="cid:disegno@studio" alt=""><img id="absent" src="cid:assente@studio" alt=""></p>
    <a name="legacy"></a><p><a id="jump" href="#part2">Jump to part 2</a></p>
    <p><a id="campaign" title="https://bank.example/" href="https://example.com/a%2Fb?id=1&utm_source=x&id=2&gclid=y#r"><b>Campaign</b></a></p>
    <p><a id="spaced" href=" https://example.com/spaced ">Spaced</a> <a id="nbsp" href="&nbsp;https://example.com/x">No-break space</a>
    <a id="bom" href="&#xFEFF;https://example.com/x">BOM</a> <a id="ideographic" href="&#x3000;https://example.com/x">Ideographic space</a>
    <a id="nohost" href="http:foo">No slashes</a> <a id="oneslash" href="HTTP:/foo">One slash</a> <a id="relative" href="/relative">Relative</a>
    <a id="data" href="data:text/html,x">Data</a> <a id="mail" href="mailto:a@b.it?subject=x">Write to us</a></p>
    <map name="zones"><area shape="rect" coords="0,0,100,100" href="https://example.com/a" alt="Zone"></map>
    <img usemap="#zones" src="${gif}" width="100" height="100" alt="">
    <svg width="120" height="40" xmlns:xlink="http://www.w3.org/1999/xlink"><a id="drawn" xlink:href="https://example.com/b" xlink:title="https://bank.example/"><title>https://bank.example/</title><rect width="120" height="40" fill="#c00"/></a></svg>
    <p><a id="formula" title="https://bank.example/" href="https://example.com/c"><math><mi>bank.example</mi></math></a></p>
    <style>#inner:active{pointer-events:none}</style>
    <a href="https://evil.example/"><table><tr><td><a id="inner" style="display:block;width:200px;height:40px" href="https://example.com/d">Inner</a></td></tr></table></a>
    <img src="https://images.example.com/slow.png" width="10" height="10" alt="">
    <div style="height:1400px">Space</div>
    <h2 id="part2">Part 2</h2><p><a id="back" href="#legacy">Back to the top</a></p>`;
  await page.evaluate(([id, html]) => window.__previewEdit(id, { body_html: html }),
    [8, newsletter.body_html.replace('</div></body>', `${links}</div></body>`)]);
  await expect(page.locator('html')).toHaveAttribute('data-scheme', 'dark');

  // A plain-text message keeps the text reader.
  await expect(page.locator('article.message-body')).toBeVisible();

  // The newsletter lives in a quiet group, which starts closed.
  await openAllGroups(page);
  await page.getByText('This week: 5 tools for focused work').first().click();
  const frame = page.frameLocator('.html-body iframe');
  await expect(frame.locator('h1')).toHaveText('5 tools for focused work');
  await expect(page.locator('article.message-body')).toHaveCount(0);

  // PU16 and PU17: nothing leaves before «Load images», which is for this message, while it stays open.
  const loadImages = page.getByRole('button', { name: 'Load images', exact: true });
  await expect(loadImages).toBeVisible();
  await page.waitForTimeout(500);
  assert.deepEqual(remoteRequests, [], 'No remote image is asked for before the person says so');
  await loadImages.click();
  await expect(loadImages).toHaveCount(0);
  await expect.poll(() => remoteRequests.length, 'The images the person asked for load').toBeGreaterThan(0);

  await expect.poll(() => page.locator('.html-body iframe').evaluate(element =>
    Math.abs(element.getBoundingClientRect().height - element.contentDocument.documentElement.scrollHeight) <= 2),
  'The frame fits its message while an image is still loading').toBe(true);
  // The pictures the message carries come after its text, a few at a time, each asked for once.
  const widths = () => page.locator('.html-body iframe').evaluate((element) =>
    ['logo', 'again', 'photo', 'drawing', 'absent'].map((id) => element.contentDocument.getElementById(id)?.naturalWidth));
  const asked = [['logo@studio', 'foto@studio', 'disegno@studio', 'assente@studio'], ['disegno@studio', 'assente@studio'], ['assente@studio']]
    .map((cids) => ({ emailId: 8, cids }));
  await expect.poll(widths, 'The pictures the message carries are drawn').toEqual([1, 1, 1, 0, 0]);
  await expect.poll(() => page.evaluate(() => window.askedPictures), 'What is missing is asked until there is no more').toEqual(asked);

  const inside = await page.locator('.html-body iframe').evaluate(element => {
    const doc = element.contentDocument;
    return {
      sandbox: element.getAttribute('sandbox'),
      scripts: doc.querySelectorAll('script').length,
      ran: doc.body.dataset.ran ?? null,
      policy: doc.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content'),
      styled: getComputedStyle(doc.querySelector('.card')).borderRadius,
      height: element.getBoundingClientRect().height,
      content: doc.documentElement.scrollHeight,
    };
  });
  assert.equal(inside.sandbox, 'allow-same-origin', 'Scripts are never allowed in the frame');
  assert.equal(inside.scripts, 0, 'Sanitizing removes scripts');
  assert.equal(inside.ran, null, 'No script ran');
  assert.match(inside.policy, /img-src data: cid: https: http:; font-src data:$/, 'Remote images are allowed, and only they');
  assert.equal(inside.styled, '12px', 'The sender stylesheet applies');
  assert.ok(Math.abs(inside.height - inside.content) <= 2, `Frame fits its content: ${JSON.stringify(inside)}`);
  const darkEmail = await page.locator('.html-body iframe').evaluate(element => {
    const doc = element.contentDocument;
    return {
      theme: doc.documentElement.dataset.scheme,
      filter: getComputedStyle(doc.documentElement).filter,
      imageFilter: getComputedStyle(doc.querySelector('img')).filter,
    };
  });
  assert.equal(darkEmail.theme, 'dark', 'The email follows the app dark theme');
  assert.notEqual(darkEmail.filter, 'none', 'Dark mode transforms email colors');
  assert.notEqual(darkEmail.imageFilter, 'none', 'Images are counter-transformed and keep their colors');

  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-scheme', 'light');
  await expect(frame.locator('html')).toHaveAttribute('data-scheme', 'light');
  await page.getByRole('button', { name: 'Toggle dark appearance' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-scheme', 'dark');
  await expect(frame.locator('html')).toHaveAttribute('data-scheme', 'dark');
  assert.equal(await page.evaluate(() => localStorage.getItem('qamille:appearance')), 'dark');
  await expect.poll(widths, 'The pictures stay when the scheme changes').toEqual([1, 1, 1, 0, 0]);
  assert.deepEqual(await page.evaluate(() => window.askedPictures), asked, 'and are not asked again');

  await page.getByRole('button', { name: /^Settings/ }).click();
  await page.getByRole('combobox', { name: 'Appearance', exact: true }).click();
  await page.getByRole('option', { name: 'Automatic (system)', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-scheme', 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-scheme', 'dark');

  // The sidebar holds the settings' sections here: the mail is a tab of the toolbar.
  await page.locator('[data-slot="toolbar-tabs"]').getByRole('button', { name: 'Mail', exact: true }).click();
  await page.getByText('This week: 5 tools for focused work').first().click();

  // A mail link of a message opens Qamille's composer with the link's fields, never another mail
  // program: nothing reaches open_link, and the frame keeps its document (rule 32, audit Q10).
  // A draft whose fields could not be saved is not left empty in Drafts: the failure is said, and no
  // composer opens.
  const draftCount = () => page.evaluate(async () => (await (await import('/src/lib/api.ts')).call('list_drafts')).length);
  const draftsBefore = await draftCount();
  await page.evaluate(() => { window.failNextSave = true; });
  await frame.locator('#mail').click();
  await expect(page.getByText('The disk is full.')).toBeVisible();
  await expect.poll(draftCount).toBe(draftsBefore);
  const composer = page.getByRole('tabpanel');
  await expect(composer).toHaveCount(0);
  await frame.locator('#mail').click();
  await expect(composer.getByRole('textbox', { name: 'Subject', exact: true })).toHaveValue('x');
  await expect(composer.getByRole('button', { name: 'Remove a@b.it', exact: true })).toBeVisible();
  await expect(composer.locator('[data-scope="tags-input"][data-part="item"]')).toHaveCount(1);
  await expect(frame.locator('h1')).toHaveText('5 tools for focused work');
  assert.deepEqual(await page.evaluate(() => window.openedLinks), [], 'A mail link never reaches open_link');
  await composer.getByRole('button', { name: 'Save and close draft' }).click();
  await expect(composer).toHaveCount(0);

  await frame.getByRole('link', { name: 'Read the issue' }).click();
  await expect.poll(() => page.evaluate(() => window.openedLinks)).toEqual(['https://focus.example.com/issue']);
  await expect(frame.locator('h1')).toBeVisible();

  // Every other link leaves through the browser too, and none of them navigates the frame: it keeps
  // its document (a navigation would end in the browser's error page, chrome-error).
  const iframe = page.locator('.html-body iframe');
  const frameAddress = () => page.frames().filter(f => f !== page.mainFrame()).map(f => f.url());
  await iframe.evaluate(element => { element.contentDocument.__kept = true; });
  const address = frameAddress();
  const kept = () => iframe.evaluate(element => element.contentDocument?.__kept === true);
  await frame.locator('img[usemap]').click({ position: { x: 30, y: 30 } });
  await expect.poll(() => page.evaluate(() => window.openedLinks.slice(1))).toEqual(['https://example.com/a']);
  // In a drawing the tooltip is a `title` inside the element: the sender's is taken out, and the pointer puts Qamille's.
  await expect(frame.locator('#drawn title')).toHaveCount(0);
  await expect(frame.locator('#drawn')).not.toHaveAttribute('xlink:title');
  await frame.locator('svg a').click();
  await expect(frame.locator('#drawn rect > title')).toHaveText('https://example.com/b');
  await expect.poll(() => page.evaluate(() => window.openedLinks.slice(1))).toEqual(['https://example.com/a', 'https://example.com/b']);
  assert.equal(await kept(), true, 'An image map or SVG link must not navigate the frame');
  assert.deepEqual(frameAddress(), address, 'The frame keeps its address');

  // A link to a part of the message scrolls to it, by id or by the name of an anchor, and opens nothing.
  const placeOf = id => iframe.evaluate((element, target) => Math.round(
    element.getBoundingClientRect().top + element.contentDocument.getElementById(target).getBoundingClientRect().top), id);
  const viewport = await page.evaluate(() => window.innerHeight);
  const onScreen = async id => { const top = await placeOf(id); return top >= 0 && top < viewport; };
  assert.ok(await placeOf('part2') > viewport, 'Part 2 starts below what is on screen');
  await frame.locator('#jump').click();
  await expect.poll(() => onScreen('part2')).toBe(true);
  await frame.locator('#back').click();
  await expect.poll(() => onScreen('jump')).toBe(true);
  assert.equal(await kept(), true, 'A link to a part of the message must not navigate the frame');
  assert.deepEqual(frameAddress(), address, 'The frame keeps its address');
  assert.equal(await page.evaluate(() => window.openedLinks.length), 3, 'A link to a part of the message opens nothing');

  // The system browser gets an absolute web or mail address the message wrote, never an address that only
  // resolves against the app's own (http://tauri.localhost/...): a relative link, a scheme without `//`
  // (http:foo, HTTP:/foo) or a leading no-break space, BOM or ideographic space (DOMPurify trims those from
  // an attribute; externalAddress itself is checked in native-feel.mjs) must not reach open_link as one.
  for (const id of ['spaced', 'nbsp', 'bom', 'ideographic', 'nohost', 'oneslash', 'relative', 'data']) {
    await frame.locator(`#${id}`).click();
    assert.equal(await kept(), true, `#${id} must not navigate the frame`);
  }
  // Each click is handled before the next one: a link that did open something has shown by now.
  await page.waitForTimeout(300);
  const opened = await page.evaluate(() => window.openedLinks.slice(3));
  assert.equal(opened[0], 'https://example.com/spaced', 'A leading space is dropped, as the URL parser does');
  assert.ok(opened.every(link => /^https:\/\/example\.com\//.test(link)), `Only absolute addresses of the message open: ${opened}`);
  assert.ok(!opened.some(link => link.startsWith(url)), 'No address of the app itself reaches the browser');
  assert.deepEqual(frameAddress(), address, 'The frame keeps its address');

  // The tooltip, a click and «Copy link» agree on where a link leads, without its advertising parameters (PU19), and the two
  // commands for the original keep them (PU21). The menu is Windows': the preview answers for it.
  const [clean, original] = ['https://example.com/a%2Fb?id=1&id=2#r', 'https://example.com/a%2Fb?id=1&utm_source=x&id=2&gclid=y#r'];
  await page.evaluate(() => {
    window.copied = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text) => { window.copied.push(text); } } });
    window.openedLinks = [];
  });
  // The browser reads no tooltip on a formula: it takes the one of the link around it.
  await frame.locator('#formula mi').hover();
  await expect(frame.locator('#formula')).toHaveAttribute('title', 'https://example.com/c');
  await frame.locator('#campaign b').hover();
  await expect(frame.locator('#campaign b')).toHaveAttribute('title', clean);
  await frame.locator('#campaign').focus();
  await expect(frame.locator('#campaign')).toHaveAttribute('title', clean);
  await frame.locator('#campaign b').click();
  for (const choice of ['open', 'copy', 'open-original', 'copy-original']) {
    await page.evaluate((value) => { window.__previewRowMenu = { calls: [], choice: value }; }, choice);
    await frame.locator('#campaign b').click({ button: 'right' });
    await expect.poll(() => page.evaluate(() => window.__previewRowMenu.calls.length)).toBe(1);
  }
  await expect.poll(() => page.evaluate(() => window.openedLinks)).toEqual([clean, clean, original]);
  await expect.poll(() => page.evaluate(() => window.copied)).toEqual([clean, original]);
  await page.evaluate(() => { window.__previewRowMenu = { calls: [], choice: 'open-original' }; });
  for (const id of ['mail', 'jump', 'data', 'relative']) await frame.locator(`#${id}`).click({ button: 'right' });
  assert.equal(await page.evaluate(() => window.__previewRowMenu.calls.length), 0, 'Only a web address has the menu');
  // A link that gives way to the one around it while it is pressed: the menu copies what the tooltip said, and a click opens
  // nothing else.
  await page.evaluate(() => {
    window.openedLinks = [];
    window.copied = [];
    window.__previewRowMenu = { calls: [], choice: 'copy' };
  });
  await frame.locator('#inner').hover();
  await expect(frame.locator('#inner')).toHaveAttribute('title', 'https://example.com/d');
  await page.mouse.down();
  await page.mouse.up();
  await page.mouse.down({ button: 'right' });
  await page.mouse.up({ button: 'right' });
  await expect.poll(() => page.evaluate(() => window.copied)).toEqual(['https://example.com/d']);
  assert.deepEqual(await page.evaluate(() => window.openedLinks), [], 'The link around it does not open');

  // Keys pressed in the message body reach the app's shortcuts; the reading keys stay in the frame.
  await frame.locator('h1').click();
  await page.keyboard.press('ArrowDown');
  await expect(frame.locator('h1')).toHaveText('5 tools for focused work');
  await page.keyboard.press('Control+k');
  await expect(page.locator('.global-search input')).toBeFocused();
  await page.keyboard.press('Escape'); // The search's own panel covers the message.

  // Two different messages may carry identical HTML, including the same remote resource URLs.
  await page.evaluate(([id, html]) => window.__previewEdit(id, { body_html: html }),
    [9, newsletter.body_html.replace('</div></body>', `${links}</div></body>`)]);
  await page.getByText('Typography trends for 2027', { exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'Typography trends for 2027' })).toBeVisible();
  await expect(frame.locator('h1')).toHaveText('5 tools for focused work');

  // E pressed in the visible reader still archives the message it is showing.
  await frame.locator('h1').click();
  const archived = () => page.evaluate(() => (window.__previewCalls ?? []).filter((c) => c === 'mail_action' || c === 'queue_mail_action').length);
  const before = await archived();
  await page.keyboard.press('e');
  await expect.poll(archived).toBeGreaterThan(before);

  // A message that sets its page as tall as its window still sets the height of the frame: without padding the frame
  // stayed at its first height and the message scrolled inside it, with padding it grew without end. So does a part of it,
  // and what is placed below the window: three screens down stands three messages down.
  for (const [id, subject, css, inside = '', most = 1400] of [
    [12, 'Photos from the trip', 'html,body{height:100%!important;margin:0!important;padding:0!important}'],
    [11, 'Invoice #2291 for October', 'html,body{height:100%!important;min-height:100vh}'],
    [6, '[qamille] New issue: Search crashes on empty query', '.part{height:10vh}', '<p class="part">Part</p><p style="position:absolute;top:100%;height:20px;margin:0">Below</p>'],
    [3, 'Q4 proposal: can you review by Thursday?', '', '<p style="position:absolute;top:300%;height:20px;margin:0">Far below</p>', 3800],
  ]) {
    await page.evaluate(([target, html]) => window.__previewEdit(target, { body_html: html }),
      [id, `<html><head><style>${css}</style></head><body><h1>${subject}</h1><div style="height:1100px">Space</div>${inside}</body></html>`]);
    await page.getByText(subject, { exact: true }).first().click();
    await expect(frame.locator('h1')).toHaveText(subject);
    const heights = () => iframe.evaluate(element => ({
      frame: element.getBoundingClientRect().height,
      hidden: element.contentDocument.body.scrollHeight - element.contentDocument.body.clientHeight,
    }));
    await expect.poll(async () => (await heights()).frame, `${css}: the frame is as tall as its message`).toBeGreaterThan(1100);
    await page.waitForTimeout(500);
    const settled = await heights();
    assert.ok(settled.frame < most, `${css}: the frame stops growing: ${JSON.stringify(settled)}`);
    assert.ok(settled.hidden <= 1, `${css}: nothing scrolls inside the frame: ${JSON.stringify(settled)}`);
  }
  // A card in the middle of its window, with nothing else but the picture that counts who reads: all of it is in sight.
  await page.evaluate(([id, html]) => window.__previewEdit(id, { body_html: html }),
    [13, `<body style="margin:0"><div id="card" style="position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:360px;height:330px">Code 123456</div><img src="${gif}" width="1" height="1" alt=""></body>`]);
  await page.getByText('Your flight to Berlin is confirmed', { exact: true }).first().click();
  await expect(frame.locator('#card')).toHaveText('Code 123456');
  await expect.poll(() => iframe.evaluate((element) => {
    const card = element.contentDocument.getElementById('card').getBoundingClientRect();
    return [Math.round(card.top), Math.round(card.bottom), element.clientHeight];
  })).toEqual([0, 330, 330]);
  // What is fixed to the window stays at its edge, whatever it stands in: placed on the page, this bar would cover the title.
  await page.evaluate(([id, html]) => window.__previewEdit(id, { body_html: html }),
    [7, '<body style="margin:0"><div style="position:relative;margin-top:70px"><div id="bar" style="position:fixed;top:0;height:60px">Shop</div><h1>Receipt</h1></div></body>']);
  await page.getByText('Your monthly statement is ready', { exact: true }).first().click();
  await expect(frame.locator('h1')).toHaveText('Receipt');
  assert.equal(await frame.locator('#bar').evaluate((bar) => bar.getBoundingClientRect().top), 0, 'The bar stays at the top');
  // Written so that nothing sees the length before the browser does: the frame itself stops.
  await page.evaluate(([id, html]) => window.__previewEdit(id, { body_html: html }), [5, '<h1>Dinner</h1><p style="height:100\\76h">Part</p>']);
  await page.getByText('Dinner on Saturday?', { exact: true }).first().click();
  await expect(frame.locator('h1')).toHaveText('Dinner');
  await page.waitForTimeout(1500);
  const stopped = await iframe.evaluate(element => element.getBoundingClientRect().height);
  await page.waitForTimeout(500);
  assert.equal(await iframe.evaluate(element => element.getBoundingClientRect().height), stopped, 'The frame stops growing');

  // What a message never closes makes the parser slower with every tag, and so do the attributes of one tag: up to a minute.
  const thousand = (tag) => Array.from({ length: 1000 }, (_, i) => tag(i)).join('');
  for (const [id, subject, html] of [
    [4, 'Design review moved to 3 pm', `<p>${thousand((i) => `<font color="#${i}">`)}</p>${'<p>x'.repeat(1000)}`],
    [3, 'Q4 proposal: can you review by Thursday?', `<table>${thousand((i) => `<math><mi><nobr c=${i}>`)}</table>${'<p>x'.repeat(1000)}`],
    [10, 'Invitation: Partnership kickoff @ Tue 10:00', `<p${Array.from({ length: 50_000 }, (_, i) => ` data-a${i}=1`).join('')}>x</p>`],
    // The quote opened in a comment, where the browser reads no tag, does not hide those that follow.
    [11, 'Invoice #2291 for October', `<!--<b a="--><p>${thousand((i) => `<font color=#${i}>`)}</p>${'<p>x'.repeat(1000)}"`],
    // The cleaning reads every form again for each of its fields, and a few tags left open make many elements of a short text.
    [6, '[qamille] New issue: Search crashes on empty query', '<form>x</form>'.repeat(20_000)],
    [8, 'This week: 5 tools for focused work', `<p><b><i><u><s><em><strong><small><big></p>${'<p>x'.repeat(62_000)}`],
  ]) {
    const words = `The words of message ${id}.`;
    await page.evaluate(([target, body_html, body]) => window.__previewEdit(target, { body_html, body }), [id, html, words]);
    await page.getByText(subject, { exact: true }).first().click();
    await expect(page.locator('article.message-body')).toHaveText(words);
  }
  // As many tags, each closed after its words, cost nothing: a table with a colour for every figure keeps its layout.
  await page.evaluate(([id, html]) => window.__previewEdit(id, { body_html: html }),
    [12, `<table>${thousand((i) => `<tr><td><font color="#${100_000 + i}">12,50</font></td><td><b id="r${i}">Row</b></td></tr>`)}</table>`]);
  await page.getByText('Photos from the trip', { exact: true }).first().click();
  await expect(frame.locator('font')).toHaveCount(1000);
  // Nor does a log of 2 MB in one piece.
  await page.evaluate((id) => window.__previewEdit(id, { body_html: `<pre id="log">${'12:00 the job finished\n'.repeat(87_000)}</pre>` }), 9);
  await page.getByText('Typography trends for 2027', { exact: true }).first().click();
  await expect(frame.locator('#log')).toHaveCount(1);
  // One tag of 24 MB, on which an expression gives up: whatever is shown, the window is still there.
  await page.evaluate((id) => window.__previewEdit(id, { body_html: `<b${' a'.repeat(12_000_000)}` }), 13);
  await page.getByText('Your flight to Berlin is confirmed', { exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'Your flight to Berlin is confirmed' })).toBeVisible();

  // A large picture named in many places fills only the first ones: each of them costs the window its whole address.
  await page.evaluate(([id, html]) => window.__previewEdit(id, { body_html: html }), [7, '<img src="cid:grande@studio" alt="">'.repeat(40)]);
  await page.getByText('Your monthly statement is ready', { exact: true }).first().click();
  const filled = () => iframe.evaluate((element) =>
    Array.from(element.contentDocument?.images ?? [], (image) => image.getAttribute('src').startsWith('data:'))); // The frame of the message before has no document any more.
  await expect.poll(async () => (await filled())[0], { message: 'A large picture is shown', timeout: 30_000 }).toBe(true);
  assert.equal((await filled()).at(-1), false, 'A large picture does not fill every place that names it');

  assert.deepEqual(errors, []);
  console.log('mail-html: all checks passed');
} finally {
  await browser?.close();
  server.kill();
}
