// The assistant with a model of its own on this computer: what the model is asked is read, not only what is shown.
import http from 'node:http';
import { assert, until } from '../support/live-app.mjs';

const asked = [];
let answer = 'Risposta di prova dal modello.';
let status = 200;
const model = http.createServer((request, response) => {
  let body = '';
  request.on('data', (piece) => { body += piece; }).on('end', () => {
    asked.push({ path: request.url, key: request.headers.authorization, ...JSON.parse(body || '{}') });
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(status === 200 ? { choices: [{ message: { content: answer } }] } : { error: { message: 'Quota di prova finita' } }));
  });
});
const prompt = (at = -1) => asked.at(at).messages.map((m) => m.content).join('\n');
const chat = (app) => app.page.getByPlaceholder('Chiedi qualcosa sulla tua posta…');
async function ask(app, question) {
  const before = asked.length;
  await chat(app).fill(question);
  await chat(app).press('Enter');
  await until('the model is asked', () => asked.length > before);
}

export default [
  ['Impostazioni › Assistente: un modello compatibile con OpenAI', async (app) => {
    await new Promise((resolve) => model.listen(0, '127.0.0.1', resolve));
    model.unref();
    await app.section('Assistente');
    await app.choose('Provider', /Compatibile con OpenAI/);
    await app.field('Modello').fill('prova');
    await app.field('Endpoint').fill(`http://127.0.0.1:${model.address().port}/v1`);
    await app.page.getByLabel('Chiave API').fill('chiave-di-prova');
    await app.button('Salva modifiche').click();
    await until('saved', async () => (await app.invoke('workspace_snapshot')).settings.ai_provider === 'OpenAiCompatible');
  }],
  ['Una domanda riceve la risposta del modello, con le email giuste', async (app) => {
    await app.place('Assistente');
    await ask(app, 'Che cosa dice Bruno della scrivania?');
    await app.page.getByText(answer).first().waitFor();
    assert.equal(asked.at(-1).key, 'Bearer chiave-di-prova');
    assert.equal(asked.at(-1).model, 'prova');
    assert.match(prompt(), /Benvenuta in studio/);
  }],
  ['«Quali meeting ho in programma?» legge il calendario', async (app) => {
    const start = new Date(Date.now() + 3_600_000);
    app.google.calendars.put('alba.neri@example.invalid', { summary: 'Incontro con il geometra', start: { dateTime: start.toISOString() }, end: { dateTime: new Date(start.getTime() + 3_600_000).toISOString() } });
    await app.place('Calendario');
    await app.button('Sincronizza i calendari visibili').click();
    await until('the event is here', async () => (await app.invoke('list_events')).some((e) => e.title === 'Incontro con il geometra'), { timeout: 60000 });
    await app.place('Assistente');
    await ask(app, 'Quali meeting ho in programma?');
    assert.match(prompt(), /Incontro con il geometra/);
  }],
  ['Un errore del modello si legge e «Riprova» funziona', async (app) => {
    await app.place('Assistente');
    status = 429;
    try { await ask(app, 'Riassumi la giornata'); await app.page.getByText(/Quota di prova finita/).first().waitFor(); } finally { status = 200; }
    const before = asked.length;
    await app.button('Riprova').last().click();
    await until('asked again', () => asked.length > before);
    await app.page.getByText(/Quota di prova finita/).first().waitFor({ state: 'hidden' });
  }],
  ['«Riassumi con l’IA» nel messaggio aperto', async (app) => {
    answer = 'Bruno dà il benvenuto ad Alba.';
    await app.folder('Posta in arrivo');
    await app.open('Benvenuta in studio');
    await app.command('Riassumi con l’IA');
    await app.reader.getByText(answer).waitFor();
    assert.match(prompt(), /la scrivania è pronta/);
    await app.command('Nascondi riassunto');
    await app.reader.getByText(answer).waitFor({ state: 'hidden' });
  }],
];
