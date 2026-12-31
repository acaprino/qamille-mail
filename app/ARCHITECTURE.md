# Rust architecture

The Windows app lives in `desktop/`. This crate provides the shared `qamille`
library and a standalone MCP server, `qamille-mcp` (`src/bin/qamille-mcp.rs`).

```mermaid
flowchart TD
    UI[React and Sigrid] --> Tauri[Tauri commands]
    Tauri --> Services[Application services]
    MCP[Qamille.exe --mcp or qamille-mcp] --> Adapter[MCP adapter]
    Adapter --> Services
    Services --> Domain[Domain models and rules]
    Services --> Ports[Repository and gateway traits]
    Infra[JSON / SQLite / Mail / Vault / Compute adapters] -. implements .-> Ports
    Runtime[Desktop composition root] --> Services
    Runtime --> Infra
```

## Where changes belong

| Layer | Location | Responsibility |
|---|---|---|
| Domain | `src/domain` | Serializable entities, message rules, signatures and HTML/text transformations. No filesystem, network or UI dependencies. |
| Application | `src/application` | Mail, draft, workspace, account, assistant and scheduler use cases. Coordinates ports and validates state transitions. |
| Infrastructure | `src/infrastructure` | JSON and SQLite repositories, mail protocols, credentials, OAuth, AI providers, attachments and audio. |
| Adapters | `src/adapters/mcp`, `desktop/src-tauri/src/commands` | MCP and Tauri request/response translation. |
| Composition | `src/adapters/mcp/server.rs`, `desktop/src-tauri/src/runtime.rs` | Choose concrete implementations and inject them into services. |

`StoreRepository`, `MailGateway`, `SecretStore`, `AttachmentGateway`, `Clock`,
`SearchGateway`, `AssistantGateway` and `GoogleIdentity` are object-safe ports.
Services accept their dependencies; they do not construct platform implementations.
Traits model replaceable I/O. The services themselves do not need redundant traits
that just duplicate all of their methods.

## Reading mail

`domain/message/` owns MIME parsing. `Message::files` yields each attached file in order,
including inline images. `Part::bytes` is the payload to save or forward. `Part::text_bytes`
is input to preview and search. Only open a nested message when the caller enters that
attachment. The IMAP listing and the complete message both produce `FileInfo`.
Sections belong to the source that numbered them. Only decoded payloads have exact sizes.
`body.rs` selects body alternatives and reading order. `encoding.rs` separates
transport decoding from charset conversion. If the declared transfer encoding
is invalid, the saved file retains its original bytes. `files.rs` resolves
attachment names, while `metadata.rs` calculates section paths and sizes.
`domain/pec.rs` interprets the envelope and receipts, `infrastructure/attach.rs`
writes files, and `infrastructure/mail_cache.rs` owns the shared cache prefix.
`infrastructure/saved_page.rs` keeps the page of a downloaded message (`Email::page`).
The reader takes the HTML and the embedded pictures from it, without the server.
See [ADR-0017](../docs/adr/ADR-0017-formato-dei-messaggi.md) and the
[synthetic mail cases](../docs/formato-email.md).

## IMAP transport

Both adapters use `infrastructure/providers/imap/`. The transport opens TLS and
SMTP connections. The adapter supplies the sign-in strategy. `wire.rs` owns
the session and its read buffer, `folders.rs` opens a mailbox and handles
flags and moves, `fetch.rs` isolates unreadable structures, and `idle.rs` owns
the notification socket. Folder roles and vendor extensions stay in the adapters.

## Background IMAP and sign-in

On the IMAP path, Gmail sync, history and indexing use `mail::connect_background`. Its meter sits
between TLS and the IMAP shared buffer, so interrupted replies, messages and
metadata are charged once. `infrastructure/providers/gmail/gmail_downloads.rs` reserves bytes
before a body request. SQLite serializes reservations across sessions and
processes in `gmail-downloads.sqlite3` under the workspace root. Only a
mailbox digest, five-minute time slots and byte counts are stored. The local
limit is 2,000 MB in a rolling day. Interactive reads and other mail clients
are outside this count. See [the Gmail guide](../docs/provider/gmail.md).

`infrastructure/refused_sign_in.rs` keeps authentication refusals in the
credential vault for one hour. Automatic sign-in checks the same pause for
incoming and outgoing mail. A password change or a successful manual sign-in
allows an immediate retry. A delivery refusal alone never starts a pause.

## Writing mail

`infrastructure/mail_sender.rs` resolves the account's sender and selects the output mode.
`infrastructure/attach.rs` reads each file. Only a basename and its bytes reach
`domain/message/write.rs`, the shared MIME writer. It validates recipients before the first
file is read. `pictures.rs` builds the HTML alternative with embedded or related pictures.
The SMTP transport gets blind recipients in its envelope. Only API draft and submission
bytes contain the Bcc header. The draft key remains private to the editor.

`domain/mail_export.rs` handles names and the mbox container. Its `eml`
entry point uses the shared writer for local and sample mail. Received originals bypass
the writer. See the [writer tests](tests/message_writer.rs).

## Storage and concurrency

SQLite readers request a page of conversation rows, a bounded range of
members or a specific source. Writers update the affected messages, groups,
view counts, jobs and change feed in a short WAL transaction. The common
read and write paths keep only the working set of the current operation.

### Messages on demand

`Store` holds the small tables. Its messages (`domain/emails.rs`) stay in SQLite and
are read when somebody asks for them.

1. **Ask for what you need.** `by_id` gives one message, `pick` some by ID, `visit` and
   `select` the ones that share a link, a folder, a label or a deadline (`Which`).
   `Parts::Heads` leaves out the texts. `glances` gives every message of an account as a
   small row (`domain/glance.rs`), for the counters, the quotas, the deadlines and the
   queue of the search index. A caller that counts them calls `Emails::check` afterwards,
   so that mail that could not be read is an error and not an empty mailbox. `iter` and a
   position still read the whole mailbox. They are for the sample archive and for tests.
2. **Write only what changed.** A list from SQLite keeps the messages that were changed,
   added or removed. The commit writes those and nothing else. An archive that could not
   be read marks the list, and a marked list is never written.
3. **Pages.** `domain/listing.rs` describes a page: its rows in order and what the whole
   list counts. `infrastructure/list_store.rs` finds it in `conversation_rows` or in
   `message_glances`. Sent is a mark of the message and not only its folder
   (`Email::is_sent`): a message to oneself has one row, in the Inbox, and both lists show
   it. `application/mail_rows.rs` reads the heads of the conversations of
   that page and the texts it shows. The cursor names the list, the last row and how many
   rows were given. A cursor of another list answers `list_changed`.
4. **One state for a page.** `StoreRepository::read_pinned` takes a pooled connection and
   opens a read transaction, so the rows, the totals and the messages of a page agree.
   Other reads see the last committed state.
   A read of many messages is shared by up to four threads (`infrastructure/threads.rs`),
   each with its own connection. For a pinned store the other connections must be at the
   same `generation`. If the mail has changed since, the pinned one reads alone.
5. **Until it is ready.** `glance_store.rs` and `conversation_store.rs` fill the tables of
   an existing archive in steps. Meanwhile `listing::scan` finds the same page from the
   messages, a few at a time. The tests compare the two.
6. **Count the exceptions.** `SqliteStoreRepository::whole_reads` counts the times a whole
   mailbox was read. The tests require zero for lists, writes, synchronization, searches,
   the questions to the assistant and the listings of MCP.

### Saved conversations

`domain/conversation.rs` holds the only rules for membership, views, order and
counts. `infrastructure/conversation_store.rs` applies them to the tables of
`sqlite_conversations.sql`. The list reads the saved rows. The actions, the reminders
and the export apply the same rules to the messages linked to the one they start from
(`conversation::members`), so they never depend on rows that are still being built.

1. **With each write.** `follow` runs in the transaction that writes the mail,
   for the desktop and for MCP. It recomputes only the conversations that the old
   and the new keys reach, and writes only the rows that differ. A new account that
   arrives with at most 1,000 messages has its conversations in that same write. A
   failure of the projection never refuses the mail. The account is built again later,
   after a pause that doubles up to one day. A full disk undoes the whole write.
2. **First building.** `MaintenanceService` asks for one step at a time through
   `StoreRepository::maintain_conversations`. A step reads 250 messages by `seq`
   and records where it arrived, so an interrupted building goes on from there.
   Writes made meanwhile are repeated from `change_feed`. If the feed was pruned
   the account starts again.
3. **Check.** An account becomes `ready` only after its groups, keys, parents and
   rows were compared with the rules and no change is left to repeat.
4. **Identity.** A conversation keeps its ID where its reference message is. IDs are
   never reused. `content_revision` changes with what the messages say and
   `view_revision` with what the lists show.
5. **Work.** `index_jobs` keeps attempts and errors across restarts. `profile_id`
   is an opaque name. No table here knows a model, a provider or a vector length.

Building reads no message text and no vector file, and asks no server.

For callers using the aggregate interface, `StoreRepository::transaction`
performs one atomic read-modify-write.
An operation is called once, and only a successful operation commits. The JSON
adapter holds an OS file lock, rereads the latest data, writes a temporary file,
flushes it and atomically replaces the data file. The memory adapter has the same
rollback contract. Invalid JSON is reported without replacing it with sample data.

Account storage rules live in `domain/storage.rs`; `AccountStorageService` previews
policy changes and requests confirmation when a lower limit would clear local
copies. The repository enforces each changed account's quota at commit, including
its measured semantic-index records. The usage is measured when it is a minute old,
after a write of another process, and after a change that does not say its own size,
like a removal or a change of files. The other writes move it by their own bytes,
also when only the text of a draft changes. Drafts, pending actions and explicitly
protected offline content cannot be evicted. Physical disk admission is handled by
the infrastructure adapter, separately from these logical account budgets.

Post-commit index and attachment maintenance runs under a fresh store lock. A
cleanup failure leaves a retry marker instead of reporting a saved transaction
as rolled back. An unreadable optional search index is preserved separately and
marked for rebuilding; an unreadable mail store is never silently reset.
The messages of a lost word index are queued 2,000 for each write, and the writes of
the person go in between. A file `<account>.corrupt-*` stays in `search-lexical/` until
all of them are queued, so a restart goes on from there. `MaintenanceService` runs a
pass every minute. The desktop tells the person when one fails or panics, and the next
one goes on. Saving a draft leaves the files it no longer names to that pass.

`MailIndexService` keeps the archive version (`StoreRepository::version`) at which an
account had nothing to index. Until it moves, or a message that failed is due again, a
step of the index reads no message.

Tauri uses blocking workers for synchronous providers, leaving the UI event loop
available. Keep long-running provider calls outside repository transactions.

Draft saves use an optimistic version (`updated`) and reject stale changes. Draft
sends are serialized per service instance and only remove the version that was
sent. A newer external edit is preserved. Remote mail actions commit locally only
after the provider accepts them. A provider success followed by a disk failure is
reported; there is no false claim of a distributed transaction across IMAP/SMTP
and disk.

Secrets are held behind `SecretStore`, hydrate requests only when needed and are
excluded from serialized account/settings types. Frontend requests never receive
passwords, refresh tokens, AI keys or Google client secrets.

## Workspace files

`Store::data_dir` in `src/infrastructure/workspace_store.rs` resolves the
workspace, normally `data/` beside the executable. Keep the entire folder
when upgrading. Set `QAMILLE_DATA` to the same directory for any standalone
MCP process installed elsewhere that should share the desktop's mail history.

Desktop and MCP use `src/infrastructure/store_migration.rs` to select the
active store. The marker `store-engine.txt` with `sqlite` selects
`store.sqlite`; an invalid or unreadable marker stops startup to avoid
reopening stale mail. Without the marker the first process that starts alone in
the workspace moves `store.json` into the database, checks the copy and writes
the marker; `store.json` stays as it was that day. While another process uses
the workspace, or when the move fails, everything stays on `store.json` and the
next start tries again. The sample workspace (`QAMILLE_DEMO`) always uses JSON.

The changes to schema versions 10, 11 and 14 follow the same lock. An earlier Qamille that
is still running would write mail without its conversations or its rows at a glance.
While any other process holds `workspace-engine.lock`, the database stays at its version
and mail works without them. The next start that finds the workspace free changes
it. An earlier version started afterwards refuses the database and changes nothing.

Each process uses one `SqliteStoreRepository` per workspace. Desktop and MCP
share the durable projections through SQLite. A change of revision invalidates
the affected pages and cached bodies.

### Reader memory and preparation

`application/reader_cache.rs` holds one budget of 16 MiB for the session. It
keeps up to 20 opened texts and, apart, at most two prepared neighbours of
4 MiB each. Bytes are reserved before a local copy is read, so work in progress
counts too. An opened text may take the room of a neighbour. A neighbour never
evicts an opened text, because that one may have cost a download.

1. The page names the rows beside the open message with their account, revision
   and conversation revision (`EmailSummary.revision`, `members_revision`, from
   `domain/mail_identity.rs`). `desktop/src/lib/preload.ts` picks them from the
   order on screen after 120 ms.
2. `MailService::preload` accepts only a newer generation and disowns the work of
   the one before, also when the new list is empty. An explicit opening goes first.
   When it asks for a text that is being prepared, it waits for that one, which is
   kept whatever generation asked for it.
3. The provider port `load_local_body` returns a text only from local files.
   `ProviderRegistry` first reads the saved page of a downloaded message
   (`infrastructure/saved_page.rs`), for every provider. Without one the default is
   «nothing here»: Gmail and plain IMAP never open a connection for a neighbour. The
   certified adapter reads originals. Pages and originals are read up to a quarter of
   the entry limit, since the file, its parts and the text are in memory together.
4. Access, account and revision are checked before reading and again before the
   text is kept. A missing, oversized or changed entry is skipped in silence, and so
   is one that makes its reader panic. Each gives its reserved bytes back.

`pause_preload` frees the neighbours while the window is in the tray or Windows
signals low memory (`desktop/src-tauri/src/memory.rs`). `forget_account` drops
everything of a removed account. `preload_stats` counts prepared, reused, skipped
and discarded entries and the peak of bytes, never addresses or text.

`download_announced` is a separate path: it downloads the texts of the messages a
Windows notification names, for its click, and uses the network. See the
[reader contract](../docs/specs/2026-12-27-posta-uso-quotidiano-design.md#1-precaricamento-intelligente).

Saved searches persist the criteria and scope in the local profile
(`domain/saved_search.rs`, the `saved_searches` row of `meta`). `WorkspaceService`
keeps, orders and deletes them. A stale revision is refused. The workspace snapshot
says for each one why it cannot run now, if it cannot. The interface then opens its
editor and runs nothing. The dates of a period and the accounts become a query when
the search is opened. A folder that a saved search names is valid also when it is empty.
SQLite keeps the original JSON of searches with a newer grammar or an unknown
field type when another search changes. The editor cannot downgrade them.

`MailService::count_unread` counts the unread mail of all of them in one pass, with the
same filters as the list. It uses only what is on this computer and reads no file: what
is missing makes the count partial.

The original of a message has a path of its own (`application/original.rs`).
`OriginalService` holds the bytes of one original while its panel is open and answers
pages of text, places found and the bytes to save. `domain/original.rs` lists the
messages inside it by MIME section. The panel names each opening with a token, so a
late answer cannot reach another one. The last token closed is kept too: the request to
open can arrive after the one to close, and then reads nothing. Closing waits for a
message that is being decoded, so it never runs on the thread of the window. A page can
end inside a line, and words that go on in the next one are found too. The row, its
account and its permission are checked before every answer. `original_missing` is the
only case where the interface offers a rebuilt copy, through the ordinary export.

Message rules use one evaluator for preview and execution (`domain/message_rule.rs`).
The answer is yes, no or unknown, and an unknown one never acts. The rules are the
`rules` row of `meta`, in their order. The first active one that matches decides.

- `RuleService` (`application/message_rules.rs`) keeps the rules and one preview, in
  memory. Applying it to earlier mail compares the whole mailbox with the preview
  before the write, and in the write the rules and the messages to change. It refuses
  with `rule_preview_changed` when anything differs.
- `MailService::sync_selected` calls `message_rule::receive` in the transaction of
  the merge, before the notifications. The first sync of a mailbox calls `imported`
  instead, so that nothing it brought in is new for a rule.
- A rule looks once at each message new to this computer, whoever wrote it. `seen_id`
  is the last number the store had given then. A message moved into the Inbox later is
  not an arrival. Only one noted as `Waiting` is looked at again.
- On a fast PC, a delivery after a sync started with the rule active can qualify
  even outside the 15 minute allowance. IMAP requires both UID and INTERNALDATE
  to advance in the same generation of INBOX during this session. Gmail history
  requires a newly inserted message from `messagesAdded`.
- `missing_file_lists` keeps the IDs of messages listed without their structure.
  Even a known empty list clears the marker. Only manual actions may create labels.
- Messages are read without their texts (`Parts::Heads`), a few at a time. The preview
  and its confirmation look at the messages of one mailbox. Everything else asks for
  the messages it is about. Only a sync with thousands of decisions (`FEW`) looks at
  the whole mailbox at a glance to see which of them are still there.
- A decision is a row of `rule_decisions`, one for each message and occasion. An
  arrival listed twice, or again after a restart, is decided once. An unknown
  condition, action or state pauses the rules and hides their queue rows. A
  new manual action on a message with an unresolved decision requires an upgrade.
  Consider the schema version before introducing new kinds for older clients
  that predate this safeguard.
- Actions run in the confirmation queue (`UndoService`), with no undo window. The
  decision holds the ID of its queue row. Such rows are neither shown nor projected.
  Each mailbox has its own room in the queue (`RUNNING`), so that one that cannot be
  reached does not hold the others. `feed` fills it, arrivals before earlier mail and
  before what is being taken back.
- The queue hands over all that is due. An IMAP mailbox carries it out one message at a
  time, and the action of a rule is looked at again when its turn comes (`plan_actions`):
  one that nobody wants any more is refused with `rule_stopped`. A mailbox read by identity
  takes the rows of a rule in one job and looks before each request (`MailService::ask`).
  One that was never asked is refused in the same way. One that was already tried is
  looked for in the changes, and never asked again.
- The queue carries out the person's rows first, separately from a rule's rows.
  Once the undo windows close, a due action takes its earlier retries on the
  same message along in order, so a connection failure cannot reverse two moves.
- `give_way` ends what a rule had still to do, to decide or to take back about a message
  when the person acts on the same part of it, and the message is not announced any more.
  A rule that was `Waiting` to ask for that very thing stays open: the next look finds it
  done, or asks the rule after it. `drop_moot` removes a row that the message no longer
  needs.
- A message that a rule may archive or mark read leaves the notification until the
  outcome. A failure or a lost answer announces it, together with the others that
  wait in that mailbox. One left alone because its rule was stopped is announced by
  itself. A turn to wait for in the queue announces nothing.
- An answer lost while the provider worked becomes `Uncertain`. The next sync looks
  at the copy of the message, whether the provider listed it or not, and either closes
  the decision or queues it again. One being taken back is undone whatever the copy
  shows: a sync lists only the newest messages, so an older copy may not tell. `stop` ends
  such a decision too. The next sync then only says how it went (`RuleDecision::unseen`)
  and sends `RulesChanged` to the page. In a mailbox read by identity such a decision
  keeps its row (`Outcome::Unconfirmed`): the queue looks before it asks again, and the
  next sync tells only when the rule is stopped meanwhile.
- What the provider has in hand when the person stops the rule ends by itself. Its
  decision keeps `STOPPED` in place of the revision of the rule, and is not asked again
  after an error, a lost answer or a restart (`unwanted`). `take_back` writes
  `TAKEN_BACK` there instead: the change goes back as soon as it turns out done. So
  `settle` records an outcome after the change is on the message, never before.
- A rule that changes gives up its failures (`give_up`), and what it did before can
  still be taken back. `take_back` covers every application to earlier mail, and
  `Tally::former` counts the changes that come from an action the rule had before.
- Only the desktop process calls `UndoService::run_rules`. In another process the
  arrivals are noted as `Waiting` for it.
- Over the Gmail API the headers do not name the files. `MailService::reconsider`
  runs at the end of every look, with or without new mail: it asks the rules again
  about `Waiting` and `Uncertain`, and reads the files of up to ten messages that
  wait for them. `Inventory::since` holds when the look before an expired history
  was, so that `Writing::enter_late` gives the rules what came after it.

See the [rule specification](../docs/specs/2026-12-27-posta-uso-quotidiano-design.md#5-regola-dal-messaggio).

## Conversations and retrieval

1. **Membership.** Within an account, shared non-empty message and thread
   keys connect messages transitively. The reply tree controls presentation.
   The current view determines which members an action may touch. A result
   keeps its original account, message and part IDs through splits and merges.
2. **Retrieval.** `domain/retrieval.rs` holds one search for the list, the
   assistant and MCP. The caller narrows the store to what it may see. The
   search then looks at the headers of those messages, a batch at a time, with
   the filters of `ParsedQuery` and the answers of the word index. It reads the
   text of a message only when neither decides. Words without filters need nearly
   every text, so headers and texts are then read together. FTS5 ranks words with BM25.
   A page of `search_emails` runs one search. Its cursor holds the fingerprint of the
   results (`MailPage::results`) and expires only when they change.
   Semantic ranking keeps the best passage per message among the ones that pass
   the filters. Reciprocal Rank Fusion combines the two lists. `Coverage` counts
   the messages inside the filters, those searched by words and those compared
   by meaning.
3. **Computation.** `ComputeGateway` negotiates the embedding profile with
   the server. Its adapter owns tokenization, query and document preparation,
   and supported modalities. `domain/embedding.rs` holds the profile and
   checks what the server declares. No model name, vector length or prompt
   is known to the app. A job keeps one profile from start to end. A server
   without the contract v2 is reached through the v1 part of `http_compute.rs`.
   Changing a conversation never requires embedding the original passages again.
4. **Context.** The search asks a server, so the mail can change meanwhile.
   `application/answer_mail.rs` reads the found messages again and drops those
   that are gone, say something else or no longer pass the filters. Then it adds
   the useful messages of the same conversations, checked in the same way, within
   the characters that the configured service can read (`AssistantGateway::room`).
   Few messages of one conversation are taken, so that a long one leaves room for
   the others. What does not fit is named in `Answer::left_out`. A passage is
   quoted only after its source hash and offsets match. A message whose text could not
   be downloaded says so. `application/meetings.rs`
   gives the passages of the meetings that are included in the searches, each with
   its version, segment and audio position. When the answer arrives, its messages
   and passages are checked again. If one changed, the question starts over once.
5. **Vectors.** `vector_index.rs` keeps one SQLite database per account,
   `search-vectors/<account>.sqlite`. A row holds all the vectors of one message,
   of one space, and is replaced in one transaction. Two spaces are never
   compared. A question is compared with every vector of the messages that pass the
   filters, by a few threads. There is no approximate index: see the
   [measures](../docs/superpowers/plans/2026-12-27-conversazioni-e-ricerca.md#evidenze-della-fase-6).
   New vectors are written only in the confirmed space, so a server that changes
   its model waits for the person. `legacy_vectors.rs` reads the files of older
   versions, which are moved here without embedding anything.
6. **Summaries.** `application/summaries.rs` writes the summaries of the
   conversations in the background, only for the accounts whose owner agreed to
   the configured service. `infrastructure/summary_store.rs` keeps them with their
   queue and their vectors in `conversation-summaries/<account>.sqlite`. The service
   reads at most the latest 40 messages, within its characters. A summary holds while
   every message that its conversation had then is there and says the same. It suggests
   messages to read, which pass the same checks as the ones found by the search. Its own
   text is shown to the person and never given to the assistant. A mailbox that does not
   answer pauses the account for 15 minutes and the conversation for an hour, without
   using an attempt of it. The conversations that met no error come first.
7. **Recovery.** The vectors of a message are written before its words, and the
   checkpoint last. A pass that finds the vectors already there asks for nothing.
   Missing, damaged or incompatible vectors reduce semantic coverage. Keyword
   search and the mail store remain accessible.

See the [conversation specification](../docs/specs/2026-12-27-conversazioni-e-ricerca-design.md),
[embedding contract](../docs/specs/2026-12-27-embedding-design.md) and
[rollout and test plan](../docs/superpowers/plans/2026-12-27-conversazioni-e-ricerca.md).

## Test surface

`tests/services.rs` uses the same service interfaces as the Tauri adapter with a
memory repository and fake providers. It covers failed actions, stale drafts,
failed/successful sends, deduplication, scheduler retries, secret exclusion,
pagination, rollback, corrupted data and concurrent commits.

`tests/gmail_api.rs`, `tests/gmail_mailbox/` and `tests/gmail_shared.rs` start the
Google of the tests (`desktop/tests/support/fake-google/serve.mjs`) as a separate
program and give it orders on a local port. The same mailbox answers over the Gmail
API, IMAP and SMTP. The first covers the client. The second runs the services on a
real archive. Both move the clocks of the two sides instead of waiting. The third,
and the tests of the second that need IMAP or SMTP, run on Linux in a process of
their own (`tests/support/alone.rs`), which can trust a certificate made for it.

`tests/mail_pages.rs` compares the pages read from SQLite with the ones computed from
the messages, for every view and after random writes. It also checks the query plans
and that no page reads the whole mailbox. `tests/message_archive.rs` does the same for
the rows at a glance, the quotas, the known people and the merge of a synchronization.

`tests/conversations.rs` compares lists, filters, quotes and saved conversations with
`tests/support/conversation_reference.txt`, written before the conversations moved to
SQLite. `tests/conversation_migration.rs` interrupts the first building of an existing
archive with a killed process, a full disk, a second builder and writes from another
process. Both use the synthetic mailbox of `tests/support/conversation_sample.rs`.

### Google mail

`infrastructure/providers/gmail/` owns Google API and IMAP access,
labels, history, remote drafts, message reads, quota and index sessions.
`ProviderRegistry` routes both `MailGateway` and `IndexSource` by account.
The example account shares the gateway but has no remote index. Account
credentials keep the original lookup keys. Polling history and locating a
recently sent message are independent capabilities.

The [Gmail API design](../docs/specs/2026-12-27-gmail-api-design.md) separates
the initial inventory from incremental changes. An OAuth account that moved uses
the Gmail API for reads, label changes and delivery. A previously authorized
IMAP IDLE connection may trigger a history check. App passwords keep the
IMAP and SMTP path. API bandwidth, API rate limits and background IMAP bytes
are tracked separately from local disk usage. The first sync
after a start or a sign-in moves an OAuth mailbox to the API by itself, once Google
confirms its address and permissions (`MailService::sync_connected`). A mailbox that
was suspended, or returned to IMAP by hand, stays as it is.

`infrastructure/providers/gmail/api/` is the only client of the Gmail API. Drafts,
aliases and labels of every OAuth account already use it, and so does everything a
mailbox that moved asks for. `GmailApi` checks the
permissions that Google returned with the token, waits for its turn, sends one
request and decides what follows a refusal. A read is repeated within limits. A
write is asked once.

| Module | Responsibility |
| --- | --- |
| `method.rs` | Units and accepted permissions of each method. |
| `ledger.rs` | Units and pauses for each mailbox and Google project, in `gmail-api.sqlite3` under the workspace root. All processes share it. |
| `refusal.rs` | Meaning of an error answer, with its code and text for the person. |
| `batch.rs` | `multipart/mixed` requests and their answers, matched by `Content-ID`. |
| `mailbox.rs` | `MailboxSource` for Gmail: lists, headers, changes, search and labels, by message ID. |
| `content.rs` | What a message holds. One reading serves the text, the files, the index and the export. |
| `sending.rs` | A new message or a cloud draft, uploaded once as MIME. |
| `gateway.rs` | `ApiGateway`, a mailbox that lives on the API alone. |

The bytes of background API answers go through the same `Budget` and `Meter` as
IMAP, in the file of the API: each path has its own allowance. On the API path the
index of mail older than a day stops 200 MB before the limit. That part stays for
the mail that arrives later. The offline copy of an account that keeps all its mail
can use the whole allowance. When the count is unavailable, background work stops and interactive requests go on.

The Gmail adapter chooses the way for each account. `MailGateway::transport`
returns another adapter for that mailbox, or none for the registered one, and
`ProviderRegistry` follows it for `MailGateway` and `IndexSource` alike. Services,
provider IDs and vault keys stay the same. `Account::transport` says the way: folders,
identities or suspended. A suspended mailbox has an adapter that asks nothing of
the provider and says so.

A mailbox read by identity goes through one port, `application/mailbox_ports.rs`,
that knows no Gmail name. The services behind it are under `application/mail/`:

| Module | Responsibility |
| --- | --- |
| `by_identity.rs` | A look brings what changed since the cursor. The inventory goes through the older mail behind it. Each answer is saved with the place it leaves the reading at. |
| `changes.rs` | An action is a set of labels a message has to have or not. Many messages go together, and each one ends by itself. |
| `sent_proof.rs` | Closes a send that nobody confirmed when its message is certainly among the sent. It never sends. |
| `transfer.rs` | Moves one mailbox to the API, back to its folders, or suspends it, in one transaction. |

`domain/remote_sync.rs` holds the rules without the network: the state of the reading,
where the labels place a message, and what an action still needs. A row belongs to a
generation, and an answer asked for in another one is not written.
`application/mailbox_compare.rs` counts the differences between the archive and the
lists of the provider and writes nothing.

`infrastructure/oauth.rs` keeps one access token for each address with its
permissions. Callers refused together share one renewal. Each authorization has
an identity, so an answer that arrives after a revocation, a removal or a new
sign-in is thrown away.

An account-scoped Gmail ID maps to one local email across labels and transports.
The history cursor advances after all pages and durable follow-up work are
committed. A label change preserves valid content indexes. One transport owns
each outgoing attempt through reconciliation, including during rollback:
`outbox.attempt` (schema 13) records when and by which way it was handed over.
See the [migration plan](../docs/superpowers/plans/2026-12-27-gmail-api.md)
for the baseline, staging and recovery checks.

### Certified mail

The generic adapter in `infrastructure/providers/pec/mod.rs` keeps originals
and sent copies. Its `catalog.rs` selects a `PecProvider` by IMAP host,
including two distinct Poste services. A private host uses the generic rules.
The desktop reads the list from `pec_catalog`. Its offline preview fixture is
checked against the serialized catalog. Every operator keeps the same PEC
account ID and credential scheme. Retry policy applies only to a delivery
known to have failed before acceptance.

### IMAP responses

`infrastructure/providers/imap/protocol/` owns the commands, tagged replies
and literal boundaries. `reader.rs` bounds time and response size.
`types.rs` exposes the parsed values consumed by mail adapters. Only a
completed reply may trigger a fallback for malformed message structure.
A framing error invalidates both standard commands and extensions.

### Delivery advice

`providers/pec/aruba.rs` defines Aruba's documented limits and alternate IMAP
host. `DraftService::send_warnings` answers for one saved revision: first the
validation, which is an error and not a question, then the advice.

- `domain/send_review.rs` is a pure function of the draft, for every mailbox. It
  looks for a promised file among the author's own words and for a missing
  subject. Its list of expressions has a version. A denial just before an expression
  silences it, and for some so do the words about a file of somebody else.
  Quotations, signatures, addresses and markup do not count.
- `send_warnings` itself names every attached file of 0 bytes, for every mailbox
  too. Gmail leaves it out when it delivers, while the copy in Sent keeps it.
- The PEC adapter measures the encoded message with the same writer as delivery.

The composer's Send calls `UndoService::queue_send` with the revision and the
warnings the person accepted. Any other set is refused with
`send_confirmation_required` and nothing is queued. The composer then asks for
the warnings and shows them in one dialog
(`desktop/src/components/SendReviewDialog.tsx`). A stale revision is refused with
`revision_conflict`. The undo window starts when the message is queued.

Scheduled messages, retries, discards and assistants go through
`queue_draft_revision` or the MCP outbox. They keep the mandatory validation and
are never asked.

### Scheduled certified mail

The Legalmail adapter recognizes temporary frequency refusals only for
definite non-deliveries. The scheduler uses the failed local operation's
future send time as the retry deadline. The source draft retains its original
date. Resuming atomically checks the revision, takes the date and reuses the
same snapshot. An edited, cancelled, uncertain or already retried delivery
cannot take that path.

Namirial waits for an explicit sign-in after the server refuses an expiring
application password. Poste keeps two separate presets. Register.it keeps its
two-host preset while its documented single host can be entered manually.
An operator changes only rules supported by its provider guide.

### Local provider report

The installed desktop command `--provider-report <account-id>` dispatches
through the registry to `providers/imap/report.rs`. Only the local
`data/provider-reports` directory receives the JSON file. It contains the
folder names, capabilities, quota, append limit and the SMTP SIZE advertised
on implicit TLS port 465. It contains no message data or authentication
secrets. See [the common test cases](../docs/provider/imap.md).
