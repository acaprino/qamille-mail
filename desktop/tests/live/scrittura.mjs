// Writing: what Google receives is read back, headers, recipients and files included.
import { attachments, decoded, text, words } from '../support/fake-google/mime.mjs';
import { assert, FRIEND, ME, OTHER, until } from '../support/live-app.mjs';

const undo = (app, subject) => app.notices.getByRole('button', { name: new RegExp(`^Annulla: .*${subject}`) });

export default [
  ['Un messaggio nuovo con A, Cc e Ccn arriva a tutti e il Ccn non si vede', async (app) => {
    await app.write({ to: FRIEND, cc: 'carla.blu@example.invalid', bcc: OTHER, subject: 'Prova d’invio però', body: 'Città, caffè e 15 €.' });
    await app.send();
    const { from, to, message } = await app.sent('Prova d’invio però');
    assert.equal(from, ME);
    assert.deepEqual([...to].sort(), [FRIEND, 'carla.blu@example.invalid', OTHER].sort());
    assert.equal(message.mime.get('bcc'), '');
    assert.match(text(message.mime), /Città, caffè e 15 €\./);
    assert.match(words(message.mime.get('from')), /alba\.neri@example\.invalid/);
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
    assert.ok(!app.google.outbox.some((mail) => words(mail.message.mime.get('subject')) === 'Ripensamento'));
    await app.send();
    await app.sent('Ripensamento');
    await app.page.waitForTimeout(3000);
    assert.equal(app.google.outbox.filter((mail) => words(mail.message.mime.get('subject')) === 'Ripensamento').length, 1);
  }],
  ['«Rispondi» resta nella conversazione e cita il messaggio', async (app) => {
    await app.folder('Posta in arrivo');
    await app.open('Da rispondere');
    await app.command('Rispondi');
    await app.field('Corpo del messaggio', app.composer).fill('Ecco la risposta.');
    await app.send();
    const { to, message } = await app.sent('Re: Da rispondere');
    const original = app.box.one('Da rispondere');
    assert.deepEqual([...to], [FRIEND]);
    assert.equal(message.mime.get('in-reply-to'), original.mime.get('message-id'));
    assert.match(message.mime.get('references'), new RegExp(original.mime.get('message-id').replace(/[.$]/g, '\\$&')));
    assert.match(text(message.mime), /Ecco la risposta\./);
    assert.match(text(message.mime), /Testo di «Da rispondere»/);
  }],
  ['«Rispondi a tutti» scrive a tutti meno che a sé', async (app) => {
    await app.folder('Posta in arrivo');
    await app.open('A tutti quanti');
    await app.command('Rispondi a tutti');
    await app.field('Corpo del messaggio', app.composer).fill('Rispondo a tutti.');
    await app.send();
    const { to } = await app.sent('Re: A tutti quanti');
    assert.ok(to.includes(FRIEND) && to.includes('carla.blu@example.invalid'), to.join());
    assert.ok(!to.includes(ME), to.join());
  }],
  ['«Inoltra» manda il testo e l’allegato', async (app) => {
    await app.folder('Posta in arrivo');
    await app.open('Da inoltrare');
    await app.command('Inoltra');
    await app.composer.getByRole('combobox', { name: 'A', exact: true }).fill('carla.blu@example.invalid');
    await app.send();
    const { message } = await until('the forwarded message', () => app.google.outbox.find((mail) => /Da inoltrare/.test(words(mail.message.mime.get('subject')))));
    assert.match(words(message.mime.get('subject')), /^(Fwd|I|Fw): Da inoltrare$/);
    const [file] = attachments(message.mime);
    assert.ok(file, 'the attachment is not there');
    const [original] = attachments(app.box.one('Da inoltrare').mime);
    assert.ok(decoded(file).equals(decoded(original)), 'the attachment changed');
  }],
  ['Una bozza si salva, si riapre e si elimina', async (app) => {
    await app.write({ to: FRIEND, subject: 'Bozza da riprendere', body: 'Metà del testo' });
    await app.button('Salva e chiudi la bozza', app.composer).click();
    await app.folder('Bozze');
    const row = app.page.getByRole('list', { name: 'Bozze' }).getByRole('button', { name: /Bozza da riprendere/ });
    await row.click();
    await app.composer.getByText('Metà del testo').waitFor();
    assert.equal(await app.field('Oggetto', app.composer).inputValue(), 'Bozza da riprendere');
    await app.button('Elimina bozza', app.composer).click();
    await until('no draft left', async () => !(await app.invoke('workspace_snapshot')).drafts.some((d) => d.subject === 'Bozza da riprendere'));
  }],
  ['«Riduci la bozza» la tiene nelle schede', async (app) => {
    await app.write({ subject: 'Ridotta', body: 'Aspetto qui' });
    await app.button('Riduci la bozza', app.composer).click();
    await app.page.getByRole('tab', { name: 'Ridotta' }).click();
    await app.composer.getByText('Aspetto qui').waitFor();
    await app.button('Elimina bozza', app.composer).click();
  }],
  ['Un messaggio trascinato nella bozza parte come allegato', async (app) => {
    await app.folder('Posta in arrivo');
    await app.write({ to: FRIEND, subject: 'Con un messaggio allegato', body: 'Vedi allegato.' });
    await app.row('Contratto firmato').locator('[data-mail-open]').dragTo(app.field('Corpo del messaggio', app.composer), { sourcePosition: { x: 12, y: 12 } });
    await app.composer.getByRole('button', { name: /^Rimuovi .*\.eml$/ }).waitFor();
    await app.send();
    const { message } = await app.sent('Con un messaggio allegato');
    assert.equal(attachments(message.mime).length, 1);
  }],
  ['Un destinatario rifiutato da Google si legge e il testo non si perde', async (app) => {
    app.google.refusedRecipients.add('nessuno@example.invalid');
    await app.write({ to: 'nessuno@example.invalid', subject: 'Verso nessuno', body: 'Testo da non perdere' });
    await app.send();
    await app.notices.getByText(/Impossibile confermare/).waitFor({ timeout: 40000 });
    await app.button('Ignora l’azione non riuscita', app.notices).first().click();
    await app.folder('Bozze');
    await app.page.getByRole('list', { name: 'Bozze' }).getByRole('button', { name: /Verso nessuno/ }).click();
    await app.composer.getByText('Testo da non perdere').waitFor();
    await app.button('Elimina bozza', app.composer).click();
  }],
  ['Un messaggio inviato senza rete parte quando torna, una volta sola', async (app) => {
    await app.write({ to: FRIEND, subject: 'Dal treno', body: 'Scritto senza rete.' });
    app.google.goOffline();
    try {
      await app.send();
      await app.page.waitForTimeout(9000);
      assert.ok(!app.google.outbox.some((mail) => words(mail.message.mime.get('subject')) === 'Dal treno'));
    } finally { app.google.goOnline(); }
    await app.sent('Dal treno', 120000);
    await app.page.waitForTimeout(5000);
    assert.equal(app.google.outbox.filter((mail) => words(mail.message.mime.get('subject')) === 'Dal treno').length, 1);
  }],
  ['«Da» sceglie l’altra casella', async (app) => {
    await app.write({ to: FRIEND, subject: 'Dallo studio', body: 'Con la seconda casella.' });
    await app.choose('Da', new RegExp(OTHER), app.composer);
    await app.send();
    assert.equal((await app.sent('Dallo studio')).from, OTHER);
  }],
  ['I suggerimenti dei destinatari vengono da posta e rubrica', async (app) => {
    await app.write({ subject: 'Suggerimenti' });
    await app.composer.getByRole('combobox', { name: 'A', exact: true }).pressSequentially('bru');
    await app.page.getByRole('option', { name: /Bruno Verdi/ }).first().click();
    await app.composer.getByText(/Bruno Verdi|bruno\.verdi/).first().waitFor();
    await app.button('Elimina bozza', app.composer).click();
  }],
];
