// Writing: what Google receives is read back, headers, recipients and files included.
import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { compose } from '../support/fake-google/index.mjs';
import { attachments, decoded, leaves, parseMime, text, words } from '../support/fake-google/mime.mjs';
import { assert, FRIEND, ME, OTHER, until } from '../support/live-app.mjs';
import { executable } from '../support/native-app.mjs';
import { ALBA, BRUNO, pdf } from './dati.mjs';

const CARLA = 'carla.blu@example.invalid';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const run = promisify(execFile);
const undo = (app, subject) => app.notices.getByRole('button', { name: new RegExp(`^Annulla: .*${subject}`) });
const body = (app) => app.field('Corpo del messaggio', app.composer);
const html = (message) => decoded(leaves(message.mime).find((part) => part.type === 'text/html')).toString('utf8');
const times = (app, subject) => app.google.outbox.filter((mail) => words(mail.message.mime.get('subject')) === subject).length;

/** The drafts the program keeps with this subject (a text or a pattern). */
const drafts = async (app, subject) => (await app.invoke('workspace_snapshot')).drafts.filter((d) => (subject.test ? subject.test(d.subject) : d.subject === subject));
/** The stored draft, once it is as `check` wants it: nothing here presses a button to save. */
const stored = (app, subject, check = () => true) => until(`the stored draft «${subject}»`, async () => (await drafts(app, subject)).find(check));
const discard = async (app, subject) => {
  await app.button('Elimina bozza', app.composer).click();
  await until(`«${subject}» is no longer a draft`, async () => !(await drafts(app, subject)).length);
};
/** The same for drafts that no composer has open. */
const forget = async (app, subject) => { for (const { id } of await drafts(app, subject)) await app.invoke('discard_draft', { id }); };
/** A failure still on screen would share one notice with the failure of this step. */
const failures = async (app) => (await app.invoke('workspace_snapshot')).undo_actions.filter((action) => action.status === 'failed').length;
const noFailure = (app) => until('no failed action is left', async () => {
  if (!(await failures(app))) return true;
  await app.button(/^Ignora (tutte|l’azione non riuscita)$/, app.notices).first().click({ timeout: 1000 });
});
const reopen = async (app, subject) => {
  await app.folder('Bozze');
  await app.page.getByRole('list', { name: 'Bozze' }).getByRole('button', { name: new RegExp(subject) }).click();
  // The draft opens with the caret in a field; the box of the recipients takes the focus once more a frame after it got
  // it (Ark's tags input), so nobody writes elsewhere before that frame has passed.
  await until('the caret is in the draft', () => app.composer.evaluate((panel) => panel.contains(document.activeElement) && document.activeElement.matches('input, textarea, [contenteditable="true"]')));
  await app.page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
};
const arrives = async (app, subject, more = {}) => {
  app.box.add(compose({ from: BRUNO, to: ALBA, subject, body: `Parole di Bruno su ${subject}.`, ...more }));
  await app.button('Sincronizza posta').click();
  await app.row(subject).first().waitFor({ timeout: 60000 });
};

/** Types as a person does, a paragraph for each line: `fill` would lose the line breaks. */
const type = async (app, ...lines) => {
  await body(app).click();
  await app.page.keyboard.type(lines.join('\n'));
};
const line = (app, words) => body(app).getByText(words, { exact: true });
const select = (app, words) => line(app, words).click({ clickCount: 3 });
const pick = async (app, button, item) => {
  await app.button(button, app.composer).click();
  await app.page.getByRole('menuitemradio', { name: item, exact: true }).click();
};
/** The right-click menu on a line of the text. */
const menu = async (app, words, item) => {
  await line(app, words).first().click({ button: 'right' });
  await app.page.getByRole('menuitem', { name: item, exact: true }).click();
};
/** What another program hands over: files dropped on the text, or a clipboard pasted into it. */
const give = (app, kinds, texts, files = []) => body(app).evaluate((element, { kinds, texts, files }) => {
  const data = new DataTransfer();
  for (const [kind, value] of Object.entries(texts)) data.setData(kind, value);
  for (const { name, type, base64 } of files) data.items.add(new File([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], name, { type }));
  const about = { bubbles: true, cancelable: true };
  for (const kind of kinds) element.dispatchEvent(kind === 'paste' ? new ClipboardEvent(kind, { ...about, clipboardData: data }) : new DragEvent(kind, { ...about, dataTransfer: data }));
}, { kinds, texts, files: files.map(({ bytes, ...file }) => ({ ...file, base64: bytes.toString('base64') })) });

// The menu of a row and the question at the exit are Windows' own (classes #32768 and #32770), out of
// reach for the page: found among the windows of the program, and answered with posted messages.
const [MENU, QUESTION] = ['#32768', '#32770'];
const windows = path.join(import.meta.dirname, '../support/win-windows.ps1');
const post = async (app, cls, ...messages) => (await run('pwsh', ['-NoProfile', '-Command', `
  $w = & '${windows}' windows ${app.session.child.pid} | ConvertFrom-Json | Where-Object cls -eq '${cls}' | Select-Object -First 1
  if ($w) { $w.hwnd; ${messages.map(([message, value]) => `& '${windows}' post $w.hwnd ${message} ${value}`).join('; ')} }`])).stdout.trim();
const answer = (app, cls, ...messages) => until(`Windows shows a ${cls}`, () => post(app, cls, ...messages));
const focused = (what, locator) => until(`the focus is on ${what}`, () => locator.evaluate((element) => element === document.activeElement));

export default [
  ['«Nuovo messaggio» dalla pagina Bozze vuota, dal tasto N e dalla tavolozza: chiuso intatto non lascia una bozza', async (app) => {
    const all = async () => (await app.invoke('workspace_snapshot')).drafts.length;
    await app.folder('Bozze');
    for (const start of [
      () => app.button(/^Nuovo messaggio/).and(app.page.locator(':not([data-compose-main])')).click(),
      () => app.page.keyboard.press('n'),
      async () => {
        await app.page.keyboard.press('Control+Shift+K');
        const palette = app.page.getByRole('dialog', { name: 'Palette comandi' });
        await palette.getByRole('combobox').fill('Nuovo messaggio');
        await palette.getByRole('option', { name: /Nuovo messaggio/ }).first().click();
      },
    ]) {
      await start();
      await app.composer.getByRole('heading', { name: 'Nuovo messaggio' }).waitFor();
      await until('the new message is a draft', async () => await all() === 1);
      await app.button('Salva e chiudi la bozza', app.composer).click();
      await until('nothing is left in the drafts', async () => await all() === 0);
    }
  }],
  ['Un messaggio nuovo con A, Cc e Ccn arriva a tutti e il Ccn non si vede', async (app) => {
    await app.write({ to: FRIEND, cc: CARLA, bcc: OTHER, subject: 'Prova d’invio però', body: 'Città, caffè e 15 €.' });
    await app.send();
    const { from, to, message, via } = await app.sent('Prova d’invio però');
    assert.equal(via, 'api');
    assert.equal(from, ME);
    assert.deepEqual([...to].sort(), [FRIEND, CARLA, OTHER].sort());
    assert.equal(message.mime.get('bcc'), '');
    assert.match(text(message.mime), /Città, caffè e 15 €\./);
    assert.match(words(message.mime.get('from')), /alba\.neri@example\.invalid/);
    assert.doesNotMatch(words(message.mime.get('from')), /^"?You\b/);
    assert.equal(app.google.mailbox(FRIEND).find('Prova d’invio però').length, 1);
    await app.folder('Inviati');
    await app.row('Prova d’invio però').first().waitFor();
  }],
  ['Annullare l’invio riapre il messaggio e non parte nulla', async (app) => {
    await app.write({ to: FRIEND, subject: 'Ripensamento', body: 'Da non mandare ancora.' });
    await app.send();
    await undo(app, 'Ripensamento').click();
    await app.composer.getByText('Da non mandare ancora.').waitFor();
    await app.page.waitForTimeout(6500);
    assert.equal(times(app, 'Ripensamento'), 0);
    await app.send();
    await app.sent('Ripensamento');
    await app.page.waitForTimeout(3000);
    assert.equal(times(app, 'Ripensamento'), 1);
  }],
  ['«Rispondi» resta nella conversazione e cita il messaggio', async (app) => {
    await app.folder('Posta in arrivo');
    await app.open('Da rispondere');
    await app.command('Rispondi');
    await body(app).fill('Ecco la risposta.');
    await app.send();
    const { to, message } = await app.sent('Re: Da rispondere');
    const original = app.box.one('Da rispondere');
    assert.deepEqual([...to], [FRIEND]);
    assert.equal(message.mime.get('in-reply-to'), original.mime.get('message-id'));
    assert.match(message.mime.get('references'), new RegExp(original.mime.get('message-id').replace(/[.$]/g, '\\$&')));
    assert.match(text(message.mime), /Ecco la risposta\./);
    assert.match(text(message.mime), /Testo di «Da rispondere»/);
    assert.match(text(message.mime), /ha scritto:/);
  }],
  ['Il tasto R risponde, e la risposta porta i riferimenti di tutta la conversazione', async (app) => {
    await arrives(app, 'Quarto giro', { id: 'giro-3@example.invalid', inReplyTo: 'giro-2@example.invalid', references: 'giro-1@example.invalid> <giro-2@example.invalid' });
    await app.open('Quarto giro');
    await app.page.keyboard.press('r');
    await body(app).fill('Con il tasto R.');
    await app.send();
    const { to, message } = await app.sent('Re: Quarto giro');
    assert.deepEqual(to, [FRIEND]);
    assert.equal(message.mime.get('references'), '<giro-1@example.invalid> <giro-2@example.invalid> <giro-3@example.invalid>');
  }],
  ['«Rispondi» su un messaggio inviato scrive a chi lo ha ricevuto', async (app) => {
    app.box.add(compose({ from: ALBA, to: BRUNO, subject: 'Mandato da me', body: 'Ti aspetto.' }), { labels: ['\\Sent'], flags: ['\\Seen'] });
    await app.button('Sincronizza posta').click();
    await app.folder('Inviati');
    await app.row('Mandato da me').first().waitFor({ timeout: 60000 });
    await app.open('Mandato da me');
    await app.command('Rispondi');
    await body(app).fill('Aggiungo una cosa.');
    await app.send();
    assert.deepEqual((await app.sent('Re: Mandato da me')).to, [FRIEND]);
  }],
  ['«Rispondi a tutti» scrive a tutti meno che a sé', async (app) => {
    await app.folder('Posta in arrivo');
    await app.open('A tutti quanti');
    await app.command('Rispondi a tutti');
    await body(app).fill('Rispondo a tutti.');
    await app.send();
    const { to } = await app.sent('Re: A tutti quanti');
    assert.ok(to.includes(FRIEND) && to.includes(CARLA), to.join());
    assert.ok(!to.includes(ME), to.join());
  }],
  ['«Inoltra» manda il testo e l’allegato', async (app) => {
    await app.folder('Posta in arrivo');
    await app.open('Da inoltrare');
    await app.command('Inoltra');
    await app.composer.getByRole('combobox', { name: 'A', exact: true }).fill(CARLA);
    await app.send();
    const { message } = await until('the forwarded message', () => app.google.outbox.find((mail) => /Da inoltrare/.test(words(mail.message.mime.get('subject')))));
    assert.match(words(message.mime.get('subject')), /^(Fwd|I|Fw): Da inoltrare$/);
    const [file] = attachments(message.mime);
    assert.ok(file, 'the attachment is not there');
    const [original] = attachments(app.box.one('Da inoltrare').mime);
    assert.ok(decoded(file).equals(decoded(original)), 'the attachment changed');
    assert.match(text(message.mime), /Testo di «Da inoltrare»/);
    assert.doesNotMatch(text(message.mime), /wrote:/);
  }],
  ['Tasto destro sulla riga: «Rispondi», «Rispondi a tutti» e «Inoltra»', async (app) => {
    await arrives(app, 'Dal tasto destro', { to: `${ALBA}, Carla Blu <${CARLA}>` });
    for (const [place, subject, people] of [[1, 'Re: Dal tasto destro', [FRIEND]], [2, 'Re: Dal tasto destro', [FRIEND, CARLA]], [3, /^(Fwd|I|Fw): Dal tasto destro$/, []]]) {
      await app.row('Dal tasto destro').first().locator('[data-mail-open]').click({ button: 'right' });
      await answer(app, MENU, ...Array(place).fill([0x100, 40]), [0x100, 13]); // WM_KEYDOWN: Down, then Enter
      await app.composer.waitFor();
      const draft = await stored(app, subject, (d) => (`${d.to},${d.cc}`.match(/[\w.]+@[\w.]+/g) ?? []).sort().join() === [...people].sort().join());
      assert.match(draft.quote, /Parole di Bruno su Dal tasto destro/);
      await discard(app, subject);
    }
  }],
  ['Un indirizzo premuto in un messaggio, o in un altro programma, apre un messaggio già compilato', async (app) => {
    const link = (subject) => `mailto:${CARLA}?cc=${OTHER}&bcc=${FRIEND}&subject=${encodeURIComponent(subject)}&body=${encodeURIComponent('Testo già pronto')}`;
    const filled = async (subject) => {
      await app.composer.getByText('Testo già pronto').waitFor();
      const draft = await stored(app, subject);
      assert.deepEqual([draft.to, draft.cc, draft.bcc], [CARLA, OTHER, FRIEND]);
      await discard(app, subject);
    };
    await arrives(app, 'Con un indirizzo', { html: `<p>Per il preventivo <a href="${link('Dal collegamento').replaceAll('&', '&amp;')}">scrivi a Carla</a>.</p>` });
    await app.open('Con un indirizzo');
    await app.page.frameLocator('iframe[title="Contenuto del messaggio"]').getByText('scrivi a Carla').click();
    await filled('Dal collegamento');
    // As Windows does with a mail address: it starts the program again, which gives the address to the one that runs.
    await run(executable(), [link('Dal browser')], { env: { ...process.env, QAMILLE_DATA: app.session.data }, timeout: 30000 });
    await filled('Dal browser');
  }],
  ['Una bozza si salva, si riapre e si elimina', async (app) => {
    await app.write({ to: FRIEND, subject: 'Bozza da riprendere', body: 'Metà  del testo' });
    await app.button('Salva e chiudi la bozza', app.composer).click();
    await reopen(app, 'Bozza da riprendere');
    await app.page.getByText('Le bozze restano su questo computer finché non le invii.').waitFor();
    await app.composer.getByText('Metà del testo').waitFor();
    assert.match(await app.field('Corpo del messaggio', app.composer).evaluate((node) => node.textContent), /Metà[ \u00a0]{2}del testo/);
    assert.equal(await app.field('Oggetto', app.composer).inputValue(), 'Bozza da riprendere');
    await discard(app, 'Bozza da riprendere');
  }],
  ['Una bozza eliminata torna con «Annulla» e con Ctrl+Z', async (app) => {
    await app.write({ to: FRIEND, subject: 'Bozza ripescata', body: 'Non buttarmi' });
    await stored(app, 'Bozza ripescata', (d) => d.body.includes('Non buttarmi'));
    for (const back of [() => undo(app, 'Bozza ripescata').click(), () => app.page.keyboard.press('Control+z')]) {
      await discard(app, 'Bozza ripescata');
      await back();
      assert.match((await stored(app, 'Bozza ripescata')).body, /Non buttarmi/);
      await app.composer.getByText('Non buttarmi').waitFor();
    }
    await discard(app, 'Bozza ripescata');
  }],
  ['Il testo si salva da solo mentre si scrive, ed Esc riduce la bozza', async (app) => {
    await app.write({ subject: 'Da sola', body: 'Prima parte' });
    await stored(app, 'Da sola', (d) => d.body.includes('Prima parte'));
    await body(app).press('End');
    await app.page.keyboard.type(' e seconda');
    await app.page.keyboard.press('Escape');
    await app.composer.waitFor({ state: 'hidden' });
    await stored(app, 'Da sola', (d) => d.body.includes('Prima parte e seconda'));
    await app.page.getByRole('tab', { name: 'Da sola', exact: true }).click();
    await app.composer.getByText('Prima parte e seconda').waitFor();
    await discard(app, 'Da sola');
  }],
  ['Le schede delle bozze: frecce, Home, Fine e Invio; croce, clic centrale e Canc chiudono e salvano', async (app) => {
    const titles = ['Scheda uno', 'Scheda due', 'Scheda tre'];
    for (const subject of titles) await app.write({ subject });
    const [one, two, three] = titles.map((name) => app.page.getByRole('tab', { name, exact: true }));
    const tabs = app.page.getByRole('tablist', { name: 'Schede delle bozze' }).getByRole('tab');
    await three.click();
    await app.composer.waitFor({ state: 'hidden' });
    for (const [key, tab] of [['Home', tabs.first()], ['End', three], ['ArrowLeft', two], ['ArrowLeft', one], ['ArrowRight', two]]) {
      await app.page.keyboard.press(key);
      await focused(`the tab after ${key}`, tab);
    }
    await app.page.keyboard.press('Enter');
    await until('Enter opens the second draft', async () => await app.field('Oggetto', app.composer).inputValue() === 'Scheda due');
    await app.button('Salva e chiudi Scheda uno').click();
    await one.waitFor({ state: 'hidden' });
    await two.click({ button: 'middle' });
    await two.waitFor({ state: 'hidden' });
    await three.focus();
    await app.page.keyboard.press('Delete');
    await three.waitFor({ state: 'hidden' });
    for (const subject of titles) {
      assert.equal((await drafts(app, subject)).length, 1, `«${subject}» is not in the drafts`);
      await forget(app, subject);
    }
  }],
  ['Bozza cambiata altrove: «Salva modifiche come nuova bozza» e «Scarta solo le modifiche locali e chiudi»', async (app) => {
    const subject = 'Cambiata altrove';
    const behind = async (draft, words) => app.invoke('save_draft', { draft: { ...draft, body: `<p>${words}</p>` }, importLeaseIds: [] });
    const goesOn = async (words) => { await body(app).press('End'); await app.page.keyboard.type(words); };
    await app.write({ subject, body: 'Testo mio' });
    await behind(await stored(app, subject, (d) => d.body.includes('Testo mio')), 'Testo di altri');
    await goesOn(' che continua');
    await app.button('Salva modifiche come nuova bozza', app.composer).click();
    const copy = await stored(app, subject, (d) => d.body.includes('Testo mio che continua'));
    await stored(app, subject, (d) => d.id !== copy.id && d.body.includes('Testo di altri'));
    await app.composer.getByText('Testo mio che continua').waitFor();
    await behind(copy, 'Ancora di altri');
    await goesOn(' invano');
    await app.button('Scarta solo le modifiche locali e chiudi', app.composer).click();
    await app.composer.waitFor({ state: 'hidden' });
    const left = await drafts(app, subject);
    assert.deepEqual(left.map((d) => d.body.replace(/<[^>]*>/g, '')).sort(), ['Ancora di altri', 'Testo di altri']);
    await forget(app, subject);
  }],
  ['«Riduci la bozza» la tiene nelle schede', async (app) => {
    await app.write({ subject: 'Ridotta', body: 'Aspetto qui' });
    await app.button('Riduci la bozza', app.composer).click();
    await app.page.getByRole('tab', { name: 'Ridotta' }).click();
    await app.composer.getByText('Aspetto qui').waitFor();
    await discard(app, 'Ridotta');
  }],
  ['Destinatari in targhette: Invio, virgola, punto e virgola e incolla; croce, Backspace e Canc le tolgono', async (app) => {
    const people = (...names) => names.map((name) => `${name}@example.invalid`);
    const holds = (...names) => stored(app, 'Targhette', (d) => (d.to.match(/[\w.]+@[\w.]+/g) ?? []).join() === people(...names).join());
    await app.write({ subject: 'Targhette' });
    const to = app.composer.getByRole('combobox', { name: 'A', exact: true });
    await to.click();
    for (const [name, key] of [['uno', 'Enter'], ['due', ','], ['tre', ';']]) {
      await app.page.keyboard.type(`${name}@example.invalid`);
      await app.page.keyboard.press(key);
    }
    await run('pwsh', ['-NoProfile', '-Command', `Set-Clipboard '${people('quattro', 'cinque').join(', ')}'`]);
    await app.page.keyboard.press('Control+v');
    await holds('uno', 'due', 'tre', 'quattro', 'cinque');
    await app.button('Rimuovi uno@example.invalid', app.composer).click();
    await to.click();
    await app.page.keyboard.press('Backspace');
    await holds('due', 'tre', 'quattro');
    await app.page.keyboard.press('ArrowLeft');
    await app.page.keyboard.press('Delete');
    await holds('due', 'tre');
    await discard(app, 'Targhette');
  }],
  ['Un indirizzo sbagliato ferma «Invia» finché non lo si corregge', async (app) => {
    await app.write({ to: 'mario@', subject: 'Indirizzo storto', body: 'Arrivo lo stesso.' });
    const send = app.button('Invia', app.composer);
    if (await send.isEnabled()) {
      await send.click();
      // The error stays until it is closed: every button of the draft is still in reach.
      await app.button(/^Chiudi la notifica: .*mario@/).waitFor();
      for (const name of ['Allega file', 'Elimina bozza']) await app.button(name, app.composer).click({ trial: true });
    }
    await app.composer.getByRole('button', { name: /^Rimuovi mario@/ }).click();
    await app.composer.getByRole('combobox', { name: 'A', exact: true }).fill(FRIEND);
    await app.send();
    assert.deepEqual((await app.sent('Indirizzo storto')).to, [FRIEND]);
    assert.equal(times(app, 'Indirizzo storto'), 1);
  }],
  ['Senza oggetto e senza il file promesso «Invia» fa una sola domanda, e parte solo ciò che si conferma', async (app) => {
    const question = app.page.getByRole('dialog', { name: 'Vuoi controllare il messaggio?' });
    const noSubject = question.getByText('Il messaggio non ha un oggetto.');
    const noFile = question.getByText('Il testo parla di un allegato, ma la bozza non contiene file.');
    await app.write({ to: FRIEND, body: 'In allegato il contratto.' });
    await app.send();
    await noSubject.waitFor();
    await noFile.waitFor();
    await until('the focus is on the first correction', () => app.button('Allega file', question).evaluate((node) => node === document.activeElement));
    await app.page.keyboard.press('Escape');
    await question.waitFor({ state: 'hidden' });
    await body(app).getByText('In allegato il contratto.').waitFor();
    await app.send();
    await app.button('Aggiungi oggetto', question).click();
    await until('the focus is in the subject', () => app.field('Oggetto', app.composer).evaluate((node) => node === document.activeElement));
    await app.page.keyboard.type('Domanda prima di inviare');
    await app.send();
    await noFile.waitFor();
    assert.equal(await noSubject.count(), 0, 'the subject is there now');
    await app.button('Invia comunque', question).dblclick();
    await app.sent('Domanda prima di inviare');
    assert.equal(times(app, 'Domanda prima di inviare'), 1);
  }],
  ['Un nome con le parentesi scelto dai suggerimenti riceve il messaggio', async (app) => {
    await arrives(app, 'Dalla Acme', { from: '"Mario Rossi (Acme)" <mario.rossi@example.invalid>' });
    await app.write({ subject: 'Per la Acme', body: 'Buongiorno Mario.' });
    await app.composer.getByRole('combobox', { name: 'A', exact: true }).pressSequentially('mario');
    await app.page.getByRole('option', { name: /Mario Rossi/ }).first().click();
    await app.send();
    const { to, message } = await app.sent('Per la Acme');
    assert.deepEqual(to, ['mario.rossi@example.invalid']);
    assert.match(words(message.mime.get('to')), /Mario Rossi \(Acme\)/);
  }],
  ['Grassetto, corsivo, sottolineato, elenchi e «Formato blocco» arrivano come si vedono, dai pulsanti e dai tasti', async (app) => {
    const marks = [['Grassetto', 'Control+b', 'strong'], ['Corsivo', 'Control+i', 'em'], ['Sottolineato', 'Control+u', 'u'], ['Elenco puntato', 'Control+Alt+o', 'ul'], ['Elenco numerato', 'Control+Shift+o', 'ol']];
    const blocks = [...[1, 2, 3, 4, 5, 6].map((level) => [`Titolo ${level}`, `h${level}`]), ['Citazione', 'blockquote'], ['Blocco codice', 'pre']];
    await app.write({ to: FRIEND, subject: 'Con la formattazione' });
    await type(app, ...marks.map(([name]) => `${name} dal pulsante`), ...marks.map(([name]) => `${name} dai tasti`), ...blocks.map(([name]) => `Riga ${name}`), 'Riga Paragrafo');
    for (const [name, keys] of marks) {
      await select(app, `${name} dal pulsante`);
      await app.button(name, app.composer).click();
      await select(app, `${name} dai tasti`);
      await app.page.keyboard.press(keys);
    }
    for (const [name] of blocks) {
      await select(app, `Riga ${name}`);
      await pick(app, 'Formato blocco', name);
    }
    await select(app, 'Riga Paragrafo');
    await pick(app, 'Formato blocco', 'Titolo 1');
    await body(app).getByRole('heading', { name: 'Riga Paragrafo' }).waitFor();
    await pick(app, 'Formato blocco', 'Paragrafo');
    await app.send();
    const page = html((await app.sent('Con la formattazione')).message);
    const wraps = (tag, words) => assert.match(page, new RegExp(`<${tag}\\b[^>]*>(?:\\s*<[a-z]+[^>]*>)*\\s*${words}`));
    for (const [name, , tag] of marks) for (const way of ['dal pulsante', 'dai tasti']) wraps(tag, `${name} ${way}`);
    for (const [name, tag] of blocks) wraps(tag, `Riga ${name}`);
    assert.match(page, /<p\b[^>]*>\s*Riga Paragrafo/);
  }],
  ['«Rimuovi formato», «Annulla» e «Ripeti» nel testo, anche con Ctrl+Shift+R, Ctrl+Z e Ctrl+Y', async (app) => {
    const bold = (is) => stored(app, 'Avanti e indietro', (d) => d.body.includes('Una prova') && d.body.includes('<strong') === is);
    await app.write({ subject: 'Avanti e indietro', body: 'Una prova' });
    await select(app, 'Una prova');
    await app.button('Grassetto', app.composer).click();
    await bold(true);
    const press = (name) => () => app.button(name, app.composer).click();
    const keys = (name) => () => app.page.keyboard.press(name);
    // Undoing leaves only the caret: what the shortcut clears is selected again.
    const clear = async () => { await select(app, 'Una prova'); await app.page.keyboard.press('Control+Shift+R'); };
    for (const [name, does, is] of [
      ...[['Rimuovi formato', false], ['Annulla', true], ['Ripeti', false]].map(([name, is]) => [`«${name}»`, press(name), is]),
      ...[['Control+z', true], ['Control+y', false], ['Control+z', true]].map(([name, is]) => [name, keys(name), is]),
      ['Control+Shift+R', clear, false],
    ]) {
      const selected = await app.page.evaluate(() => `«${getSelection()}» selected, the focus on ${document.activeElement?.getAttribute('aria-label')}`);
      await does();
      await bold(is).catch((error) => { throw new Error(`${name} did nothing with ${selected}: ${error.message}`); });
    }
    await discard(app, 'Avanti e indietro');
  }],
  ['«Collegamento»: si inserisce, si corregge e si toglie, dal pulsante, da Ctrl+K e dal tasto destro', async (app) => {
    const dialog = app.page.getByRole('dialog', { name: /collegamento/i });
    const address = dialog.getByRole('textbox', { name: /^Indirizzo web/ });
    await app.write({ to: FRIEND, subject: 'Con i collegamenti' });
    await type(app, 'Primo', 'Secondo', 'Terzo');
    await select(app, 'Primo');
    await app.button('Collegamento', app.composer).click();
    await address.fill('https://example.invalid/sbagliato');
    await dialog.getByRole('textbox', { name: 'Testo visualizzato' }).fill('Prima pagina');
    await dialog.getByRole('textbox', { name: 'Titolo', exact: true }).fill('Suggerimento');
    await app.choose('Apri collegamento in', 'Stessa finestra', dialog);
    await app.button('Inserisci', dialog).click();
    for (const name of ['Secondo', 'Terzo']) {
      await select(app, name);
      await app.page.keyboard.press('Control+k');
      await address.fill('https://example.invalid/da-togliere');
      await app.button('Inserisci', dialog).click();
      await body(app).getByRole('link', { name }).waitFor();
    }
    await menu(app, 'Prima pagina', 'Proprietà collegamento');
    await address.fill('https://example.invalid/giusto');
    await dialog.getByRole('textbox', { name: 'Testo visualizzato' }).fill('Pagina giusta');
    await app.button('Applica', dialog).click();
    await line(app, 'Secondo').click();
    await app.page.keyboard.press('Control+k');
    await app.button('Rimuovi collegamento', dialog).click();
    await menu(app, 'Terzo', 'Rimuovi collegamento');
    await app.send();
    const page = html((await app.sent('Con i collegamenti')).message);
    const [link, ...others] = page.match(/<a\b[^>]*>[^<]*/g) ?? [];
    assert.equal(others.length, 0, page);
    for (const part of ['href="https://example.invalid/giusto"', 'title="Suggerimento"', 'target="_self"', '>Pagina giusta']) assert.ok(link?.includes(part), `${part} is not in ${link}`);
    assert.match(page, /Secondo[^]*Terzo/);
  }],
  ['«Formato incolla»: testo semplice, pulito, com’è, o chiesto ogni volta', async (app) => {
    await app.write({ subject: 'Incollato' });
    const paste = async (name) => {
      await give(app, ['paste'], { 'text/html': `<p>Da ${name} <b>grasso</b> <span style="color: #ff0000">rosso</span> fino a ${name}</p>`, 'text/plain': `Da ${name} grasso rosso fino a ${name}` });
    };
    const newLine = async () => { await app.page.keyboard.press('Control+End'); await app.page.keyboard.press('Enter'); };
    await type(app, 'Inizio');
    for (const [name, choice] of [['uno', 'Testo semplice'], ['due', 'Pulisci formato'], ['tre', 'Mantieni formato'], ['quattro', 'Chiedi ogni volta']]) {
      await pick(app, 'Formato incolla', choice);
      await newLine();
      await paste(name);
    }
    const question = app.composer.getByRole('group', { name: 'Come vuoi incollare il contenuto?' });
    await app.button('Pulisci formato', question).click();
    await newLine();
    await paste('cinque');
    await app.button('Annulla', question).click();
    const { body: page } = await stored(app, 'Incollato', (d) => d.body.includes('fino a quattro'));
    const pasted = (name) => { const [part] = page.match(new RegExp(`Da ${name} .*?fino a ${name}`, 's')) ?? ['']; return [/<(strong|b)\b/.test(part), /color/.test(part)]; };
    assert.deepEqual({ uno: pasted('uno'), due: pasted('due'), tre: pasted('tre'), quattro: pasted('quattro') }, { uno: [false, false], due: [true, false], tre: [true, true], quattro: [true, false] }, page);
    assert.doesNotMatch(page, /cinque/);
    await discard(app, 'Incollato');
  }],
  ['Tasto destro nel testo: «Copia», «Taglia», «Rimuovi formato» e «Seleziona tutto»', async (app) => {
    await app.write({ subject: 'Con il tasto destro' });
    await type(app, 'Prima riga', 'Seconda riga', 'Terza riga');
    await select(app, 'Prima riga');
    await menu(app, 'Prima riga', 'Copia');
    await until('the line is in the clipboard', async () => await app.clipboard() === 'Prima riga');
    await select(app, 'Seconda riga');
    await menu(app, 'Seconda riga', 'Taglia');
    await until('the cut line is in the clipboard', async () => await app.clipboard() === 'Seconda riga');
    await stored(app, 'Con il tasto destro', (d) => d.body.includes('Terza riga') && !d.body.includes('Seconda riga'));
    await select(app, 'Terza riga');
    await app.button('Grassetto', app.composer).click();
    await stored(app, 'Con il tasto destro', (d) => d.body.includes('<strong'));
    await menu(app, 'Terza riga', 'Rimuovi formato');
    await stored(app, 'Con il tasto destro', (d) => d.body.includes('Terza riga') && !d.body.includes('<strong'));
    await menu(app, 'Prima riga', 'Seleziona tutto');
    await app.page.keyboard.press('Control+b');
    await stored(app, 'Con il tasto destro', (d) => /<strong>Prima riga/.test(d.body) && /<strong>Terza riga/.test(d.body));
    await discard(app, 'Con il tasto destro');
  }],
  ['Tasto destro nel testo: «Incolla» mette ciò che si è copiato', async (app) => {
    await app.write({ subject: 'Incolla dal menu', body: 'Qui: ' });
    await run('pwsh', ['-NoProfile', '-Command', "Set-Clipboard 'copiato altrove'"]);
    await body(app).press('End');
    await menu(app, 'Qui:', 'Incolla');
    await stored(app, 'Incolla dal menu', (d) => d.body.includes('copiato altrove'));
    await discard(app, 'Incolla dal menu');
  }],
  ['Ctrl+F e Ctrl+H: «Trova e sostituisci» cambia solo ciò che si chiede', async (app) => {
    const search = app.composer.getByRole('search', { name: 'Trova e sostituisci' });
    const holds = (words) => stored(app, 'Trova', (d) => d.body.includes(words));
    await app.write({ subject: 'Trova', body: 'gatto Gatto cane gatto' });
    await body(app).press('Control+f');
    await app.field('Trova nel documento…', search).fill('gatto');
    await search.getByText('1 di 3').waitFor();
    await app.button('Maiuscole/minuscole', search).click();
    await search.getByText('1 di 2').waitFor();
    await app.button('Risultato successivo', search).click();
    await search.getByText('2 di 2').waitFor();
    await app.button('Risultato precedente', search).click();
    await search.getByText('1 di 2').waitFor();
    await app.button('Mostra sostituzione', search).click();
    await app.field('Sostituisci con…', search).fill('topo');
    await app.button('Sostituisci', search).click();
    await holds('topo Gatto cane gatto');
    await app.button('Chiudi ricerca', search).click();
    await search.waitFor({ state: 'hidden' });
    await body(app).press('Control+h');
    await app.field('Trova nel documento…', search).fill('gatto');
    await app.field('Sostituisci con…', search).fill('lupo');
    const exact = app.button('Maiuscole/minuscole', search);
    if (await exact.getAttribute('aria-pressed') === 'true') await exact.click();
    await search.getByText('1 di 2').waitFor();
    await app.button('Sostituisci tutto', search).click();
    await holds('topo lupo cane lupo');
    await app.field('Sostituisci con…', search).press('Escape');
    await search.waitFor({ state: 'hidden' });
    await discard(app, 'Trova');
  }],
  ['Schermo intero, tabella, maiuscole e minuscole dai soli tasti', async (app) => {
    const full = app.page.locator('[data-slot="rich-text-editor"][data-fullscreen]');
    await app.write({ subject: 'Solo tasti', body: 'Testo Misto' });
    await body(app).press('Control+Shift+F');
    await full.waitFor();
    await app.page.keyboard.press('Escape');
    await full.waitFor({ state: 'hidden' });
    await app.composer.waitFor();
    for (const [keys, words] of [['Control+Shift+U', 'TESTO MISTO'], ['Control+Shift+L', 'testo misto']]) {
      await body(app).getByText(/testo misto/i).click({ clickCount: 3 });
      await app.page.keyboard.press(keys);
      await stored(app, 'Solo tasti', (d) => d.body.includes(words));
    }
    await body(app).press('Control+Shift+E');
    const dialog = app.page.getByRole('dialog', { name: 'Tabella' });
    await dialog.getByLabel('Colonne', { exact: true }).fill('4');
    await dialog.getByLabel('Righe', { exact: true }).fill('2');
    await app.button('Inserisci', dialog).click();
    const { body: page } = await stored(app, 'Solo tasti', (d) => d.body.includes('<table'));
    assert.deepEqual([page.match(/<tr\b/g).length, page.match(/<t[dh]\b/g).length], [2, 8]);
    await discard(app, 'Solo tasti');
  }],
  ['Un’immagine nel testo (Ctrl+Shift+I) arriva dentro il messaggio, dove Gmail la mostra', async (app) => {
    await app.write({ to: FRIEND, subject: 'Con un’immagine', body: 'Ecco il logo.' });
    await body(app).press('Control+Shift+I');
    const dialog = app.page.getByRole('dialog', { name: 'Immagine' });
    await dialog.locator('input[type="file"]').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: PNG });
    await until('the picture is read', async () => /^data:image\/png/.test(await dialog.getByRole('textbox', { name: /^URL immagine/ }).inputValue()));
    await dialog.getByRole('textbox', { name: 'Testo alternativo' }).fill('Logo dello studio');
    await app.button('Inserisci', dialog).click();
    await body(app).getByRole('img', { name: 'Logo dello studio' }).waitFor();
    await app.send();
    const { message } = await app.sent('Con un’immagine');
    const [image] = html(message).match(/<img\b[^>]*>/) ?? [''];
    assert.match(image, /alt="Logo dello studio"/);
    const picture = leaves(message.mime).find((part) => part.get('content-id') === `<${image.match(/src="cid:([^"]+)"/)?.[1]}>`);
    assert.ok(picture, `no part for ${image.slice(0, 200)}`);
    assert.ok(decoded(picture).equals(PNG), 'the picture changed');
  }],
  ['Firma: «Ultima usata» segue l’ultima scelta, anche «Nessuna firma»', async (app) => {
    const { id } = await app.invoke('save_signature', { signature: { id: 0, name: 'Firma di prova', body: '<p>Alba Neri, studio di prova</p>', modified: 0, html: true } });
    try {
      for (const [subject, choice, sees] of [['Prima firma', 'Firma di prova', /studio di prova/], ['Senza firma', 'Nessuna firma', null]]) {
        await app.write({ to: FRIEND, subject, body: 'Testo.' });
        await app.choose('Firma', choice, app.composer);
        await app.send();
        const { message } = await app.sent(subject);
        assert.equal(/studio di prova/.test(text(message.mime)), !!sees);
        const next = `Dopo ${subject}`;
        await app.write({ subject: next });
        const draft = await stored(app, next);
        assert.equal(draft.signature_id ?? null, sees ? id : null, `the message after «${choice}»`);
        await discard(app, next);
      }
    } finally { await app.invoke('delete_signature', { id }); }
  }],
  ['«Posizione della firma» la mette dopo il testo o in fondo, e «Messaggio citato» si apre', async (app) => {
    const { id } = await app.invoke('save_signature', { signature: { id: 0, name: 'Firma in posizione', body: '<p>Alba Neri, in posizione</p>', modified: 0, html: true } });
    try {
      await arrives(app, 'Da firmare');
      const orders = [['Firma in fondo', 'In fondo alla conversazione', ['Mia risposta', 'Parole di Bruno', 'Alba Neri, in posizione']], ['Firma dopo il testo', 'Dopo il mio testo', ['Mia risposta', 'Alba Neri, in posizione', 'Parole di Bruno']]];
      for (const [subject, choice] of orders) {
        await app.open('Da firmare');
        await app.command('Rispondi');
        await app.field('Oggetto', app.composer).fill(subject);
        await body(app).fill('Mia risposta');
        await app.choose('Firma', 'Firma in posizione', app.composer);
        await app.choose('Posizione della firma', choice, app.composer);
        const quote = app.composer.locator('pre', { hasText: 'Parole di Bruno su Da firmare' });
        assert.ok(!(await quote.isVisible()), 'the quote is already open');
        await app.button('Messaggio citato', app.composer).click();
        await quote.waitFor();
        await app.button('Messaggio citato', app.composer).click();
        await quote.waitFor({ state: 'hidden' });
        await app.send();
      }
      for (const [subject, , order] of orders) {
        const page = html((await app.sent(subject)).message);
        const at = order.map((words) => page.indexOf(words));
        assert.ok(at[0] >= 0 && at[0] < at[1] && at[1] < at[2], `«${subject}»: ${at.join()} in ${page}`);
      }
    } finally { await app.invoke('delete_signature', { id }); }
  }],
  ['File trascinati dal computer e immagini incollate partono come allegati; «Rimuovi» ne toglie uno', async (app) => {
    const [report, extra] = [pdf('Relazione'), Buffer.from('Da non mandare')];
    const listed = (name) => { const remove = app.composer.getByRole('button', { name }); return until(`${name} is attached`, async () => await remove.isEnabled() && remove); };
    await app.write({ to: FRIEND, subject: 'Con i file', body: 'Vedi allegati.' });
    await give(app, ['dragenter', 'dragover', 'drop'], {}, [{ name: 'relazione però.pdf', type: 'application/pdf', bytes: report }, { name: 'appunti.txt', type: 'text/plain', bytes: extra }]);
    await listed(/^Rimuovi .*relazione/);
    await (await listed(/^Rimuovi .*appunti/)).click();
    await give(app, ['paste'], {}, [{ name: 'image.png', type: 'image/png', bytes: PNG }]);
    await listed(/^Rimuovi .*image/);
    await app.send();
    const files = attachments((await app.sent('Con i file')).message.mime).map(decoded);
    assert.equal(files.length, 2);
    for (const bytes of [report, PNG]) assert.ok(files.some((file) => file.equals(bytes)), 'a file is missing or changed');
  }],
  ['Un messaggio trascinato nella bozza parte come allegato', async (app) => {
    await app.folder('Posta in arrivo');
    await app.write({ to: FRIEND, subject: 'Con un messaggio allegato', body: 'Vedi allegato.' });
    await app.row('Contratto firmato').locator('[data-mail-open]').dragTo(body(app), { sourcePosition: { x: 12, y: 12 } });
    await app.composer.getByRole('button', { name: /^Rimuovi .*\.eml$/ }).waitFor();
    await app.send();
    const { message } = await app.sent('Con un messaggio allegato');
    assert.equal(attachments(message.mime).length, 1);
  }],
  ['Un destinatario rifiutato da Google si legge e il testo non si perde', async (app) => {
    await noFailure(app);
    app.google.refusedRecipients.add('nessuno@example.invalid');
    await app.write({ to: 'nessuno@example.invalid', subject: 'Verso nessuno', body: 'Testo da non perdere' });
    await app.send();
    await app.notices.getByText(/Impossibile confermare/).waitFor({ timeout: 40000 });
    await app.button('Ignora l’azione non riuscita', app.notices).first().click();
    await reopen(app, 'Verso nessuno');
    await app.composer.getByText('Testo da non perdere').waitFor();
    await discard(app, 'Verso nessuno');
  }],
  ['«Ignora tutte» chiude insieme gli avvisi di più invii falliti, e le bozze restano', async (app) => {
    const subjects = ['Primo rifiutato', 'Secondo rifiutato'];
    await noFailure(app);
    app.google.refusedRecipients.add('nessuno@example.invalid');
    for (const subject of subjects) {
      await app.write({ to: 'nessuno@example.invalid', subject, body: 'Da tenere' });
      await app.send();
    }
    await app.notices.getByText('2 azioni non confermate').waitFor({ timeout: 40000 });
    // The notice stays until it is closed, and does not cover the buttons of a draft.
    await app.write({ subject: 'Sotto gli avvisi' });
    await discard(app, 'Sotto gli avvisi');
    await app.button('Ignora tutte', app.notices).click();
    await until('one press closes them all', async () => !(await failures(app)));
    for (const subject of subjects) {
      assert.match((await stored(app, subject)).body, /Da tenere/);
      await forget(app, subject);
    }
  }],
  ['Se la rete cade mentre Google riceve, la bozza si può ancora correggere e rimandare', async (app) => {
    const { google } = app;
    await noFailure(app);
    await app.write({ to: FRIEND, subject: 'Consegna incerta', body: 'Forse arrivato' });
    // The whole message is out and the answer never comes: here nothing was delivered.
    google.deliver = (_, raw) => { for (const socket of google.sockets) socket.destroy(); return { id: 1n, thread: 1n, mime: parseMime(raw) }; };
    try {
      await app.send();
      await app.notices.getByText('Invio da verificare').waitFor({ timeout: 40000 });
      assert.equal(times(app, 'Consegna incerta'), 1, 'an uncertain message is not sent again without asking');
    } finally {
      delete google.deliver;
      google.outbox = google.outbox.filter((mail) => words(mail.message.mime.get('subject')) !== 'Consegna incerta');
    }
    await app.button('Ignora l’azione non riuscita', app.notices).first().click();
    await reopen(app, 'Consegna incerta');
    await body(app).fill('Rimandato apposta');
    await stored(app, 'Consegna incerta', (d) => d.body.includes('Rimandato apposta'));
    await app.send();
    assert.match(text((await app.sent('Consegna incerta')).message.mime), /Rimandato apposta/);
    assert.equal(google.mailbox(FRIEND).find('Consegna incerta').length, 1);
  }],
  ['Un messaggio inviato senza rete parte quando torna, una volta sola', async (app) => {
    await app.write({ to: FRIEND, subject: 'Dal treno', body: 'Scritto senza rete.' });
    await app.google.goOffline();
    try {
      await app.send();
      await app.page.waitForTimeout(9000);
      assert.equal(times(app, 'Dal treno'), 0);
    } finally { await app.google.goOnline(); }
    await app.sent('Dal treno', 120000);
    await app.page.waitForTimeout(5000);
    assert.equal(times(app, 'Dal treno'), 1);
  }],
  ['«Rinuncia» ferma un invio che aspetta la rete: la bozza resta e non parte nulla', async (app) => {
    await app.write({ to: FRIEND, subject: 'Rinunciato', body: 'Meglio di no.' });
    await app.google.goOffline();
    try {
      await app.send();
      await app.button(/^Rinuncia: .*Rinunciato/, app.notices).click();
      await stored(app, 'Rinunciato', (d) => d.body.includes('Meglio di no.'));
      assert.ok(!(await app.invoke('workspace_snapshot')).undo_actions.some((action) => action.subject === 'Rinunciato'));
    } finally { await app.google.goOnline(); }
    await forget(app, 'Rinunciato');
    assert.equal(times(app, 'Rinunciato'), 0);
  }],
  ['Chiudere la finestra salva la bozza aperta e fa partire l’invio ancora annullabile', async (app) => {
    await app.write({ to: FRIEND, subject: 'Spedito uscendo', body: 'Parto subito.' });
    await app.send();
    await app.write({ subject: 'Bozza uscendo', body: 'Scritta un attimo prima' });
    await app.restart();
    await app.page.locator('[data-compose-main]').waitFor();
    assert.equal(times(app, 'Spedito uscendo'), 1);
    assert.match((await stored(app, 'Bozza uscendo')).body, /Scritta un attimo prima/);
    await forget(app, 'Bozza uscendo');
  }],
  ['Uscire con un invio in coda: «Resta aperto» resta, «Esci comunque» esce e l’invio parte al prossimo avvio', async (app) => {
    const { child } = app.session;
    // The X, without waiting: the answer comes only after the question.
    const close = () => void app.page.evaluate(() => window.__TAURI_INTERNALS__.invoke('plugin:window|close', { label: 'main' })).catch(() => {});
    await app.write({ to: FRIEND, subject: 'Rimasto in coda', body: 'Parto al prossimo avvio.' });
    await app.google.goOffline();
    try {
      await app.send();
      close();
      await answer(app, QUESTION, [0x466, 1000]); // TDM_CLICK_BUTTON: «Resta aperto»
      await until('the question is closed', async () => !(await post(app, QUESTION)));
      assert.equal(child.exitCode, null);
      assert.ok((await app.invoke('workspace_snapshot')).undo_actions.some((action) => action.subject === 'Rimasto in coda'));
      close();
      await answer(app, QUESTION, [0x466, 1001]); // «Esci comunque»
      await until('Qamille quits', () => child.exitCode !== null);
      assert.equal(times(app, 'Rimasto in coda'), 0);
    } finally { await app.google.goOnline(); }
    app.session = await app.session.relaunch();
    await app.sent('Rimasto in coda', 90000);
    assert.equal(times(app, 'Rimasto in coda'), 1);
  }],
  ['«Da» sceglie l’altra casella', async (app) => {
    // This area may run on a computer of its own, where the second mailbox is still to connect.
    if (!(await app.invoke('workspace_snapshot')).accounts.some((account) => account.email === OTHER)) {
      await app.invoke('connect_password', { name: 'Studio', email: OTHER, password: 'abcdefghijklmnop' });
      await app.page.reload();
      await app.page.locator('[data-compose-main]').waitFor();
    }
    await app.write({ to: FRIEND, subject: 'Dallo studio', body: 'Con la seconda casella.' });
    await app.choose('Da', new RegExp(OTHER), app.composer);
    await app.send();
    assert.equal((await app.sent('Dallo studio')).from, OTHER);
  }],
  ['I suggerimenti dei destinatari vengono da posta e rubrica', async (app) => {
    await app.write({ subject: 'Suggerimenti' });
    await app.composer.getByRole('combobox', { name: 'A', exact: true }).pressSequentially('bru');
    await app.page.getByRole('option', { name: /Bruno Verdi/ }).first().click();
    await stored(app, 'Suggerimenti', (d) => d.to.includes(FRIEND));
    await discard(app, 'Suggerimenti');
  }],
];
