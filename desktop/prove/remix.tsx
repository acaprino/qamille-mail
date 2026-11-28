// Layout remixes for Qamille on Sigrid's AppShell (a throwaway page: /prove/remix.html?v=1…5). Every part is Sigrid's.
import { useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { MotionProvider, WordsProvider } from '@acaprino/sigrid';
import { Avatar, Badge, Button, Card, Cluster, Column, Count, Heading, Icon, Progress, Text } from '@acaprino/sigrid/primitives';
import { ItemList, ItemRow, SearchField } from '@acaprino/sigrid/components';
import { AppShell, ContentSplit, Inspector, NavItem, Sidebar, SidebarGroup, SidebarRow, TitleBar, Toolbar, ToolbarBrand, ToolbarButton, ToolbarSpacer, ToolbarTab, ToolbarTabs } from '@acaprino/sigrid/layout';
import { KeyHints } from '@acaprino/sigrid/assemblies';
import { applyLook, savedLook } from '../src/theme/apply-look';
import { qamilleWords } from '../src/ui/words';

const v = new URLSearchParams(location.search).get('v') ?? '1';
applyLook(document.documentElement, savedLook(), document.documentElement.dataset.scheme === 'dark' ? 'dark' : 'light');

const MAIL = [
  ['Maria Rossi', 'Q4 proposal: can you review by Thursday?', '13:10', true],
  ['Luca Bianchi', 'Design review moved to 3 pm', '11:42', true],
  ['Sofia', 'Dinner on Saturday?', '09:05', true],
  ['Paolo Verdi', 'Invitation: Partnership kickoff @ Tue 10:00', 'ieri', false],
  ['Contabilità', 'Fattura 2291 di ottobre', '31 ott', false],
  ['Newsletter', 'Le novità della settimana', '30 ott', false],
] as const;
const FOLDERS = [['inbox', 'Posta in arrivo', 4], ['tasks', 'Da fare', 2], ['clock', 'Posticipati', 0], ['rename', 'Bozze', 1], ['send', 'Inviati', 0], ['archive', 'Archivio', 0], ['delete', 'Cestino', 0]] as const;
const PLACES = [['mail', 'Posta'], ['date', 'Calendario'], ['contacts', 'Rubrica'], ['mic', 'Meeting'], ['ai', 'Assistente']] as const;

function Remix() {
  const [row, setRow] = useState(0);
  const [place, setPlace] = useState('mail');
  const [folder, setFolder] = useState('Posta in arrivo');
  const [tab, setTab] = useState('smart');
  const [search, setSearch] = useState('');
  const [rail, setRail] = useState(v === '2' || v === '5');
  const [open, setOpen] = useState(true);
  const mail = MAIL[row]!;

  const rows = (
    <ItemList aria-label="Messaggi">
      {MAIL.map(([from, subject, when, unread], i) => (
        <ItemRow key={from} title={from} description={subject} meta={when} unread={unread} current={row === i} onClick={() => { setRow(i); setOpen(true); }} />
      ))}
    </ItemList>
  );
  const list = (
    <Column gap="sm" pad="sm">
      <Cluster gap="sm" wrap={false}>
        <Heading size="small">{folder}</Heading>
        <Text variant="note">4 da leggere</Text>
      </Cluster>
      {rows}
    </Column>
  );
  const replyTools = (
    <Cluster gap="sm">
      <Button><Icon name="reply" />Rispondi</Button>
      <Button variant="outline"><Icon name="replyAll" />Rispondi a tutti</Button>
      <Button variant="ghost" size="icon" aria-label="Archivia"><Icon name="archive" /></Button>
      <Button variant="ghost" size="icon" aria-label="Elimina"><Icon name="delete" /></Button>
      <Button variant="ghost" size="icon" aria-label="Posticipa"><Icon name="clock" /></Button>
    </Cluster>
  );
  const message = (
    <>
      <Column gap="sm">
        <Cluster gap="sm"><Badge tone="warning">Priorità</Badge><Text variant="note">Work · Posta in arrivo</Text></Cluster>
        <Heading>{mail[1]}</Heading>
        <Cluster gap="md" wrap={false}>
          <Avatar name={mail[0]} size="sm" decorative />
          <Column gap="xs">
            <Text variant="strong">{mail[0]}</Text>
            <Text variant="note">a te · lun 2 nov 2026, {mail[2]}</Text>
          </Column>
        </Cluster>
      </Column>
      <Text as="p">Hi Alex,</Text>
      <Text as="p">I attached the Q4 proposal draft. Could you review the budget section and send me your comments by Thursday? We also need to decide the launch date before the board meeting.</Text>
      <Text as="p">Thanks! Maria</Text>
    </>
  );
  const reader = <Column gap="lg" pad="lg">{replyTools}{message}</Column>;

  const places = (
    <ToolbarTabs aria-label="Luoghi" value={place} onValueChange={setPlace}>
      {PLACES.map(([icon, label]) => <ToolbarTab key={icon} value={icon} icon={<Icon name={icon} />}>{label}</ToolbarTab>)}
    </ToolbarTabs>
  );
  const titleBar = (
    <TitleBar>
      <Toolbar aria-label="Qamille">
        <ToolbarBrand name="Qamille" />
        {places}
        <ToolbarSpacer />
        <ToolbarButton label="Nuovo messaggio" icon={<Icon name="plus" />} shortcut="N" variant="outline">Nuovo messaggio</ToolbarButton>
        <ToolbarButton label="Impostazioni" icon={<Icon name="settings" />} />
        <div className="w-64"><SearchField aria-label="Cerca nella posta" value={search} onValueChange={setSearch} placeholder="Cerca nella posta" variant="outline" /></div>
      </Toolbar>
    </TitleBar>
  );
  const views = (
    <Toolbar aria-label="Viste">
      <ToolbarTabs aria-label="Viste della posta" value={tab} onValueChange={setTab} size="sm">
        <ToolbarTab value="smart">Intelligente</ToolbarTab>
        <ToolbarTab value="all">Tutti</ToolbarTab>
        <ToolbarTab value="unread">Non letti</ToolbarTab>
      </ToolbarTabs>
    </Toolbar>
  );
  const folderTabs = (
    <Toolbar aria-label="Cartelle">
      <ToolbarTabs aria-label="Cartelle" value={folder} onValueChange={setFolder} size="sm">
        {FOLDERS.map(([icon, label]) => <ToolbarTab key={label} value={label} icon={<Icon name={icon} />}>{label}</ToolbarTab>)}
      </ToolbarTabs>
      <ToolbarSpacer />
      <ToolbarTabs aria-label="Viste della posta" value={tab} onValueChange={setTab} size="sm">
        <ToolbarTab value="smart">Intelligente</ToolbarTab>
        <ToolbarTab value="all">Tutti</ToolbarTab>
        <ToolbarTab value="unread">Non letti</ToolbarTab>
      </ToolbarTabs>
    </Toolbar>
  );
  const sidebar = (
    <Sidebar aria-label="Barra laterale" collapsed={rail} onCollapsedChange={setRail} footer={<SidebarRow leading={<Avatar name="Alex" size="xs" decorative />}>Alex</SidebarRow>}>
      <SidebarGroup label="Cartelle">
        {FOLDERS.map(([icon, label, count]) => (
          <NavItem key={label} current={folder === label} onClick={() => setFolder(label)} icon={<Icon name={icon} />} end={count ? <Count value={count} /> : undefined}>{label}</NavItem>
        ))}
      </SidebarGroup>
      <SidebarGroup label="Etichette">
        {['Dev', 'Finance', 'Projects'].map((label) => <NavItem key={label} icon={<Icon name="tag" />}>{label}</NavItem>)}
      </SidebarGroup>
    </Sidebar>
  );
  const footer = (
    <>
      <Text>Sincronizzato</Text>
      <ToolbarSpacer />
      <KeyHints ids={[{ keys: 'R', label: 'rispondi' }]} />
      <KeyHints ids={[{ keys: 'E', label: 'archivia' }]} />
    </>
  );

  let content: ReactNode = <ContentSplit aside={list} asideLabel="Messaggi" width="lg">{reader}</ContentSplit>;
  let inspector: ReactNode;
  let actions: ReactNode;
  let tabs: ReactNode = views;
  let side: ReactNode = sidebar;
  if (v === '3') {
    // The list has the whole sheet; the message opens beside it as the frame's inspector, its actions at the foot.
    content = <Column gap="sm" pad="md">{list}</Column>;
    inspector = <Inspector title="Messaggio" open={open} onOpenChange={setOpen}><Column gap="lg">{message}</Column></Inspector>;
    actions = <><Button variant="outline"><Icon name="archive" />Archivia</Button><Button><Icon name="reply" />Rispondi</Button></>;
  }
  if (v === '4') {
    // No sidebar: the folders are the second row of the bar, the whole width is for the list and the message.
    side = undefined;
    tabs = folderTabs;
  }
  if (v === '5') {
    // One message at a time: a queue to clear, the message as a card, three answers.
    content = (
      <Column gap="lg" pad="lg" width="prose">
        <Column gap="sm">
          <Cluster gap="sm">
            <Heading size="small">Da smistare</Heading>
            <Text variant="note">{row + 1} di {MAIL.length}</Text>
          </Cluster>
          <Progress value={row + 1} max={MAIL.length} aria-label="Messaggi smistati" />
        </Column>
        <Card>{message}</Card>
        <Cluster gap="sm">
          <Button onClick={() => setRow((row + 1) % MAIL.length)}><Icon name="reply" />Rispondi</Button>
          <Button variant="outline" onClick={() => setRow((row + 1) % MAIL.length)}><Icon name="archive" />Archivia</Button>
          <Button variant="outline" onClick={() => setRow((row + 1) % MAIL.length)}><Icon name="clock" />Più tardi</Button>
          <Button variant="ghost" onClick={() => setRow((row + 1) % MAIL.length)}>Salta</Button>
        </Cluster>
      </Column>
    );
    tabs = undefined;
  }
  return (
    <AppShell frame="sheet" contentLabel="Posta" titleBar={titleBar} tabs={tabs} sidebar={side} inspector={inspector} actions={actions} footer={footer}>
      {content}
    </AppShell>
  );
}

createRoot(document.getElementById('app')!).render(
  <WordsProvider words={qamilleWords(true)}>
    <MotionProvider animated>
      <Remix />
    </MotionProvider>
  </WordsProvider>,
);
