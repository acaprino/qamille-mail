// Meetings and the history of what happened. This computer has no microphone: a recording that cannot start must say so,
// and the recorded meetings are written in the workspace as an earlier recording left them.
import fs from 'node:fs/promises';
import path from 'node:path';
import { assert, delay, ME, out, until } from '../support/live-app.mjs';
import { ai, answered, asked, closeErrors, hold, openSource, prompt, ready, settings, synced } from './assistente.mjs';

const list = (app) => app.page.getByRole('region', { name: 'Elenco riunioni' });
const pane = (app) => app.page.locator('[data-meeting="pane"]');
const row = (app, id) => app.page.locator(`[data-row-key="m:${id}"]`);
const read = (app, id) => app.invoke('meeting_read', { id });
/** The minutes in use: every change, a ticked action too, is a new version beside the earlier ones. */
async function inUse(app, id) {
  const { summaries, active_summary } = await read(app, id);
  return summaries.find((version) => version.id === active_summary);
}
const question = (app) => app.page.getByRole('alertdialog').or(app.page.getByRole('dialog')).last();
const LINES = [[0, 5000, 'Buongiorno a tutti.'], [5000, 8000, 'Bruno ordina il cemento entro venerdì.']];
const MINUTES = { summary: 'Si parla del cemento.', key_points: ['Il cemento manca'], decisions: ['Si ordina subito'], actions: [['Ordinare il cemento', 'Bruno', 'venerdì']] };

let last = 9000;
/** Eight seconds of a tone, another one for each meeting. */
function tone(id) {
  const wave = Buffer.alloc(44 + 8 * 32000);
  wave.write('RIFF', 0); wave.writeUInt32LE(wave.length - 8, 4); wave.write('WAVEfmt ', 8);
  wave.writeUInt32LE(16, 16); wave.writeUInt16LE(1, 20); wave.writeUInt16LE(1, 22); wave.writeUInt32LE(16000, 24); wave.writeUInt32LE(32000, 28);
  wave.writeUInt16LE(2, 32); wave.writeUInt16LE(16, 34); wave.write('data', 36); wave.writeUInt32LE(8 * 32000, 40);
  for (let i = 0; i < 8 * 16000; i++) wave.writeInt16LE(Math.round(8000 * Math.sin((i * 2 * Math.PI * (300 + (id % 100))) / 16000)), 44 + i * 2);
  return wave;
}
/** Writes a meeting on disk, for the page to read when it opens. `lines`: its transcript; `audio`: its recording is there. */
async function plant(app, title, { lines, minutes, audio = true, state = 'saved', kept = null, ageDays = 0, schema = 2 } = {}) {
  const id = ++last;
  const folder = path.join(app.session.data, 'meetings', String(id));
  const now = Math.floor(Date.now() / 1000);
  const capture = { meeting_id: id, state, elapsed_ms: 8000, saved_ms: 8000, microphone_level: 0, system_level: 0, chunks: audio ? [{ source: 'microphone', sequence: 0, path: 'synthetic.wav', start_ms: 0, end_ms: 8000, sample_rate: 16000, channels: 1 }] : [], error: null, requires_receipts: false };
  const detail = {
    schema_version: schema, revision: 0, request_id: `live-${id}`, capture,
    meeting: { id, title, date: now - 3600 - ageDays * 86_400, duration_secs: 8, audio_path: null, transcript: (lines ?? []).map((line) => line[2]).join('\n'), notes: '', summary: '', key_points: [], action_items: [], event_id: null },
    transcripts: lines ? [{ id: 'transcript-1', created_at: now, model: 'prova', language: 'it', complete: true, segments: lines.map(([start_ms, end_ms, text], i) => ({ id: `segment-${i + 1}`, start_ms, end_ms, text, original_text: text, source: 'import', confidence: null })) }] : [],
    active_transcript: lines ? 'transcript-1' : null,
    summaries: minutes ? [{ id: 'summary-1', created_at: now, transcript_version: 'transcript-1', input_revision: 0, language: 'it', model: 'prova', complete: true, summary: minutes.summary, key_points: minutes.key_points, decisions: minutes.decisions.map((text) => ({ text, sources: [] })), actions: minutes.actions.map(([text, owner, due], i) => ({ id: `action-${i + 1}`, text, owner, due, done: false, sources: [] })) }] : [],
    active_summary: minutes ? 'summary-1' : null,
    notes: [], note_history: [], jobs: [], included_in_search: true, deleted: false, audio_kept: kept,
  };
  await fs.mkdir(folder, { recursive: true });
  if (audio) await fs.writeFile(path.join(folder, 'synthetic.wav'), tone(id));
  if (state === 'interrupted') await fs.writeFile(path.join(folder, 'capture.json'), JSON.stringify(capture));
  await fs.writeFile(path.join(folder, 'session.json'), JSON.stringify(detail));
  return id;
}
const listed = async (app, id) => (await app.invoke('meeting_list_page', { offset: 0, limit: 50 })).items.some((item) => item.meeting.id === id);
/** A step on a meeting of its own, deleted at the end. A job still alive refuses the deletion for a moment. */
const withMeeting = (title, options, run) => async (app) => {
  const id = await plant(app, title, options);
  try { await run(app, id, title); } finally {
    await until(`meeting ${id} is deleted`, async () => { await app.invoke('meeting_delete', { id }).catch(() => {}); return !(await listed(app, id)); });
    await closeErrors(app);
  }
};
/** The model of the assistant also transcribes, for this step only. */
const transcribing = (run) => async (app, ...rest) => {
  await ready(app, { meeting_engine: 'external', meeting_remote_model: 'voce-prova' });
  ai.words = LINES.map(([start, end, text]) => ({ text, start: start / 1000, end: end / 1000 }));
  ai.answer = minutesOf;
  try { await run(app, ...rest); } finally { await ready(app, { meeting_engine: 'compute', meeting_remote_model: '' }); }
};
/** The model's minutes: what it says must point at the passage of the cement. */
function minutesOf(call) {
  const sources = prompt(call).split('\n').filter((line) => line.startsWith('{"reference"')).map((line) => JSON.parse(line)).filter((source) => source.text.includes('cemento')).map((source) => source.reference);
  return JSON.stringify({ ...MINUTES, decisions: MINUTES.decisions.map((text) => ({ text, sources })), actions: MINUTES.actions.map(([text, owner, due]) => ({ text, owner, due, sources })) });
}
async function openMeeting(app, id, title) {
  await app.place('Riunioni');
  await row(app, id).getByRole('button', { name: title }).first().click();
  await pane(app).getByRole('heading', { name: title }).first().waitFor();
}
const tab = (app, name) => pane(app).getByRole('tab', { name, exact: true });
const times = (from, minutes = 60) => ({ start: { dateTime: new Date(from).toISOString() }, end: { dateTime: new Date(from + minutes * 60_000).toISOString() } });
const call = (uri) => ({ conferenceData: { entryPoints: [{ entryPointType: 'video', uri }] } });
const toggle = (app, name) => app.page.getByRole('switch', { name }).first();
const save = async (app) => {
  await app.button('Salva modifiche').click();
  await until('saved', () => app.button('Salva modifiche').isDisabled());
};

export default [
  ['Le prossime riunioni vengono dal calendario, con «Partecipa e registra» anche per Zoom e Teams', async (app) => {
    const meetings = [
      ['Riunione di cantiere', 'Google Meet', { hangoutLink: 'https://meet.google.com/abc-test-xyz', ...call('https://meet.google.com/abc-test-xyz') }],
      ['Riunione su Teams', 'Microsoft Teams', call('https://teams.microsoft.com/l/meetup-join/prova/0')],
      ['Riunione su Zoom', 'Zoom', { location: 'https://studio.zoom.us/j/9123456789' }],
    ];
    for (const [summary, , more] of meetings) app.google.calendars.put(ME, { summary, ...more, ...times(Date.now() + 2 * 3_600_000) });
    await synced(app, meetings.map(([title]) => title));
    await app.place('Riunioni');
    for (const [title, service] of meetings) {
      const event = list(app).locator('[data-row-key^="e:"]').filter({ hasText: title });
      await app.button(`Partecipa e registra: ${title}`, event).waitFor();
      await event.getByText(service).first().waitFor();
    }
  }],
  ['«Cerca nelle trascrizioni» apre la riunione sul passaggio trovato, e lo dice quando non c’è nulla', withMeeting('Consegna dei materiali', { lines: LINES }, async (app, id) => {
    await app.place('Riunioni');
    const search = app.page.getByRole('searchbox', { name: 'Cerca nelle trascrizioni' });
    await search.fill('parola che nessuno ha detto');
    await list(app).getByText('Nessun risultato per «parola che nessuno ha detto»').waitFor();
    await search.fill('ordina il cemento');
    await list(app).getByText('1 risultato per «ordina il cemento»').waitFor();
    await list(app).locator('[data-hit]').getByRole('button').first().click();
    await until('the passage is the one asked for', async () => (await pane(app).getAttribute('data-key')) === `m:${id}` && (await pane(app).getAttribute('data-segment')) === 'segment-2');
    await pane(app).locator('[aria-current="true"]').filter({ hasText: 'Bruno ordina il cemento' }).first().waitFor();
    await app.button('Cancella la ricerca').click();
    await row(app, id).waitFor();
  })],
  ['«Registra ora» registra, o dice perché non può e non lascia nulla', async (app) => {
    await app.place('Riunioni');
    const errors = app.page.locator('[data-slot="toast-error"]');
    await closeErrors(app);
    const before = await errors.count();
    await app.button('Registra ora').click();
    const form = app.page.getByRole('dialog', { name: 'Registra ora' });
    await form.getByLabel('Nome (facoltativo)').fill('Prova di registrazione');
    await app.button('Registra', form).click();
    const state = async () => (await app.invoke('meeting_capture_status')).state;
    await until('a recording or a reason', async () => (await state()) === 'recording' || (await errors.count()) > before);
    const named = async () => (await app.invoke('meeting_list_page', { offset: 0, limit: 50 })).items.find((item) => item.meeting.title === 'Prova di registrazione');
    if ((await state()) === 'recording') {
      for (const [name, wanted] of [['Pausa', 'paused'], ['Riprendi', 'recording'], ['Termina', 'idle']]) {
        await app.button(name, pane(app)).click();
        await until(`${name}: ${wanted}`, async () => (await state()) === wanted || (wanted === 'idle' && (await state()) === 'saved'), { timeout: 60000 });
      }
      const { meeting } = await until('the recording is in the list', named);
      await until('deleted', async () => { await app.invoke('meeting_delete', { id: meeting.id }).catch(() => {}); return !(await named()); });
    } else {
      await app.button('Annulla', form).click();
      await form.waitFor({ state: 'hidden' });
      assert.equal(await named(), undefined);
      await app.button('Registra ora').click();
      assert.equal(await form.getByLabel('Nome (facoltativo)').inputValue(), '');
      await app.button('Annulla', form).click();
      await closeErrors(app);
    }
  }],
  ['Una riunione registrata: «Sintesi», «Trascrizione», «Copia» e le azioni fatte', withMeeting('Verbale del cantiere', { lines: LINES, minutes: MINUTES }, async (app, id, title) => {
    await openMeeting(app, id, title);
    await pane(app).getByText(MINUTES.summary).waitFor();
    await app.button('Copia', pane(app)).click();
    await until('the summary is in the clipboard', async () => {
      const text = await app.clipboard();
      return text.includes(MINUTES.summary) && text.includes('- Ordinare il cemento (Bruno, venerdì)');
    });
    const sideways = await pane(app).locator('[data-slot="page-body"]').first().evaluate((page) => page.scrollWidth - page.clientWidth);
    assert.equal(sideways, 0, 'the minutes scroll sideways');
    const done = pane(app).getByRole('checkbox', { name: 'Fatta: Ordinare il cemento' });
    for (const wanted of [true, false]) {
      await done.press('Space');
      await until(`the action is done: ${wanted}`, async () => (await inUse(app, id)).actions[0].done === wanted);
    }
    await tab(app, 'Trascrizione').click();
    await pane(app).getByRole('region', { name: 'Trascrizione della riunione' }).getByText('Buongiorno a tutti.').waitFor();
    await app.button('Copia', pane(app)).click();
    await until('the transcript is in the clipboard', async () => /00:05 Bruno ordina il cemento entro venerdì\./.test(await app.clipboard()));
    await tab(app, 'Sintesi').click();
    await pane(app).getByText(MINUTES.summary).waitFor();
  })],
  ['«Altre azioni»: «Rinomina» ed «Elimina»', withMeeting('Nome provvisorio', { lines: LINES }, async (app, id, title) => {
    await openMeeting(app, id, title);
    const menu = async (name) => {
      await app.button('Altre azioni', pane(app)).click();
      await app.page.getByRole('menuitem', { name, exact: true }).click();
    };
    await menu('Rinomina');
    const dialog = app.page.getByRole('dialog', { name: 'Rinomina riunione' });
    await app.field('Nome', dialog).fill('');
    await until('an empty name is refused', () => app.button('Salva', dialog).isDisabled());
    await app.button('Annulla', dialog).click();
    await dialog.waitFor({ state: 'hidden' });
    await menu('Rinomina');
    await app.field('Nome', dialog).fill('Nome definitivo');
    await app.button('Salva', dialog).click();
    await until('renamed', async () => (await read(app, id)).meeting.title === 'Nome definitivo');
    await row(app, id).getByText('Nome definitivo').waitFor();
    await menu('Elimina');
    await question(app).getByText('Eliminare «Nome definitivo»?').first().waitFor();
    await app.button('Annulla', question(app)).click();
    await question(app).waitFor({ state: 'hidden' });
    assert.ok(await listed(app, id));
    await menu('Elimina');
    await app.button('Elimina', question(app)).click();
    await until('deleted', async () => !(await listed(app, id)));
    await row(app, id).waitFor({ state: 'detached' });
  })],
  ['«Ascolta la registrazione»: riproduci, posizione, velocità, salto da un orario ed «Elimina audio»', withMeeting('Da riascoltare', { lines: LINES, minutes: MINUTES, kept: 'kept_by_choice' }, async (app, id, title) => {
    await openMeeting(app, id, title);
    await app.button('Ascolta la registrazione', pane(app)).click();
    const player = pane(app).getByRole('group', { name: `Registrazione di «${title}»` });
    await app.button('Riproduci', player).click();
    await app.button('Pausa', player).click();
    await app.button('Riproduci', player).waitFor();
    const position = player.getByRole('slider', { name: 'Posizione' });
    const at = async () => Number(await position.getAttribute('aria-valuenow'));
    await position.press('Home');
    await until('at the start', async () => (await at()) < 1);
    await position.press('ArrowRight');
    await until('five seconds on', async () => (await at()) >= 4);
    await position.press('Home');
    await until('back at the start', async () => (await at()) < 1);
    const rate = player.locator('[data-slot="audio-player-rate"]');
    const speed = await rate.innerText();
    await rate.click();
    await until('another speed', async () => (await rate.innerText()) !== speed);
    await tab(app, 'Trascrizione').click();
    await app.button('Vai a 0:05', pane(app)).click();
    await until('the recording is at the passage', async () => (await at()) >= 4.9);
    await pane(app).locator('[aria-current="true"]').filter({ hasText: 'Bruno ordina il cemento' }).first().waitFor();
    await app.button('Elimina audio', pane(app)).click();
    await app.button('Annulla', question(app)).click();
    await question(app).waitFor({ state: 'hidden' });
    assert.ok(!(await read(app, id)).audio_removed);
    await app.button('Elimina audio', pane(app)).click();
    await app.button('Elimina audio', question(app)).click();
    await until('the audio is gone', async () => (await read(app, id)).audio_removed);
    await player.waitFor({ state: 'detached' });
    await until('its file too', () => fs.access(path.join(app.session.data, 'meetings', String(id), 'synthetic.wav')).then(() => false, () => true));
  })],
  ['Senza motore: la riga e il dettaglio portano a Impostazioni › Riunioni', withMeeting('In attesa del motore', {}, async (app, id, title) => {
    await ready(app);
    const engine = app.page.getByRole('combobox', { name: 'Motore di trascrizione' });
    await app.place('Riunioni');
    await row(app, id).getByText('Da trascrivere').waitFor();
    await app.button(`Apri Impostazioni › Riunioni: ${title}`, row(app, id)).click();
    await engine.waitFor();
    await app.folder('Posta in arrivo');
    await openMeeting(app, id, title);
    await app.button('Apri Impostazioni › Riunioni', pane(app)).click();
    await engine.waitFor();
  })],
  ['«Trascrivi» manda l’audio al servizio, «Annulla» lo ferma, «Riprova» arriva al testo e alla sintesi', withMeeting('Da trascrivere adesso', {}, transcribing(async (app, id, title) => {
    await openMeeting(app, id, title);
    const release = hold();
    const before = asked.length;
    try {
      await app.button('Trascrivi', pane(app)).click();
      const sent = await until('the service has the audio', () => asked.slice(before).find((one) => one.form));
      assert.equal(sent.path, '/v1/audio/transcriptions');
      assert.equal(sent.key, 'Bearer chiave-di-prova');
      assert.match(sent.form, /voce-prova/);
      assert.match(sent.form, /RIFF/);
      await pane(app).getByText('Sto trascrivendo la riunione').first().waitFor();
      await app.button('Annulla', pane(app)).click();
      await pane(app).getByText('La trascrizione è stata annullata.').waitFor();
    } finally { release(); }
    // The cancelled job lets go of the meeting only when its request has an end: until then «Riprova» is refused.
    await until('transcribed', async () => {
      if ((await read(app, id)).transcripts.length) return true;
      await app.button('Riprova', pane(app)).click({ timeout: 1000 });
    }, { every: 1500 });
    await pane(app).getByText(MINUTES.summary).waitFor();
    await pane(app).getByText('Ordinare il cemento').first().waitFor();
    await pane(app).getByText('L\'audio è stato eliminato dopo la trascrizione.').waitFor();
    await tab(app, 'Trascrizione').click();
    await pane(app).getByText('Bruno ordina il cemento entro venerdì.').waitFor();
    assert.ok((await read(app, id)).audio_removed);
  }))],
  ['Una trascrizione non riuscita dice perché, e «Riprova» sulla riga la rifà', withMeeting('Servizio in errore', {}, transcribing(async (app, id, title) => {
    await openMeeting(app, id, title);
    ai.status = 500;
    try {
      await app.button('Trascrivi', pane(app)).click();
      await pane(app).getByText(/Il servizio di trascrizione ha risposto con errore 500/).waitFor();
    } finally { ai.status = 200; }
    await row(app, id).getByText('Trascrizione non riuscita').waitFor();
    await app.button(`Riprova la trascrizione: ${title}`, row(app, id)).click();
    await until('transcribed', async () => (await read(app, id)).transcripts.length === 1);
    await pane(app).getByText(MINUTES.summary).waitFor();
  }))],
  ['Una trascrizione vuota: «Trascrivi di nuovo»', withMeeting('Senza parole', { lines: [], kept: 'empty_transcript' }, transcribing(async (app, id, title) => {
    await openMeeting(app, id, title);
    await pane(app).getByText('Nessun testo trascritto').waitFor();
    await app.button('Trascrivi di nuovo', pane(app)).click();
    await until('there is a text', async () => (await read(app, id)).meeting.transcript.includes('cemento'));
    await pane(app).getByText(MINUTES.summary).waitFor();
  }))],
  ['Una trascrizione vuota: «Elimina audio»', withMeeting('Silenzio registrato', { lines: [], kept: 'empty_transcript' }, async (app, id, title) => {
    await openMeeting(app, id, title);
    await pane(app).getByText('Nessun testo trascritto').waitFor();
    await app.button('Elimina audio', pane(app)).first().click();
    await app.button('Elimina audio', question(app)).click();
    await until('the audio is gone', async () => (await read(app, id)).audio_removed);
    await pane(app).getByText('Nessuna trascrizione', { exact: true }).waitFor();
  })],
  ['Una registrazione interrotta: «Apri recupero registrazione», «Recupera audio», poi «Elimina audio»', withMeeting('Registrazione a metà', { state: 'interrupted' }, transcribing(async (app, id, title) => {
    // An interruption is known from the start of the program or from a change to the meeting.
    await app.invoke('meeting_update', { id, title, eventId: null, includedInSearch: true, expectedRevision: (await read(app, id)).revision });
    await app.button('Apri recupero registrazione').click();
    await pane(app).getByText('La registrazione si è interrotta').waitFor();
    await app.button('Recupera audio', pane(app)).click();
    await until('recovered', async () => (await read(app, id)).capture.state === 'saved');
    await pane(app).getByText(MINUTES.summary).waitFor();
    await app.button('Apri recupero registrazione').waitFor({ state: 'detached' });
    await pane(app).getByText('Registrazione con interruzioni: l\'audio è conservato.').waitFor();
    await app.button('Elimina audio', pane(app)).click();
    await app.button('Elimina audio', question(app)).click();
    await until('the audio is gone', async () => (await read(app, id)).audio_removed);
  }))],
  ['«Genera sintesi», «Annulla», un errore del modello e «Riprova»', withMeeting('Senza sintesi', { lines: LINES, audio: false }, async (app, id, title) => {
    await ready(app);
    ai.answer = minutesOf;
    await openMeeting(app, id, title);
    const before = asked.length;
    const release = hold();
    try {
      await app.button('Genera sintesi', pane(app)).click();
      await until('the model has the transcript', () => asked.slice(before).some((one) => one.messages && prompt(one).includes('Bruno ordina il cemento')));
      await pane(app).getByText('Sto scrivendo la sintesi').first().waitFor();
      await app.button('Annulla', pane(app)).click();
      await pane(app).getByText('La sintesi è stata annullata.').waitFor();
    } finally { release(); }
    ai.status = 429;
    try {
      const failed = pane(app).getByText(/Il modello non ha completato il verbale/);
      const cancelled = pane(app).getByText('La sintesi è stata annullata.');
      await until('the model fails', async () => {
        if (await failed.isVisible()) return true;
        // Refused while the cancelled work is still ending. Never the «Riprova» of the failure waited for: it would start over.
        if (await cancelled.isVisible()) await app.button('Riprova', pane(app)).click({ timeout: 1000 });
      }, { every: 500 });
    } finally { ai.status = 200; }
    await app.button('Riprova', pane(app)).click();
    await pane(app).getByText(MINUTES.summary).waitFor();
    const { actions } = await inUse(app, id);
    assert.deepEqual([actions[0].text, actions[0].owner, actions[0].due], MINUTES.actions[0]);
  })],
  ['Senza assistente la sintesi porta a Impostazioni › Assistente', withMeeting('Senza assistente', { lines: LINES, audio: false }, async (app, id, title) => {
    await ready(app, { ai_provider: 'Offline', ai_base_url: '', ai_model: '' });
    try {
      await openMeeting(app, id, title);
      await pane(app).getByText('Configura un assistente per avere la sintesi.').waitFor();
      await app.button('Apri Impostazioni', pane(app)).click();
      await app.page.getByRole('combobox', { name: 'Provider', exact: true }).waitFor();
    } finally { await ready(app); }
  })],
  ['«Fonti» dell’assistente apre la riunione sul passaggio', withMeeting('Fornitura per il tetto', { lines: LINES, audio: false }, async (app, id, title) => {
    await ready(app);
    await app.place('Assistente');
    const asking = 'Chi ordina il cemento nella riunione?';
    assert.match(prompt(await answered(app, asking, 'Lo ordina Bruno, lo dice la riunione.')), /Meeting \[\d+\] Fornitura per il tetto [\s\S]*Bruno ordina il cemento/);
    await openSource(app, asking, new RegExp(`^${title} · 0?0:05`));
    await until('the passage is the one asked for', async () => (await pane(app).getAttribute('data-key')) === `m:${id}` && (await pane(app).getAttribute('data-segment')) === 'segment-2');
    await pane(app).getByText('Bruno ordina il cemento entro venerdì.').waitFor();
  })],
  ['Una riunione illeggibile: «Riprova» la legge quando il file è a posto', withMeeting('File rovinato', { lines: LINES, audio: false, schema: 3 }, async (app, id) => {
    await app.place('Riunioni');
    await row(app, id).getByRole('button').first().click();
    await pane(app).getByText('Non riesco a leggere questa riunione.').waitFor();
    const file = path.join(app.session.data, 'meetings', String(id), 'session.json');
    await fs.writeFile(file, JSON.stringify({ ...JSON.parse(await fs.readFile(file, 'utf8')), schema_version: 2 }));
    await app.button('Riprova', pane(app)).click();
    await pane(app).getByRole('heading', { name: 'File rovinato' }).first().waitFor();
  })],
  ['L’elenco illeggibile: «Riprova» lo rilegge', withMeeting('Torna nell’elenco', { lines: LINES, audio: false }, async (app, id) => {
    const folder = path.join(app.session.data, 'meetings');
    // Another program may be reading a file of the folder for a moment: Windows then refuses the new name.
    await until('the folder is put aside', () => fs.rename(folder, `${folder}-aside`).then(() => true));
    try {
      await fs.writeFile(folder, 'not a folder');
      await app.place('Riunioni');
      await list(app).getByText('Non riesco a leggere le riunioni.').waitFor();
    } finally {
      await fs.rm(folder, { force: true, recursive: true });
      await until('the folder is back', () => fs.rename(`${folder}-aside`, folder).then(() => true));
    }
    await app.button('Riprova', list(app)).click();
    await row(app, id).waitFor();
  })],
  ['«Mostra altre riunioni» continua l’elenco', async (app) => {
    const ids = [];
    try {
      for (let i = 1; i <= 52; i++) ids.push(await plant(app, `Vecchia riunione ${i}`, { lines: LINES, audio: false, ageDays: 400 + i }));
      await app.place('Riunioni');
      await list(app).locator('[data-row-key^="m:"]').first().waitFor();
      assert.equal(await row(app, ids.at(-1)).count(), 0);
      await app.button('Mostra altre riunioni', list(app)).click();
      await row(app, ids.at(-1)).waitFor();
    } finally {
      await until('the meetings are deleted', async () => {
        await app.page.evaluate(async (all) => { for (const id of all) await window.__TAURI_INTERNALS__.invoke('meeting_delete', { id }).catch(() => {}); }, ids);
        return !(await app.invoke('meeting_list_page', { offset: 0, limit: 50 })).items.some((item) => ids.includes(item.meeting.id));
      }, { timeout: 60000 });
    }
  }],
  ['Finestra stretta: «Torna alle riunioni»', withMeeting('In poco spazio', { lines: LINES, audio: false }, async (app, id, title) => {
    await openMeeting(app, id, title);
    const cdp = await app.page.context().newCDPSession(app.page);
    try {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: 600, height: 800, deviceScaleFactor: 1, mobile: false });
      await app.button('Torna alle riunioni').click();
      await list(app).waitFor();
      await pane(app).waitFor({ state: 'hidden' });
      await row(app, id).getByRole('button', { name: title }).first().click();
      await pane(app).getByRole('heading', { name: title }).first().waitFor();
    } finally {
      await cdp.send('Emulation.clearDeviceMetricsOverride');
      await cdp.detach();
    }
    await list(app).waitFor();
    await pane(app).waitFor();
  })],
  ['Impostazioni › Riunioni: lingua, motore, modello remoto, audio e anticipo si salvano', async (app) => {
    await ready(app);
    const kept = ({ meeting_language, meeting_engine, meeting_remote_model, meeting_keep_audio, meeting_reminders, reminder_lead_minutes }) => [meeting_language, meeting_engine, meeting_remote_model, meeting_keep_audio, meeting_reminders, reminder_lead_minutes];
    const original = await settings(app);
    await app.section('Riunioni');
    try {
      await app.choose('Lingua della trascrizione', 'English');
      await app.choose('Motore di trascrizione', 'Esterno compatibile OpenAI');
      await app.field('Modello remoto').fill('voce-grande');
      await app.choose('Anticipo del promemoria', original.reminder_lead_minutes === 10 ? '5 minuti prima' : '10 minuti prima');
      await toggle(app, 'Conserva l’audio').press('Space');
      await save(app);
      assert.deepEqual(kept(await settings(app)), ['en', 'external', 'voce-grande', !original.meeting_keep_audio, original.meeting_reminders, original.reminder_lead_minutes === 10 ? 5 : 10]);
      await toggle(app, 'Promemoria riunioni').press('Space');
      await until('no reminder, no time for it', () => app.page.getByRole('combobox', { name: 'Anticipo del promemoria' }).isDisabled());
      await app.button('Annulla modifiche').click();
      await until('as saved', () => app.page.getByRole('combobox', { name: 'Anticipo del promemoria' }).isEnabled());
      await app.choose('Motore di trascrizione', 'Server di calcolo');
      await app.page.getByRole('combobox', { name: 'Modello', exact: true }).waitFor();
      await app.choose('Lingua della trascrizione', 'Italiano');
      await save(app);
      assert.deepEqual(kept(await settings(app)).slice(0, 2), ['it', 'compute']);
    } finally {
      const { meeting_language, meeting_engine, meeting_remote_model, meeting_keep_audio, reminder_lead_minutes } = original;
      await ready(app, { meeting_language, meeting_engine, meeting_remote_model, meeting_keep_audio, reminder_lead_minutes });
    }
  }],
  ['Impostazioni › Riunioni: «Elimina l\'audio…» toglie l’audio già trascritto', withMeeting('Audio da liberare', { lines: LINES, minutes: MINUTES, kept: 'kept_by_choice' }, async (app, id) => {
    await app.section('Riunioni');
    await app.button('Elimina l\'audio…').click();
    await question(app).getByText(/^Eliminare l’audio di \d+ riunion[ei]\?$/).first().waitFor();
    await app.button('Annulla', question(app)).click();
    await question(app).waitFor({ state: 'hidden' });
    assert.ok(!(await read(app, id)).audio_removed);
    await app.button('Elimina l\'audio…').click();
    await app.button('Elimina l\'audio', question(app)).click();
    await app.page.getByText(/^Audio eliminato: /).first().waitFor();
    const left = await read(app, id);
    assert.ok(left.audio_removed && left.transcripts.length === 1);
    await app.button('Elimina l\'audio…').click();
    await app.page.getByText('Non c’è audio da eliminare.').first().waitFor();
  })],
  ['Il promemoria di una riunione: «Entra», «Entra e registra», «Chiudi» ed Esc', async (app) => {
    const titles = ['Chiamata con Carla', 'Chiamata con Dario'];
    const { calendars } = app.google;
    let browser;
    titles.forEach((summary, i) => calendars.put(ME, { summary, hangoutLink: `https://meet.google.com/pro-memo-${i}aa`, ...times(Date.now() + 40_000 + i * 1000, 30) }));
    try {
      await synced(app, titles);
      // The program reads Google's events for the reminders once a minute.
      const opened = await app.reminders(90000);
      browser = opened.browser;
      const reminder = opened.page;
      const chip = (title) => reminder.getByRole('region', { name: `Promemoria: ${title}` });
      for (const title of titles) await chip(title).waitFor();
      // Both open the browser of the computer: they are there, and are not pressed.
      for (const name of ['Entra', 'Entra e registra']) {
        await app.button(name, chip(titles[0])).waitFor();
        assert.ok(await app.button(name, chip(titles[0])).isEnabled());
      }
      { // TEMP diagnosis
        const say = async (what, run) => { const t = Date.now(); console.log('DIAG', what, Date.now() - t, JSON.stringify(await Promise.race([run(), new Promise((r) => setTimeout(r, 4000, 'no answer'))]).catch((e) => e.message.slice(0, 900)))); };
        await delay(1500);
        await say('page', () => reminder.evaluate(() => { const b = document.querySelector('[aria-label="Chiudi"]').getBoundingClientRect(); const at = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return { vis: document.visibilityState, focus: document.hasFocus(), w: innerWidth, h: innerHeight, dpr: devicePixelRatio, b, at: at?.outerHTML.slice(0, 300), chips: [...document.querySelectorAll('.chip')].map((c) => { const r = c.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; }) }; }));
        await say('raf', () => reminder.evaluate(() => new Promise((r) => { const t = performance.now(); requestAnimationFrame(() => requestAnimationFrame(() => r(performance.now() - t))); })));
        await say('shot', async () => { await reminder.screenshot({ path: path.join(out, 'reminder.png'), timeout: 3500 }); return 'ok'; });
        for (const [what, run] of [['click', () => app.button('Chiudi', chip(titles[0])).click({ timeout: 3500 })], ['force', () => app.button('Chiudi', chip(titles[0])).click({ timeout: 3500, force: true })], ['mouse', async () => { const b = await app.button('Chiudi', chip(titles[0])).boundingBox(); await reminder.mouse.click(b.x + b.width / 2, b.y + b.height / 2); }], ['enter', () => app.button('Chiudi', chip(titles[0])).press('Enter', { timeout: 3500 })]]) {
          await say(what, async () => { await run(); await delay(500); return { visible: await chip(titles[0]).isVisible() }; });
          if (!(await chip(titles[0]).isVisible())) break;
        }
      }
      // A press in the first 600 ms is ignored, as it was meant for what was there before.
      await until('the first is closed', async () => {
        if (await chip(titles[0]).isVisible()) await app.button('Chiudi', chip(titles[0])).click({ timeout: 1000 });
        return !(await chip(titles[0]).isVisible());
      }, { every: 700 });
      await chip(titles[1]).waitFor();
      await reminder.keyboard.press('Escape').catch(() => {});
      await app.noReminders(reminder);
    } finally {
      await browser?.close();
      for (const title of titles) for (const one of calendars.named(ME, title)) calendars.save(ME, { ...one, status: 'cancelled' });
    }
  }],
  ['La cronologia elenca ciò che è successo, i filtri la dividono e «Carica altri» la continua', async (app) => {
    const { items } = await app.invoke('list_mail', { query: { folder: 'Inbox', threads: false, offset: 0, limit: 1, search: '' } });
    // A page is 100 rows: actions taken back at once make them without a word to Google. A run of the same action is
    // one row on the screen, so the oldest, which only «Carica altri» reaches, is another action.
    await app.page.evaluate(async (id) => {
      const { invoke } = window.__TAURI_INTERNALS__;
      for (let i = 0; i <= 100; i++) await invoke('undo_action', { id: (await invoke('queue_mail_action', { id, action: i ? 'archive' : 'moveToTrash', value: null })).id });
    }, items[0].id);
    await app.folder('Cronologia delle attività');
    const page = app.page.locator('section.activity-page');
    const all = app.button('Vedi tutta l’attività');
    await page.or(all).first().waitFor();
    if (await all.isVisible()) await all.click();
    const rows = page.locator('[data-activity-seq]');
    await rows.first().waitFor();
    const oldest = rows.filter({ hasText: 'Spostato nel cestino' }).filter({ hasText: 'Annullato' });
    const before = await rows.count();
    const trashed = await oldest.count();
    await app.button('Carica altri', page).click();
    await until('older rows', async () => (await rows.count()) > before && (await oldest.count()) > trashed);
    for (const name of ['Azioni', 'Eventi', 'Errori', 'Tutto']) {
      const filter = app.button(name, page);
      await filter.click();
      await until(`${name} is chosen`, async () => (await filter.getAttribute('aria-pressed')) === 'true');
      await rows.first().or(page.getByText(/^(Nessuna attività|Niente in questa categoria\.)$/)).first().waitFor();
    }
    assert.equal(await page.getByText('La cronologia non è disponibile in questo momento.').count(), 0);
  }],
  ['«Attività in corso» apre l’elenco, e la riga porta alla sua pagina', async (app) => {
    // Google's contacts answer only when told: until then the synchronisation is in progress.
    const answer = app.google.answer;
    const waiting = [];
    let syncing;
    // The area of the contacts gives this permission; without it there is nothing to read.
    const linked = async () => (await app.invoke('contacts_books')).find((book) => book.label === `Google · ${ME}`).last_sync;
    if (!(await linked())) {
      await app.place('Rubrica');
      await app.button('Consenti la lettura').first().click();
      await app.approve();
      await until('the contacts are read', linked, { timeout: 60000 });
    }
    app.google.answer = (request, ...rest) => request.headers.host?.startsWith('people.googleapis.com') ? waiting.push([request, ...rest]) : answer.call(app.google, request, ...rest);
    try {
      syncing = app.invoke('contacts_sync').catch(() => {});
      await app.button('Attività in corso: apri l’elenco').click();
      const running = app.page.locator('#activity-panel [data-activity-id]').filter({ hasText: /contatti|rubrica/i }).first();
      await running.getByRole('button').first().click();
      await app.page.getByRole('list', { name: 'Contatti' }).waitFor();
    } finally {
      delete app.google.answer;
      for (const held of waiting) app.google.answer(...held);
      await syncing;
    }
  }],
];
