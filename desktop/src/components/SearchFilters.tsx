// The filters of the search, in one form under the search field: who sent it, to whom, when, the attachment, the folder, the
// state, and how the results are ordered; and, behind «Altri filtri», the subject, the text, who is in Cc, the account, the
// label and the category. Every field is there at once; Enter or «Applica» writes them all into the query (the operators
// from:, to:, on:, between:, around:, has:, filename:, type:, in:, is:, subject:, body:, cc:, account:, label:, category:),
// and an emptied field takes its operator out. Several people in «Da» or «A», separated by commas, become one OR group. The
// query stays the one source: this only reads it when it opens and writes what changed when it applies.
import { useEffect, useRef, useState } from 'react';
import { tr } from '../lib/i18n';
import {
  aroundRange,
  calendarLabel,
  canonicalSearchDate,
  filterValue,
  filterValues,
  offsetISO,
  todayISO,
  withPeople,
  withSearchDates,
  withSearchFilter,
} from '../lib/search';
import Button from '../ui/Button';
import DateField, { DateRangeField } from '../ui/DateField';
import { Disclosure, FormField } from '../ui/Field';
import { Input } from '../ui/Input';
import { Cell, Cluster, Column, Grid, Text } from '../ui/Layout';
import Select from '../ui/Select';

export type SearchFiltersProps = {
  query: string;
  locale: string;
  zone: string;
  /** The people the address fields suggest. */
  people: Person[];
  /** The accounts «Account» chooses among, by the address the operator takes. */
  accounts: { value: string; label: string }[];
  /** The labels «Etichetta» suggests. */
  labels: string[];
  sort: string;
  /** Whether the results can be ordered by closeness to a date. */
  closest: boolean;
  onapply: (query: string) => void;
  onsort: (sort: string) => void;
};

export type Person = { name: string; address: string };
const ANY = 'any';

export default function SearchFilters({ query, locale, zone, people, accounts, labels, sort, closest, onapply, onsort }: SearchFiltersProps) {
  const around = aroundRange(query, locale);
  const people0 = (operator: string) => filterValues(query, operator).join(', ');
  const [from, setFrom] = useState(() => people0('from'));
  const [to, setTo] = useState(() => people0('to'));
  const [subject, setSubject] = useState(() => filterValue(query, 'subject'));
  const [body, setBody] = useState(() => filterValue(query, 'body'));
  const [cc, setCc] = useState(() => filterValue(query, 'cc'));
  const [account, setAccount] = useState(() => filterValue(query, 'account') || ANY);
  const [label, setLabel] = useState(() => filterValue(query, 'label'));
  const [category, setCategory] = useState(() => filterValue(query, 'category') || ANY);
  const [more, setMore] = useState(() => ['subject', 'body', 'cc', 'account', 'label', 'category'].some((operator) => filterValue(query, operator)));
  const bounded = filterValues(query, 'after').length > 0 || filterValues(query, 'before').length > 0;
  const [when, setWhen] = useState(() => (bounded ? 'query' : around ? 'around' : filterValue(query, 'between') ? 'between' : filterValue(query, 'on') ? 'on' : ANY));
  const [day, setDay] = useState(
    () =>
      around?.day ||
      canonicalSearchDate(filterValue(query, 'on'), locale) ||
      canonicalSearchDate(filterValue(query, 'between').split('..')[0], locale) ||
      todayISO(zone),
  );
  const [end, setEnd] = useState(() => canonicalSearchDate(filterValue(query, 'between').split('..')[1], locale) || day);
  const [radius, setRadius] = useState(() => String(around?.radius ?? 6));
  const [attachment, setAttachment] = useState(() =>
    filterValue(query, 'type') ? 'type' : filterValue(query, 'filename') ? 'filename' : filterValue(query, 'has') ? 'has' : ANY,
  );
  const [attachmentValue, setAttachmentValue] = useState(() => filterValue(query, 'type') || filterValue(query, 'filename'));
  const [folder, setFolder] = useState(() => filterValue(query, 'in') || ANY);
  const [state, setState] = useState(() => filterValue(query, 'is') || ANY);
  const first = useRef<HTMLInputElement>(null);
  const t = tr;

  useEffect(() => {
    first.current?.focus();
  }, []);

  const radiusOk = Number.isInteger(Number(radius)) && Number(radius) >= 0 && Number(radius) <= 365;
  const valid = (when !== 'between' || (!!day && !!end && day <= end)) && (when !== 'around' || radiusOk) && (attachment !== 'type' || !!attachmentValue);

  // The fields as they were when the form opened: one left alone leaves its filter as it is, also where the form shows only a
  // part of it (an OR, two filters of the same name, «has:document»).
  const fields = { from, to, when, day, end, radius, attachment, attachmentValue, folder, state, subject, body, cc, account, label, category };
  const atOpen = useRef(fields);
  const changed = (...names: (keyof typeof fields)[]) => names.some((name) => fields[name] !== atOpen.current[name]);

  function compose() {
    let result = query;
    const write = (name: keyof typeof fields, operator: string, value: string) => {
      if (changed(name)) result = withSearchFilter(result, operator, value);
    };
    const chosen = (value: string) => (value === ANY ? '' : value);
    if (changed('from')) result = withPeople(result, 'from', from.split(','));
    if (changed('to')) result = withPeople(result, 'to', to.split(','));
    if (changed('when', 'day', 'end', 'radius')) result = withSearchDates(result, { when, day, end, radius }, todayISO(zone));
    if (changed('attachment', 'attachmentValue')) {
      for (const op of ['has', 'filename', 'type']) result = withSearchFilter(result, op, '');
      if (attachment !== ANY) result = withSearchFilter(result, attachment, attachment === 'has' ? 'attachment' : attachmentValue);
    }
    write('folder', 'in', chosen(folder));
    write('state', 'is', chosen(state));
    write('subject', 'subject', subject);
    write('body', 'body', body);
    write('cc', 'cc', cc);
    write('account', 'account', chosen(account));
    write('label', 'label', label);
    write('category', 'category', chosen(category));
    return result;
  }

  function reset() {
    setFrom('');
    setTo('');
    setWhen(ANY);
    setAttachment(ANY);
    setAttachmentValue('');
    setFolder(ANY);
    setState(ANY);
    setSubject('');
    setBody('');
    setCc('');
    setAccount(ANY);
    setLabel('');
    setCategory(ANY);
  }

  const dates = [
    ...(bounded ? [{ value: 'query', label: t('Date della ricerca', 'Dates from the search query') }] : []),
    { value: ANY, label: t('Qualsiasi data', 'Any date') },
    { value: 'today', label: t('Oggi', 'Today') },
    { value: 'yesterday', label: t('Ieri', 'Yesterday') },
    { value: 'week', label: t('Ultimi 7 giorni', 'Last 7 days') },
    { value: 'month', label: t('Mese scorso', 'Last month') },
    { value: 'on', label: t('Giorno preciso', 'Exact day') },
    { value: 'between', label: t('Intervallo', 'Date range') },
    { value: 'around', label: t('Intorno a una data', 'Around a date') },
  ];
  const attachments = [
    { value: ANY, label: t('Indifferente', 'Any') },
    { value: 'has', label: t('Con un allegato', 'Has an attachment') },
    { value: 'filename', label: t('Nome del file', 'File name') },
    { value: 'type', label: t('Tipo di file', 'File type') },
  ];
  const types = ['pdf', 'docx', 'xlsx', 'csv', 'pptx', 'txt', 'jpg', 'png'].map((type) => ({ value: type, label: type.toUpperCase() }));
  const folders = [
    { value: ANY, label: t('Qualsiasi cartella', 'Any folder') },
    { value: 'inbox', label: t('Posta in arrivo', 'Inbox') },
    { value: 'sent', label: t('Inviata', 'Sent') },
    { value: 'archive', label: t('Archivio', 'Archive') },
    { value: 'spam', label: 'Spam' },
    { value: 'trash', label: t('Cestino', 'Trash') },
    { value: 'anywhere', label: t('Tutta la posta, inclusi Spam e Cestino', 'All mail, including Spam and Trash') },
  ];
  const states = [
    { value: ANY, label: t('Qualsiasi', 'Any') },
    { value: 'unread', label: t('Da leggere', 'Unread') },
    { value: 'read', label: t('Letta', 'Read') },
    { value: 'starred', label: t('Speciale', 'Starred') },
    { value: 'pinned', label: t('Fissata', 'Pinned') },
    { value: 'snoozed', label: t('Posticipata', 'Snoozed') },
    { value: 'unreplied', label: t('Senza risposta', 'Unreplied') },
    { value: 'done', label: t('Completata', 'Done') },
    { value: 'task', label: t('Da fare', 'Task') },
  ];
  const categories = [
    { value: ANY, label: t('Qualsiasi', 'Any') },
    { value: 'personal', label: t('Personale', 'Personal') },
    { value: 'priority', label: t('Urgente', 'Urgent') },
    { value: 'notification', label: t('Notifica', 'Notification') },
    { value: 'newsletter', label: 'Newsletter' },
    { value: 'invitation', label: t('Invito', 'Invitation') },
    { value: 'invitation_response', label: t('Risposta a un invito', 'Invitation response') },
  ];
  const sorts = [
    { value: 'default', label: t('Automatico', 'Automatic') },
    { value: 'date', label: t('Più recenti', 'Newest first') },
    { value: 'relevance', label: t('Più pertinenti', 'Most relevant') },
    ...(closest ? [{ value: 'closest', label: t('Più vicine alla data', 'Closest to date') }] : []),
  ];

  const detailed = attachment === 'type' || attachment === 'filename';
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (valid) onapply(compose());
      }}
    >
      <Column gap="lg">
        <Grid min="sm" maxColumns={2}>
          <FormField label={t('Da', 'From')}>
            <Input
              ref={first}
              value={from}
              onChange={(event) => setFrom(event.target.value)}
              list="search-people"
              autoComplete="off"
              placeholder={t('Nome o email, anche più di uno', 'Name or email, several allowed')}
            />
          </FormField>
          <FormField label={t('A', 'To')}>
            <Input
              value={to}
              onChange={(event) => setTo(event.target.value)}
              list="search-people"
              autoComplete="off"
              placeholder={t('Nome o email, anche più di uno', 'Name or email, several allowed')}
            />
          </FormField>
          <Select label={t('Quando', 'When')} value={when} onChange={setWhen} items={dates} />
          <Select
            label={t('Allegato', 'Attachment')}
            value={attachment}
            onChange={(value) => {
              setAttachment(value);
              setAttachmentValue('');
            }}
            items={attachments}
          />
          {/* What a choice above still asks for stands under it. */}
          {when === 'on' || when === 'between' || when === 'around' || detailed ? (
            <Cell span={detailed ? undefined : 2}>
              <Cluster align="end" gap="md">
                {when === 'on' || when === 'around' ? (
                  <FormField label={t('Data', 'Date')}>
                    <DateField value={day} onChange={setDay} locale={locale} />
                  </FormField>
                ) : null}
                {when === 'between' ? (
                  <FormField label={t('Intervallo di date incluso', 'Inclusive date range')}>
                    <DateRangeField value={{ start: day, end }} onChange={(range) => {
                      if (range) {
                        setDay(range.start);
                        setEnd(range.end);
                      }
                    }} locale={locale} />
                  </FormField>
                ) : null}
                {when === 'around' ? (
                  <FormField label={t('± giorni', '± days')}>
                    <Input type="number" short="xs" min={0} max={365} value={radius} onChange={(event) => setRadius(event.target.value)} />
                  </FormField>
                ) : null}
              </Cluster>
            </Cell>
          ) : null}
          {attachment === 'type' ? (
            <Select label={t('Tipo', 'Type')} placeholder={t('Scegli un tipo', 'Choose a type')} value={attachmentValue} onChange={setAttachmentValue} items={types} />
          ) : attachment === 'filename' ? (
            <FormField label={t('Il nome contiene', 'Name contains')}>
              <Input value={attachmentValue} onChange={(event) => setAttachmentValue(event.target.value)} autoComplete="off" />
            </FormField>
          ) : null}
        </Grid>
        <datalist id="search-people">
          {people.map((person, i) => (
            <option key={`${person.address}:${i}`} value={person.address}>
              {person.name} · {person.address}
            </option>
          ))}
        </datalist>
        {when === 'around' && radiusOk && day ? (
          <Text as="p" variant="note" data-testid="search-date-preview">
            {calendarLabel(offsetISO(day, -Number(radius)), locale)} – {calendarLabel(offsetISO(day, Number(radius)), locale)} ·{' '}
            {`${radius} ${Number(radius) === 1 ? t('giorno prima e dopo', 'day before and after') : t('giorni prima e dopo', 'days before and after')} · ${
              Number(radius) * 2 + 1
            } ${Number(radius) === 0 ? t('giorno incluso', 'day included') : t('giorni inclusi', 'days included')}`}
          </Text>
        ) : null}
        <Grid min="xs" maxColumns={3}>
          <Select label={t('Cartella', 'Folder')} value={folder} onChange={setFolder} items={folders} />
          <Select label={t('Stato', 'State')} value={state} onChange={setState} items={states} />
          <Select label={t('Ordina per', 'Order by')} value={sort || 'default'} onChange={(value) => onsort(value === 'default' ? '' : value)} items={sorts} />
        </Grid>
        <Disclosure label={t('Altri filtri', 'More filters')} open={more} onOpenChange={setMore}>
          <Grid min="sm" maxColumns={2}>
            <FormField label={t('Oggetto contiene', 'Subject contains')}>
              <Input value={subject} onChange={(event) => setSubject(event.target.value)} autoComplete="off" />
            </FormField>
            <FormField label={t('Testo contiene', 'Body contains')}>
              <Input value={body} onChange={(event) => setBody(event.target.value)} autoComplete="off" />
            </FormField>
            <FormField label={t('Persona in copia', 'Person in Cc')}>
              <Input value={cc} onChange={(event) => setCc(event.target.value)} list="search-people" autoComplete="off" />
            </FormField>
            <FormField label={t('Etichetta', 'Label')}>
              <Input value={label} onChange={(event) => setLabel(event.target.value)} list="search-labels" autoComplete="off" />
            </FormField>
            <Select label="Account" value={account} onChange={setAccount} items={[{ value: ANY, label: t('Qualsiasi', 'Any') }, ...accounts]} />
            <Select label={t('Categoria', 'Category')} value={category} onChange={setCategory} items={categories} />
          </Grid>
          <datalist id="search-labels">
            {labels.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </Disclosure>
        <Cluster justify="between">
          <Button type="button" variant="text" onClick={reset}>
            {t('Azzera', 'Clear')}
          </Button>
          <Button type="submit" variant="primary" disabled={!valid}>
            {t('Applica', 'Apply')}
          </Button>
        </Cluster>
      </Column>
    </form>
  );
}
