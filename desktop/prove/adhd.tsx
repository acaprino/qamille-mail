// A shell for a mail client made for ADHD, as a clickable prototype (a throwaway page: /prove/adhd.html). Every part is
// Sigrid's; the mail is the preview's sample. Nothing is sent: «Invia» waits 900 ms and says so.
//
// SCREENS AND WHERE EACH ACTION GOES
//   Oggi (the start)        «Inizia a smistare» → Smista · a row of «Chiedono una risposta» → Posta, that message open
//   Smista (one at a time)  Rispondi → the reply form in place · Archivia / Più tardi / Salta → the next message, with Undo
//                           after the last one → Fatto
//   Risposta (in place)     Invia: empty → an error on the field · else 900 ms of «Invio…» → a notice, the next message
//                           Annulla → back to the message, the draft kept
//   Fatto                   «Torna a Oggi» → Oggi · «Ricomincia» → Smista from the first
//   Posta (the list)        a row → the message in the inspector · Archivia / Rispondi at the foot
//   Calendario, Rubrica, Meeting, Assistente: an empty place that says it is not part of this prototype
// STATE (kept across a reload in localStorage, key qamille:prove-adhd)
//   place, screen, at (the message being cleared), done (what was decided for each), draft, rail, open (the inspector)
import { useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { MotionProvider, WordsProvider } from '@acaprino/sigrid';
import { Avatar, Badge, Button, Card, Cluster, Column, Count, Heading, Icon, Progress, Text, Textarea } from '@acaprino/sigrid/primitives';
import { Empty, FormField, ItemList, ItemRow, SearchField, Toasts, type ToastItem } from '@acaprino/sigrid/components';
import { AppShell, Inspector, NavItem, Sidebar, SidebarGroup, SidebarRow, TitleBar, Toolbar, ToolbarBrand, ToolbarButton, ToolbarSpacer, ToolbarTab, ToolbarTabs } from '@acaprino/sigrid/layout';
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
type Verdict = 'replied' | 'archived' | 'later' | 'skipped';
type Screen = 'today' | 'triage' | 'reply' | 'done' | 'list';
type State = { place: string; screen: Screen; at: number; done: Record<number, Verdict>; draft: string; rail: boolean; open: boolean };
const count = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);
const KEY = 'qamille:prove-adhd';
const START: State = { place: 'mail', screen: 'today', at: 0, done: {}, draft: '', rail: true, open: false };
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
    const at = s.at + 1;
    setS({ ...s, done, at: Math.min(at, MAIL.length - 1), screen: at >= MAIL.length ? 'done' : 'triage', draft: '' });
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

  const asking = MAIL.map((m, i) => [m, i] as const).filter(([m, i]) => m.asks && !s.done[i]);
  const waiting = MAIL.length - cleared;
  const tally = (verdict: Verdict) => Object.values(s.done).filter((d) => d === verdict).length;
  const screens: Record<Screen, ReactNode> = {
    today: (
      <Column gap="lg" pad="lg" width="prose">
        <Column gap="xs">
          <Heading size="page">Oggi</Heading>
          <Text variant="note">{asking.length} chiedono una risposta · {waiting} in tutto da smistare</Text>
        </Column>
        {waiting > 0 ? (
          <Cluster gap="sm">
            <Button onClick={() => set({ screen: 'triage', at: Math.min(...MAIL.map((_, i) => i).filter((i) => !s.done[i])) })}><Icon name="play" />Inizia a smistare</Button>
            <Text variant="note">Un messaggio alla volta, circa {Math.max(1, waiting)} minuti.</Text>
          </Cluster>
        ) : null}
        {asking.length > 0 ? (
          <Column gap="sm">
            <Heading size="section">Chiedono una risposta</Heading>
            <ItemList aria-label="Chiedono una risposta">
              {asking.map(([m, i]) => (
                <ItemRow key={m.from} title={m.from} description={m.subject} meta={m.when} unread onClick={() => set({ screen: 'list', at: i, open: true })} />
              ))}
            </ItemList>
          </Column>
        ) : (
          <Empty icon={<Icon name="check" />} title="Nessuno aspetta una tua risposta" description="Il resto può aspettare." />
        )}
      </Column>
    ),
    triage: (
      <Column gap="lg" pad="lg" width="prose">
        <Column gap="sm">
          <Cluster gap="sm">
            <Heading size="small">Da smistare</Heading>
            <Text variant="note">{s.at + 1} di {MAIL.length}</Text>
          </Cluster>
          <Progress value={cleared} max={MAIL.length} aria-label="Messaggi smistati" />
        </Column>
        <Card>{message(mail)}</Card>
        <Cluster gap="sm">
          <Button onClick={() => set({ screen: 'reply' })}><Icon name="reply" />Rispondi</Button>
          <Button variant="outline" onClick={() => next('archived', 'Archiviato')}><Icon name="archive" />Archivia</Button>
          <Button variant="outline" onClick={() => next('later', 'Rimandato a domani')}><Icon name="clock" />Più tardi</Button>
          <Button variant="ghost" onClick={() => next('skipped', 'Saltato')}>Salta</Button>
        </Cluster>
      </Column>
    ),
    reply: (
      <Column gap="lg" pad="lg" width="prose">
        <Card>{message(mail)}</Card>
        <FormField label={`Rispondi a ${mail.from}`} error={error || undefined} required>
          <Textarea value={s.draft} onChange={(event) => { set({ draft: event.target.value }); if (error) setError(''); }} maxRows={10} disabled={sending} />
        </FormField>
        <Cluster gap="sm">
          <Button onClick={send} loading={sending} loadingText="Invio…"><Icon name="send" />Invia</Button>
          <Button variant="ghost" disabled={sending} onClick={() => { setError(''); set({ screen: 'triage' }); }}>Annulla</Button>
          <Text variant="note">La bozza si salva da sola.</Text>
        </Cluster>
      </Column>
    ),
    done: (
      <Column gap="lg" pad="lg" width="prose">
        <Empty
          icon={<Icon name="check" />}
          title="Posta smistata"
          description={[
            count(tally('replied'), 'risposta inviata', 'risposte inviate'),
            count(tally('archived'), 'archiviato', 'archiviati'),
            count(tally('later'), 'rimandato', 'rimandati'),
            count(tally('skipped'), 'saltato', 'saltati'),
          ].join(', ') + '.'}
          action={
            <Cluster gap="sm">
              <Button onClick={() => set({ screen: 'today' })}>Torna a Oggi</Button>
              <Button variant="ghost" onClick={() => set({ ...START, rail: s.rail, screen: 'triage' })}>Ricomincia</Button>
            </Cluster>
          }
        />
      </Column>
    ),
    list: (
      <Column gap="sm" pad="md">
        <Cluster gap="sm" wrap={false}>
          <Heading size="small">Posta in arrivo</Heading>
          <Text variant="note">{waiting} da smistare</Text>
        </Cluster>
        <ItemList aria-label="Messaggi">
          {MAIL.map((m, i) => (
            <ItemRow key={m.from} title={m.from} description={m.subject} meta={m.when} unread={!s.done[i]} current={s.open && s.at === i} onClick={() => set({ at: i, open: true })} />
          ))}
        </ItemList>
      </Column>
    ),
  };

  const inMail = s.place === 'mail';
  const content = inMail ? screens[s.screen] : (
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
              <SidebarGroup>
                <NavItem current={s.screen !== 'list'} icon={<Icon name="now" />} onClick={() => set({ screen: 'today', open: false })}>Oggi</NavItem>
              </SidebarGroup>
              <SidebarGroup label="Cartelle">
                {FOLDERS.map(([icon, label, count], i) => (
                  <NavItem key={label} current={s.screen === 'list' && i === 0} icon={<Icon name={icon} />} end={count ? <Count value={i === 0 ? waiting : count} /> : undefined} onClick={() => set({ screen: 'list' })}>{label}</NavItem>
                ))}
              </SidebarGroup>
            </Sidebar>
          ) : undefined
        }
        inspector={
          inMail && s.screen === 'list' ? (
            <Inspector title="Messaggio" open={s.open} onOpenChange={(open) => set({ open })}>
              <Column gap="lg">{message(mail)}</Column>
            </Inspector>
          ) : undefined
        }
        actions={
          inMail && s.screen === 'list' && s.open ? (
            <>
              <Button variant="outline" onClick={() => { say('Archiviato'); set({ done: { ...s.done, [s.at]: 'archived' }, open: false }); }}><Icon name="archive" />Archivia</Button>
              <Button onClick={() => set({ screen: 'reply' })}><Icon name="reply" />Rispondi</Button>
            </>
          ) : undefined
        }
        footer={
          <>
            <Text>Sincronizzato</Text>
            <Text>{cleared} di {MAIL.length} smistati</Text>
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
