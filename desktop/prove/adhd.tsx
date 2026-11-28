// A shell for a mail client made for ADHD, as a clickable prototype (a throwaway page: /prove/adhd.html). Every part is
// Sigrid's; the mail is the preview's sample. Nothing is sent: «Invia» waits 900 ms and says so.
//
// WHAT IS ON THE SCREEN AND WHERE EACH ACTION GOES
//   Posta (the only screen)  the inbox with the first message open beside it · a row → that message
//                            Rispondi → the reply opens under the message, the list stays
//                            Archivia / Più tardi → the next message, one notice with Undo
//   Risposta (under the message)  Invia: empty → an error on the field · else 900 ms of «Invio…» → a notice, the next
//                            message · Annulla → the form closes, the draft kept
//   Calendario, Rubrica, Meeting, Assistente: an empty place that says it is not part of this prototype
// STATE (kept across a reload in localStorage): place, at (the open message), done, replying, draft, rail
import { useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { MotionProvider, WordsProvider } from '@acaprino/sigrid';
import { Avatar, Badge, Button, Cluster, Column, Count, Heading, Icon, Text, Textarea } from '@acaprino/sigrid/primitives';
import { Empty, FormField, ItemList, ItemRow, SearchField, Toasts, type ToastItem } from '@acaprino/sigrid/components';
import { AppShell, ContentSplit, NavItem, Sidebar, SidebarGroup, SidebarRow, TitleBar, Toolbar, ToolbarBrand, ToolbarButton, ToolbarSpacer, ToolbarTab, ToolbarTabs } from '@acaprino/sigrid/layout';
import { KeyHints } from '@acaprino/sigrid/assemblies';
import { applyLook, savedLook } from '../src/theme/apply-look';
import { qamilleWords } from '../src/ui/words';

applyLook(document.documentElement, savedLook(), document.documentElement.dataset.scheme === 'dark' ? 'dark' : 'light');

type Mail = { from: string; subject: string; when: string; body: string; asks: boolean };
const MAIL: Mail[] = [
  { from: 'Maria Rossi', subject: 'Q4 proposal: can you review by Thursday?', when: '13:10', asks: true, body: 'I attached the Q4 proposal draft. Could you review the budget section and send me your comments by Thursday? We also need to decide the launch date before the board meeting.' },
  { from: 'Luca Bianchi', subject: 'Design review moved to 3 pm', when: '11:42', asks: true, body: 'The design review moves to 3 pm today, same room. Can you make it?' },
  { from: 'Sofia', subject: 'Dinner on Saturday?', when: '09:05', asks: true, body: 'Ciao! Are you free for dinner on Saturday? I was thinking of the place near the station.' },
  { from: 'Paolo Verdi', subject: 'Invitation: Partnership kickoff @ Tue 10:00', when: 'ieri', asks: false, body: 'You are invited to the partnership kickoff, Tuesday at 10:00.' },
  { from: 'Contabilità', subject: 'Fattura 2291 di ottobre', when: '31 ott', asks: false, body: 'In allegato la fattura 2291 di ottobre.' },
  { from: 'Newsletter', subject: 'Le novità della settimana', when: '30 ott', asks: false, body: 'Le novità della settimana, in cinque minuti.' },
];
const FOLDERS = [['inbox', 'Posta in arrivo', 6], ['tasks', 'Da fare', 2], ['clock', 'Posticipati', 0], ['rename', 'Bozze', 1], ['send', 'Inviati', 0], ['archive', 'Archivio', 0]] as const;
const PLACES = [['mail', 'Posta'], ['date', 'Calendario'], ['contacts', 'Rubrica'], ['mic', 'Meeting'], ['ai', 'Assistente']] as const;
type Verdict = 'replied' | 'archived' | 'later';
type State = { place: string; at: number; done: Record<number, Verdict>; replying: boolean; draft: string; rail: boolean };
const KEY = 'qamille:prove-posta';
const START: State = { place: 'mail', at: 0, done: {}, replying: false, draft: '', rail: false };
function kept(): State {
  try {
    return { ...START, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<State>) };
  } catch {
    return START;
  }
}

function Prototype() {
  const [s, setS] = useState<State>(kept);
  const [notices, setNotices] = useState<ToastItem[]>([]);
  const [search, setSearch] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const set = (patch: Partial<State>) => setS((now) => ({ ...now, ...patch }));
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch {
      // Without storage the prototype starts again at every load.
    }
  }, [s]);

  const mail = MAIL[s.at]!;
  const cleared = Object.keys(s.done).length;
  const say = (text: string, undo?: () => void) =>
    // One notice at a time: the newest takes the place of the one before it, so nothing piles up at the edge of the eye.
    setNotices([{ id: crypto.randomUUID(), text, ...(undo ? { undo: { onClick: undo } } : {}) }]);
  const next = (verdict: Verdict, word: string) => {
    const before = s;
    const done = { ...s.done, [s.at]: verdict };
    const left = MAIL.map((_, i) => i).filter((i) => !done[i]);
    // The next message that still waits opens beside the list.
    setS({ ...s, done, at: left.find((i) => i > s.at) ?? left[0] ?? s.at, replying: false, draft: '' });
    say(word, () => setS(before));
  };
  const send = () => {
    if (!s.draft.trim()) {
      setError('Scrivi la risposta prima di inviarla.');
      return;
    }
    setError('');
    setSending(true);
    // Nothing is sent: the wait stands for the server's.
    setTimeout(() => {
      setSending(false);
      next('replied', `Risposta inviata a ${mail.from}`);
    }, 900);
  };

  const message = (m: Mail) => (
    <>
      <Column gap="sm">
        {m.asks ? <Cluster gap="sm"><Badge tone="warning">Chiede una risposta</Badge></Cluster> : null}
        <Heading>{m.subject}</Heading>
        <Cluster gap="md" wrap={false}>
          <Avatar name={m.from} size="sm" decorative />
          <Column gap="xs">
            <Text variant="strong">{m.from}</Text>
            <Text variant="note">a te · {m.when}</Text>
          </Column>
        </Cluster>
      </Column>
      <Text as="p">{m.body}</Text>
    </>
  );

  const waiting = MAIL.length - cleared;
  const posta = (
    <ContentSplit
      asideLabel="Messaggi"
      width="lg"
      aside={
        <Column gap="sm" pad="sm">
          <Cluster gap="sm" wrap={false}>
            <Heading size="small">Posta in arrivo</Heading>
            <Text variant="note">{waiting} da leggere</Text>
          </Cluster>
          <ItemList aria-label="Messaggi">
            {MAIL.map((m, i) => (
              <ItemRow key={m.from} title={m.from} description={m.subject} meta={m.when} unread={!s.done[i]} current={s.at === i} onClick={() => { setError(''); set({ at: i, replying: false }); }} />
            ))}
          </ItemList>
        </Column>
      }
    >
      <Column gap="lg" pad="lg">
        <Cluster gap="sm">
          <Button disabled={s.replying} onClick={() => set({ replying: true })}><Icon name="reply" />Rispondi</Button>
          <Button variant="outline" onClick={() => next('archived', 'Archiviato')}><Icon name="archive" />Archivia</Button>
          <Button variant="outline" onClick={() => next('later', 'Rimandato a domani')}><Icon name="clock" />Più tardi</Button>
        </Cluster>
        {message(mail)}
        {s.replying ? (
          <Column gap="sm">
            <FormField label={`Rispondi a ${mail.from}`} error={error || undefined} required>
              <Textarea autoFocus value={s.draft} onChange={(event) => { set({ draft: event.target.value }); if (error) setError(''); }} maxRows={10} disabled={sending} />
            </FormField>
            <Cluster gap="sm">
              <Button onClick={send} loading={sending} loadingText="Invio…"><Icon name="send" />Invia</Button>
              <Button variant="ghost" disabled={sending} onClick={() => { setError(''); set({ replying: false }); }}>Annulla</Button>
              <Text variant="note">La bozza si salva da sola.</Text>
            </Cluster>
          </Column>
        ) : null}
      </Column>
    </ContentSplit>
  );

  const inMail = s.place === 'mail';
  const content = inMail ? posta : (
    <Column pad="lg" width="prose">
      <Empty icon={<Icon name="info" />} title={PLACES.find(([id]) => id === s.place)?.[1]} description="Questo luogo non fa parte del prototipo: ha la stessa cornice e gli stessi comandi allo stesso posto." />
    </Column>
  );
  return (
    <>
      <AppShell
        frame="sheet"
        contentLabel="Posta"
        titleBar={
          <TitleBar>
            <Toolbar aria-label="Qamille">
              <ToolbarBrand name="Qamille" />
              <ToolbarTabs aria-label="Luoghi" value={s.place} onValueChange={(place) => set({ place })}>
                {PLACES.map(([icon, label]) => <ToolbarTab key={icon} value={icon} icon={<Icon name={icon} />}>{label}</ToolbarTab>)}
              </ToolbarTabs>
              <ToolbarSpacer />
              <ToolbarButton label="Nuovo messaggio" icon={<Icon name="plus" />} shortcut="N" variant="outline" onClick={() => say('Un nuovo messaggio si aprirebbe qui')}>Nuovo messaggio</ToolbarButton>
              <div className="w-64"><SearchField aria-label="Cerca nella posta" value={search} onValueChange={setSearch} placeholder="Cerca nella posta" variant="outline" /></div>
            </Toolbar>
          </TitleBar>
        }
        sidebar={
          inMail ? (
            <Sidebar aria-label="Barra laterale" collapsed={s.rail} onCollapsedChange={(rail) => set({ rail })} footer={<SidebarRow leading={<Avatar name="Alex" size="xs" decorative />}>Alex</SidebarRow>}>
              <SidebarGroup label="Cartelle">
                {FOLDERS.map(([icon, label, count], i) => (
                  <NavItem key={label} current={i === 0} icon={<Icon name={icon} />} end={count ? <Count value={i === 0 ? waiting : count} /> : undefined} >{label}</NavItem>
                ))}
              </SidebarGroup>
            </Sidebar>
          ) : undefined
        }
        footer={
          <>
            <Text>Sincronizzato</Text>
            <ToolbarSpacer />
            <KeyHints ids={[{ keys: 'R', label: 'rispondi' }]} />
            <KeyHints ids={[{ keys: 'E', label: 'archivia' }]} />
          </>
        }
      >
        {content}
      </AppShell>
      <Toasts items={notices} durationMs={5000} onDismiss={(id) => setNotices((list) => list.filter((notice) => notice.id !== id))} />
    </>
  );
}

createRoot(document.getElementById('app')!).render(
  <WordsProvider words={qamilleWords(true)}>
    <MotionProvider animated>
      <Prototype />
    </MotionProvider>
  </WordsProvider>,
);
