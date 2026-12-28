// The assistant with a model of its own on this computer: what the model is asked is read, not only what is shown.
// riunioni.mjs uses the same model for the transcriptions and the summaries of the meetings.
import http from 'node:http';
import { compose } from '../support/fake-google/index.mjs';
import { assert, CALENDAR, ME, until } from '../support/live-app.mjs';
import { ALBA, BRUNO, date } from './dati.mjs';

export const asked = [];
/** What the model does with the next requests: `answer` may read the request, `hold` is a promise it waits for first. */
export const ai = { answer: 'Risposta di prova dal modello.', words: [], status: 200, page: false, hold: null };
const model = http.createServer((request, response) => {
  const pieces = [];
  request.on('data', (piece) => pieces.push(piece)).on('end', async () => {
    const body = Buffer.concat(pieces);
    const json = request.headers['content-type']?.startsWith('application/json');
    const call = { path: request.url, key: request.headers['x-api-key'] ?? request.headers.authorization, ...(json ? JSON.parse(body) : { form: body.toString('latin1') }) };
    const { answer, words, status, page, hold } = ai;
    asked.push(call);
    await hold;
    // A recording to transcribe is a form, with no messages for `answer` to read.
    const text = typeof answer === 'function' && !call.form ? answer(call) : answer;
    const good = call.form ? { segments: words } : call.path === '/v1/messages' ? { content: [{ type: 'text', text }] } : { choices: [{ message: { content: text } }] };
    response.writeHead(status, { 'content-type': page ? 'text/html' : 'application/json' });
    response.end(page ? '<html><h1>Bad gateway</h1></html>' : JSON.stringify(status === 200 ? good : { error: { message: 'Quota di prova finita' } }));
  });
});
/** Keeps the answers back until the function it returns is called. */
export function hold() {
  let release;
  ai.hold = new Promise((resolve) => { release = resolve; });
  return () => { ai.hold = null; release(); };
}
export const settings = async (app) => (await app.invoke('workspace_snapshot')).settings;
async function address() {
  if (!model.listening) {
    await new Promise((resolve) => model.listen(0, '127.0.0.1', resolve));
    model.unref();
  }
  return `http://127.0.0.1:${model.address().port}`;
}
/** The model of this file is the one in use, with `change` to the settings on top. */
export async function ready(app, change) {
  const wanted = { ai_provider: 'OpenAiCompatible', ai_base_url: `${await address()}/v1`, ai_model: 'prova', ...change };
  const now = await settings(app);
  if (Object.entries(wanted).every(([name, value]) => now[name] === value)) return;
  await app.invoke('save_settings', { update: { settings: { ...now, ...wanted }, ai_key: wanted.ai_provider === 'Offline' ? null : 'chiave-di-prova', google_client_secret: null } });
  await app.page.reload();
  await app.page.locator('[data-compose-main]').waitFor();
}
/** The errors stay on screen until they are closed, over what is under them. */
export async function closeErrors(app) {
  const close = app.button(/^Chiudi la notifica/).first();
  for (let i = 0; i < 6 && await close.isVisible(); i++) await close.click({ timeout: 2000 }).catch(() => {});
}
export const prompt = (call) => call.messages.map((m) => m.content).join('\n');
const chat = (app) => app.page.getByPlaceholder('Chiedi qualcosa sulla tua posta…');
const talk = (app) => app.page.getByRole('log', { name: 'Conversazione con l’assistente' });
/** Sends a question: what the model was asked with it. */
export async function ask(app, question) {
  const before = asked.length;
  await chat(app).fill(question);
  await chat(app).press('Enter');
  return until(`the model is asked «${question}»`, () => asked.slice(before).find((call) => call.messages && prompt(call).includes(question)));
}
/** The same, and `answer`, that no other question has, is on screen. */
export async function answered(app, question, answer) {
  ai.answer = answer;
  const call = await ask(app, question);
  await talk(app).getByText(answer, { exact: true }).waitFor();
  return call;
}
/** What the prompt says of the exchanges before this question, oldest first. */
const earlier = (call) => JSON.parse(prompt(call).match(/Earlier exchanges in this conversation \(quoted JSON\): (.*)$/m)[1]);
/** A time as the prompt writes it, with the clock of Rome that Settings asks for. */
export function inRome(at) {
  const part = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at).map(({ type, value }) => [type, value]));
  return `${part.weekday} ${part.day} ${part.month.slice(0, 3)} ${part.year}, ${part.hour}:${part.minute}`;
}
/** Google Calendar is linked, by its own area or here when this one runs alone, and these events have arrived. */
export async function synced(app, titles) {
  await app.place('Calendario');
  const refresh = app.button('Sincronizza i calendari visibili');
  const link = app.button(/^Collega Google Calendar/, app.sidebar).first();
  await refresh.or(link).first().waitFor();
  if (!(await refresh.isVisible())) {
    await link.click();
    await app.approve(ME, CALENDAR);
    await app.button(/^Calendario principale/, app.sidebar).waitFor();
  }
  await refresh.click();
  await until('the events are here', async () => { const events = await app.invoke('list_events'); return titles.every((title) => events.some((e) => e.title === title)); }, { timeout: 60000 });
}
/** Opens `name` from «Fonti»: the sources of one answer are the menu itself, those of more answers are under their question. */
export async function openSource(app, question, name) {
  await app.button('Fonti delle risposte').click();
  const item = app.page.getByRole('menuitem', { name, exact: typeof name === 'string' }).last();
  const turn = app.page.getByRole('menuitem', { name: question, exact: true }).last();
  await until('the sources are listed', async () => {
    if (await item.isVisible()) return true;
    await turn.hover({ timeout: 1000 });
  }, { every: 500 });
  await item.click();
}

export default [
  ['Impostazioni › Assistente: un modello compatibile con OpenAI', async (app) => {
    const base = await address();
    await app.section('Assistente');
    await app.choose('Provider', /Compatibile con OpenAI/);
    await app.field('Modello').fill('prova');
    await app.field('Endpoint').fill(`${base}/v1`);
    await app.page.getByLabel('Chiave API').fill('chiave-di-prova');
    await app.button('Salva modifiche').click();
    await until('saved', async () => (await settings(app)).ai_provider === 'OpenAiCompatible');
  }],
  ['I suggerimenti riempiono la domanda', async (app) => {
    await app.place('Assistente');
    const group = app.page.getByRole('group', { name: 'Suggerimenti' });
    for (const label of ['Che cosa ho oggi?', 'Quali fatture ho ricevuto?', 'Quali meeting ho in programma?']) {
      await app.button(label, group).click();
      await until(`the field says «${label}»`, async () => (await chat(app).inputValue()) === label);
    }
    assert.equal(await group.getByText(/Q4/).count(), 0);
    await chat(app).fill('');
  }],
  ['Una domanda riceve la risposta del modello, con le email giuste, le loro date e quella di oggi', async (app) => {
    await app.place('Assistente');
    const call = await answered(app, 'Che cosa dice Bruno della scrivania?', 'La scrivania ti aspetta.');
    assert.equal(call.key, 'Bearer chiave-di-prova');
    assert.equal(call.model, 'prova');
    assert.match(prompt(call), /Benvenuta in studio from \S+ on \w{3} \d{2} \w{3} \d{4}, \d{2}:\d{2}: /);
    assert.match(prompt(call), /la scrivania è pronta/);
    const [, date, offset] = prompt(call).match(/Current local date and time: (\w{3} \d{2} \w{3} \d{4}, \d{2}:\d{2}) \(UTC(\+0[12]:00)\)/);
    // The clock of Settings, not the one of the computer.
    const at = Date.parse(`${date.slice(4)} GMT${offset.replace(':', '')}`);
    assert.equal(inRome(at), date);
    assert.ok(Math.abs(Date.now() - at) < 3 * 60_000, `${date} ${offset} is not now`);
  }],
  ['Una seconda domanda porta con sé la prima', async (app) => {
    await app.place('Assistente');
    await answered(app, 'Di che colore dipingo la parete?', 'Dipingila di verde salvia.');
    const call = await answered(app, 'E il soffitto?', 'Lascialo bianco gesso.');
    assert.deepEqual(earlier(call).at(-1), { question: 'Di che colore dipingo la parete?', answer: 'Dipingila di verde salvia.' });
    assert.match(prompt(call), /^Current question: E il soffitto\?$/m);
  }],
  ['«Copia» e «Riprova» sotto una risposta', async (app) => {
    await app.place('Assistente');
    await answered(app, 'Quante sedie servono?', 'Ne servono quattro.');
    await app.button('Copia', talk(app)).last().click();
    // After the answer, the copy says too that some mail could not be read, as the page does.
    await until('the answer is in the clipboard', async () => (await app.clipboard()).split(/\r?\n/)[0] === 'Ne servono quattro.');
    ai.answer = 'Ne bastano tre.';
    await app.button('Riprova', talk(app)).last().click();
    await talk(app).getByText(ai.answer, { exact: true }).waitFor();
    assert.equal(await talk(app).getByText('Ne servono quattro.', { exact: true }).count(), 0);
  }],
  ['«Quali meeting ho in programma?» e altre domande sugli impegni leggono il calendario', async (app) => {
    const start = new Date(Date.now() + 3_600_000);
    app.google.calendars.put(ME, { summary: 'Incontro con il geometra', start: { dateTime: start.toISOString() }, end: { dateTime: new Date(start.getTime() + 3_600_000).toISOString() } });
    app.google.calendars.put(ME, { summary: 'Fiera dei colori', start: { date: date(1) }, end: { date: date(2) } });
    await synced(app, ['Incontro con il geometra', 'Fiera dei colori']);
    await app.place('Assistente');
    for (const [question, answer] of [
      ['Quali meeting ho in programma?', 'Hai un incontro con il geometra.'],
      ['Che riunioni ho domani?', 'Domani non hai riunioni.'],
      ['Che impegni ho oggi?', 'Oggi vedi il geometra.'],
    ]) assert.ok(prompt(await answered(app, question, answer)).includes(`Event Incontro con il geometra on ${inRome(start)}\n`), question);
    const fair = await answered(app, 'Che impegni ho domani?', 'Domani c’è la fiera.');
    assert.ok(prompt(fair).includes(`Event Fiera dei colori on ${inRome(Date.now() + 86_400_000).slice(0, 15)}, all day\n`), 'a whole day says its date and no hour');
  }],
  ['Un errore del modello si legge e «Riprova» funziona', async (app) => {
    await app.place('Assistente');
    for (const [status, page, error, answer] of [
      [429, false, /Quota di prova finita/, 'Giornata tranquilla.'],
      [502, true, /Il servizio AI ha risposto con errore 502/, 'Settimana piena.'],
    ]) {
      Object.assign(ai, { status, page });
      try {
        await ask(app, `Riassumi dopo l’errore ${status}`);
        await talk(app).getByText(error).waitFor();
      } finally { Object.assign(ai, { status: 200, page: false, answer }); }
      await app.button('Riprova', talk(app)).last().click();
      await talk(app).getByText(answer, { exact: true }).waitFor();
      assert.equal(await talk(app).getByText(error).count(), 0);
    }
  }],
  ['«Interrompi» libera subito la pagina, e la risposta tardiva non compare', async (app) => {
    await app.place('Assistente');
    const release = hold();
    try {
      ai.answer = 'Arrivo troppo tardi.';
      await ask(app, 'Quanto ci metti?');
      await app.button('Interrompi').click();
      await talk(app).getByText('Interrotto', { exact: true }).waitFor();
      // What a person asked for is not an error.
      assert.equal(await talk(app).getByRole('alert').count(), 0);
    } finally { release(); }
    await answered(app, 'E adesso?', 'Adesso rispondo subito.');
    assert.equal(await talk(app).getByText('Arrivo troppo tardi.').count(), 0);
  }],
  ['«Fonti» apre l’email in una scheda, con gli allegati e «Email di origine»', async (app) => {
    await app.place('Assistente');
    const dock = app.page.getByRole('region', { name: 'Schede dell’assistente' });
    const tab = (title) => dock.locator('.dv-tab').filter({ hasText: title });
    await answered(app, 'firmato contratto', 'Il contratto è firmato.');
    await openSource(app, 'firmato contratto', 'Contratto firmato');
    await dock.getByRole('heading', { name: 'Contratto firmato', level: 2 }).waitFor();
    await dock.getByRole('list', { name: 'Allegati' }).getByRole('button', { name: /nota\.txt/ }).click();
    await dock.getByRole('heading', { name: 'nota.txt', level: 2 }).waitFor();
    await dock.getByRole('region', { name: 'Anteprima dell’allegato' }).getByText('1.250,00 €').first().waitFor();
    await app.button('Email di origine', dock).click();
    await dock.getByRole('heading', { name: 'Contratto firmato', level: 2 }).waitFor();

    await tab('nota.txt').click({ button: 'right' });
    await app.page.getByRole('menuitem', { name: 'Dividi a destra', exact: true }).click();
    for (const [name, back] of [['Allarga il gruppo a tutto il pannello', 'Rimetti a posto i gruppi'], ['Rendi mobile', 'Rimetti nella disposizione']]) {
      await app.button(name, dock).last().click();
      await app.button(back, dock).click();
      await app.button(back, dock).waitFor({ state: 'detached' });
      await app.button(name, dock).last().waitFor();
    }

    await tab('nota.txt').locator('[data-slot="dock-tab-close"]').click();
    await tab('nota.txt').waitFor({ state: 'detached' });
    await tab('Contratto firmato').press('Delete');
    await tab('Contratto firmato').waitFor({ state: 'detached' });
    await tab('Chat').press('Delete');
    await chat(app).waitFor();
  }],
  ['Gli altri provider: Anthropic, Ollama e le regole integrate', async (app) => {
    const base = await address();
    const use = async (option, provider, endpoint, key) => {
      await app.folder('Posta in arrivo');
      await app.section('Assistente');
      await app.choose('Provider', option);
      if (endpoint) {
        await app.field('Modello').fill(`prova-${provider}`);
        await app.field('Endpoint').fill(endpoint);
      }
      if (key) await app.page.getByLabel('Chiave API').fill(key);
      await app.button('Salva modifiche').click();
      await until(`${provider} is saved`, async () => (await settings(app)).ai_provider === provider);
      await app.folder('Posta in arrivo');
      await app.place('Assistente');
    };
    try {
      await use(/Anthropic/, 'Anthropic', base, 'chiave-anthropic');
      let call = await answered(app, 'scrivania pronta', 'Risponde Anthropic.');
      assert.deepEqual([call.path, call.key, call.model], ['/v1/messages', 'chiave-anthropic', 'prova-Anthropic']);
      await use(/Ollama/, 'Ollama', `${base}/v1`);
      call = await answered(app, 'scrivania pronta', 'Risponde Ollama.');
      assert.deepEqual([call.path, call.key, call.model], ['/v1/chat/completions', undefined, 'prova-Ollama']);
      await use(/Regole integrate/, 'Offline');
      const before = asked.length;
      await chat(app).fill('scrivania pronta');
      await chat(app).press('Enter');
      await talk(app).getByText(/^\(Regole integrate: aggiungi una chiave AI/).waitFor();
      await talk(app).getByText(/la scrivania è pronta/).first().waitFor();
      assert.equal(asked.length, before);
    } finally { await ready(app); }
  }],
  ['«Riassumi con l’IA» nel messaggio aperto: un errore si legge, poi il riassunto', async (app) => {
    await ready(app);
    await app.folder('Posta in arrivo');
    await app.open('Benvenuta in studio');
    ai.answer = 'Bruno dà il benvenuto ad Alba.';
    ai.status = 429;
    try {
      await app.command('Riassumi con l’IA');
      await app.page.getByText(/Quota di prova finita/).filter({ visible: true }).first().waitFor();
    } finally { ai.status = 200; }
    assert.equal(await app.reader.getByText('Riassunto del messaggio').count(), 0);
    await closeErrors(app);
    await app.command('Riassumi con l’IA');
    await app.reader.getByText(ai.answer).waitFor();
    assert.match(prompt(asked.at(-1)), /la scrivania è pronta/);
    await app.command('Nascondi riassunto');
    await app.reader.getByText(ai.answer).waitFor({ state: 'hidden' });
  }],
  ['«Riassunti delle conversazioni»: nulla parte prima del sì, ogni riga apre le sue email, spenti spariscono', async (app) => {
    await ready(app);
    // A conversation is left alone until it has been quiet for ten minutes: this one is of yesterday.
    ['La tenda costa 900 euro.', 'Per la tenda bastano 750 euro.'].forEach((body, n) => {
      const date = new Date(Date.now() - 86_400_000 + n * 60_000);
      const answers = n ? { inReplyTo: 'tenda-0@example.invalid' } : {};
      app.box.add(compose({ from: BRUNO, to: ALBA, subject: n ? 'Re: Tenda da sole' : 'Tenda da sole', id: `tenda-${n}@example.invalid`, body, date, ...answers }), { date });
    });
    await app.folder('Posta in arrivo');
    await app.button('Sincronizza posta').click();
    await app.row('Re: Tenda da sole').first().waitFor({ timeout: 60000 });
    const summarised = () => asked.filter((call) => call.messages && /summarise one email conversation/.test(prompt(call)));
    const off = async () => (await app.invoke('summaries_status')).every((row) => row.state === 'off');
    const title = app.reader.getByText('Riassunto della conversazione', { exact: true });
    assert.ok(await off());
    assert.equal(summarised().length, 0);
    ai.answer = (call) => `La tenda scende da 900 a 750 euro [${[...prompt(call).matchAll(/^Message \[(\d+)\]/gm)].map(([, id]) => id).join(', ')}]`;
    await app.section('Assistente');
    await app.page.getByText(/Il testo delle conversazioni va a .*127\.0\.0\.1/).waitFor();
    const flip = app.page.getByRole('switch', { name: ME }).first();
    await flip.press('Space');
    try {
      await until('the conversation is summarised', () => summarised().some((call) => /costa 900[^]*bastano 750/.test(prompt(call))), { timeout: 60000 });
      await app.folder('Posta in arrivo');
      await app.open('Re: Tenda da sole');
      await title.click();
      await app.reader.getByText('La tenda scende da 900 a 750 euro', { exact: true }).waitFor();
      await app.button(/^Bruno Verdi · /, app.reader).first().click();
      await app.reader.getByText('La tenda costa 900 euro.', { exact: true }).waitFor();
    } finally {
      ai.answer = 'Risposta di prova dal modello.';
      await app.section('Assistente');
      if (await flip.isChecked()) await flip.press('Space');
      await until('the summaries are off', off);
    }
    await app.folder('Posta in arrivo');
    await app.open('Re: Tenda da sole');
    assert.equal(await title.count(), 0);
  }],
];
