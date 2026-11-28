// Layout trials for Qamille on Sigrid's AppShell (not part of the app: a throwaway page, /prove/index.html?v=a|b|c|d).
// Every part is Sigrid's; the content is the sample mail of the preview.
import { useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { MotionProvider, WordsProvider } from '@acaprino/sigrid';
import { Avatar, Badge, Button, Cluster, Column, Count, Heading, Icon, Kbd, Text } from '@acaprino/sigrid/primitives';
import { ItemList, ItemRow, SearchField } from '@acaprino/sigrid/components';
import { AppShell, ContentSplit, NavItem, Sidebar, SidebarGroup, SidebarRow, TitleBar, Toolbar, ToolbarBrand, ToolbarButton, ToolbarSearch, ToolbarSpacer, ToolbarTab, ToolbarTabs } from '@acaprino/sigrid/layout';
import { KeyHints } from '@acaprino/sigrid/assemblies';
import { applyLook, savedLook } from '../src/theme/apply-look';
import { qamilleWords } from '../src/ui/words';

const variant = new URLSearchParams(location.search).get('v') ?? 'a';
const scheme = document.documentElement.dataset.scheme === 'dark' ? 'dark' : 'light';
applyLook(document.documentElement, savedLook(), scheme);

const MAIL = [
  ['Maria Rossi', 'Q4 proposal: can you review by Thursday?', '2 nov', true],
  ['Luca Bianchi', 'Design review moved to 3 pm', '2 nov', true],
  ['Sofia', 'Dinner on Saturday?', '2 nov', true],
  ['Paolo Verdi', 'Invitation: Partnership kickoff @ Tue 10:00', '2 nov', false],
  ['Contabilità', 'Fattura 2291 di ottobre', '31 ott', false],
  ['Newsletter', 'Le novità della settimana', '30 ott', false],
] as const;
const FOLDERS = [['inbox', 'Posta in arrivo', 4], ['tasks', 'Da fare', 2], ['clock', 'Posticipati', 0], ['rename', 'Bozze', 1], ['send', 'Inviati', 0], ['archive', 'Archivio', 0], ['delete', 'Cestino', 0]] as const;
const PLACES = [['mail', 'Posta'], ['date', 'Calendario'], ['contacts', 'Rubrica'], ['mic', 'Meeting'], ['ai', 'Assistente']] as const;

function Trial() {
  const [row, setRow] = useState(0);
  const [place, setPlace] = useState('mail');
  const [tab, setTab] = useState('smart');
  const [search, setSearch] = useState('');
  const sheet = variant !== 'a';
  const placesOnTop = variant === 'c' || variant === 'd' || variant === 'e';
  // e: C with the search as a real field at the far end of the bar, after the other tools.
  const searchLast = variant === 'e';
  const unified = variant === 'd';

  const list = (
    <Column gap="sm" pad="sm">
      <Cluster gap="sm" wrap={false}>
        <Heading size="small">Posta in arrivo</Heading>
        <Text variant="note">4 da leggere</Text>
      </Cluster>
      <ItemList aria-label="Messaggi">
        {MAIL.map(([from, subject, when, unread], i) => (
          <ItemRow key={from} title={from} description={subject} meta={when} unread={unread} current={row === i} onClick={() => setRow(i)} />
        ))}
      </ItemList>
    </Column>
  );
  const reader = (
    <Column gap="lg" pad="lg">
      <Cluster gap="sm">
        <Button onClick={() => {}}><Icon name="reply" />Rispondi</Button>
        <Button variant="outline"><Icon name="replyAll" />Rispondi a tutti</Button>
        <Button variant="ghost" size="icon" aria-label="Archivia"><Icon name="archive" /></Button>
        <Button variant="ghost" size="icon" aria-label="Elimina"><Icon name="delete" /></Button>
        <Button variant="ghost" size="icon" aria-label="Posticipa"><Icon name="clock" /></Button>
      </Cluster>
      <Column gap="sm">
        <Cluster gap="sm"><Badge tone="warning">Priorità</Badge><Text variant="note">Work · Posta in arrivo</Text></Cluster>
        <Heading>{MAIL[row]![1]}</Heading>
        <Cluster gap="md" wrap={false}>
          <Avatar name={MAIL[row]![0]} size="sm" decorative />
          <Column gap="xs">
            <Text variant="strong">{MAIL[row]![0]}</Text>
            <Text variant="note">a te · lun 2 nov 2026, 13:10</Text>
          </Column>
        </Cluster>
      </Column>
      <Text as="p">Hi Alex,</Text>
      <Text as="p">I attached the Q4 proposal draft. Could you review the budget section and send me your comments by Thursday? We also need to decide the launch date before the board meeting.</Text>
      <Text as="p">Thanks! Maria</Text>
    </Column>
  );
  const tabs = (
    <ToolbarTabs aria-label="Viste della posta" value={tab} onValueChange={setTab} size="sm">
      <ToolbarTab value="smart">Intelligente</ToolbarTab>
      <ToolbarTab value="all">Tutti</ToolbarTab>
      <ToolbarTab value="unread">Non letti</ToolbarTab>
    </ToolbarTabs>
  );
  const places = (
    <ToolbarTabs aria-label="Luoghi" value={place} onValueChange={setPlace}>
      {PLACES.map(([icon, label]) => (
        <ToolbarTab key={icon} value={icon} icon={<Icon name={icon} />}>{label}</ToolbarTab>
      ))}
    </ToolbarTabs>
  );
  const tools: ReactNode = searchLast ? (
    <>
      <ToolbarButton label="Nuovo messaggio" icon={<Icon name="plus" />} shortcut="N" variant="outline">Nuovo messaggio</ToolbarButton>
      <ToolbarButton label="Impostazioni" icon={<Icon name="settings" />} />
      <div className="w-80">
        <SearchField aria-label="Cerca nella posta" value={search} onValueChange={setSearch} placeholder="Cerca una persona, una parola o una data" variant="outline" />
      </div>
    </>
  ) : (
    <>
      <ToolbarSearch label="Cerca nella posta" value={search} onValueChange={setSearch} closed="field" shortcut="Ctrl K" placeholder="Cerca una persona, una parola o una data" />
      <ToolbarButton label="Nuovo messaggio" icon={<Icon name="plus" />} shortcut="N" variant="outline">Nuovo messaggio</ToolbarButton>
      {placesOnTop ? <ToolbarButton label="Impostazioni" icon={<Icon name="settings" />} /> : null}
    </>
  );
  const sidebar = (
    <Sidebar aria-label="Barra laterale" footer={<SidebarRow leading={<Avatar name="Alex" size="xs" decorative />}>Alex</SidebarRow>}>
      <SidebarGroup label="Cartelle">
        {FOLDERS.map(([icon, label, count], i) => (
          <NavItem key={label} current={i === 0} icon={<Icon name={icon} />} end={count ? <Count value={count} /> : undefined}>{label}</NavItem>
        ))}
      </SidebarGroup>
      {placesOnTop ? (
        <SidebarGroup label="Etichette">
          {['Dev', 'Finance', 'Projects'].map((label) => <NavItem key={label} icon={<Icon name="tag" />}>{label}</NavItem>)}
        </SidebarGroup>
      ) : (
        <>
          <SidebarGroup label="Spazio di lavoro">
            {PLACES.slice(1).map(([icon, label]) => <NavItem key={label} icon={<Icon name={icon} />}>{label}</NavItem>)}
          </SidebarGroup>
          <SidebarGroup>
            <NavItem icon={<Icon name="history" />}>Cronologia delle attività</NavItem>
            <NavItem icon={<Icon name="settings" />}>Impostazioni</NavItem>
          </SidebarGroup>
        </>
      )}
    </Sidebar>
  );
  return (
    <AppShell
      frame={sheet ? 'sheet' : 'line'}
      top={unified ? 'unified' : 'bar'}
      contentLabel="Posta"
      sidebarHead={unified ? <ToolbarBrand name="Qamille" /> : undefined}
      topActions={unified ? tools : undefined}
      titleBar={
        unified ? undefined : (
          <TitleBar>
            <Toolbar aria-label="Qamille">
              <ToolbarBrand name="Qamille" />
              {placesOnTop ? places : null}
              <ToolbarSpacer />
              {tools}
            </Toolbar>
          </TitleBar>
        )
      }
      tabs={unified ? <Toolbar aria-label="Luoghi">{places}</Toolbar> : <Toolbar aria-label="Viste">{tabs}</Toolbar>}
      sidebar={sidebar}
      footer={
        <>
          <Text>Sincronizzato</Text>
          <ToolbarSpacer />
          <KeyHints ids={[{ keys: 'R', label: 'rispondi' }]} />
          <KeyHints ids={[{ keys: 'E', label: 'archivia' }]} />
        </>
      }
    >
      <ContentSplit aside={list} asideLabel="Messaggi" width="lg">
        {reader}
      </ContentSplit>
    </AppShell>
  );
}

createRoot(document.getElementById('app')!).render(
  <WordsProvider words={qamilleWords(true)}>
    <MotionProvider animated>
      <Trial />
    </MotionProvider>
  </WordsProvider>,
);
