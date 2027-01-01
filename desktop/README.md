# Qamille desktop

Qamille's Windows desktop uses Tauri 2, React 19 and Sigrid. Its Rust commands and the standalone `qamille-mcp` server use the [shared Rust library](../app/ARCHITECTURE.md) in `../app`.

Meeting recorder and transcription work uses [Meetily as an upstream reference](../reference/README.md). The reference register tracks the last reviewed revision, relevant modules and the update review procedure.

The meeting workflow is documented in the [functional and technical specification](../docs/meetings-specifica.md) and [implementation report](../docs/meetings-implementazione.md). The recorder, deferred local/remote transcription, versioned notes and summaries, export, search and MCP adapters are implemented. Real-device capture, Italian accuracy and two-hour acceptance tests remain open.

Recording uses independently verified WAV chunks of at most one second. Damaged
indexes and partial recordings can be recovered without discarding healthy audio;
the UI keeps incomplete-audio warnings visible. See the [crash recovery report](../docs/meetings-recupero-crash.md) for process-kill tests and the limits of this protection.

Finished AI results have separate recovery checkpoints: reopening a meeting or
restarting the app can confirm a previously finished result without calling the
provider again. Run `cargo test --manifest-path app/Cargo.toml --lib meeting_ -- --test-threads=1`
from the project root. The synthetic two-hour audio test, which writes about 350 MB,
runs only on request: `cargo test --manifest-path app/Cargo.toml --lib two_hour -- --ignored`.

The [online mail and local index specification](../docs/posta-online-specifica.md) describes the storage roadmap. Per-account limits, explicit offline downloads and a text-free semantic index are implemented.

## Language

**Settings → General → Language** chooses Italian, English or Automatic. Automatic
follows the regional format. The choice applies immediately, is stored on this device
and is independent from date and number formats. Text written by the backend is
translated for display by `src/lib/backend-text.ts`; add new backend messages there.

## Google sign-in

**Settings → Accounts → Sign in with Google** opens Google's official sign-in page
in the system browser, with a progress dialog in Qamille. Account passwords are
entered only on Google. **How to set up Google sign-in** opens a five-step guide
inside the app with direct links to project creation, Google APIs, consent setup
and desktop OAuth clients. **Enter credentials** reveals the developer settings.
The same guide is available when sign-in fails.

The app distributor configures a Google Desktop OAuth client once; regular users
then only sign in and approve access. Builds without an app client can use the
personal developer configuration. See the [Google setup guide](../docs/oauth-google.md)
for build configuration, test users and public distribution requirements.
Run `node tests/google-sign-in.mjs` against a local Vite server to verify this flow
with synthetic sign-in responses.

## Meeting reminders

Shortly before an online meeting, a chip appears at the top centre of the screen,
above other windows, with the meeting title, its time and **Join**, **Join and
record** and **×**. **Join and record** opens the link and starts a recording with
the default microphone and system audio. Turn reminders off or choose 1, 2, 5 or
10 minutes ahead in **Settings → Meetings**. Qamille must be running, even
minimized.

Local events and the primary Google calendar of each account with calendar access
are checked every 15 seconds; Google is read at most once a minute, read-only.
The chip window (`reminder.html`) only names a chip; the engine opens the link.

Each window can call only the commands its capability grants
(`src-tauri/capabilities/`). The chip gets its three `reminder_*` commands; the
main window gets every other command through the `main-window-commands` set,
which `src-tauri/build.rs` regenerates in `src-tauri/permissions/main-window.toml`
from `generate_handler!` in `src-tauri/src/main.rs`. A new command therefore
needs no permission edit, unless only the chip should call it.

Behaviour and limits: [ADR-0004, version 2](../docs/adr/ADR-0004-v2-promemoria-riunioni.md).

## Storage for each account

Open **Settings → Local storage**, select an account and choose **Limited** with a
decimal GB value or **Unlimited**. New accounts start at 2 GB. Existing data files
without a per-account policy keep Unlimited until the user chooses a limit, so
installing the update does not silently remove their local mail.

The quota counts serialized mail/account data, drafts, referenced attachments and
semantic index records. Ten percent of a limited account's budget is reserved for
pending commits. Actual disk use also includes shared storage overhead and temporary
files. Windows disk-space checks protect writes, including Unlimited accounts.

When space is required, the oldest replaceable mail in that account is removed
locally. Other accounts and Gmail originals stay unchanged. Task references, local
messages without a verified remote locator, drafts and pending actions are protected.
Reducing a limit previews cleanup and requires an explicit **Apply limit and clear
local copies** action.

The [Gmail API migration](../docs/superpowers/plans/2026-12-27-gmail-api.md)
keeps the existing local archive. Migrated OAuth accounts retrieve IDs, labels
and headers first. Opening a message retrieves content on demand. Gmail may
include some parts in the response and supply attachment IDs for others.
The reader requests separate parts as needed and displays sanitized HTML in
a sandboxed frame. Gmail with an app password uses the IMAP reader.

After a selection stays stable for 120 ms, the reader prepares the previous and
next visible conversations or individual messages using local data only. It
skips online-only and oversized entries, preserves read flags and uses none of
the Gmail API or IMAP download allowances. The session cache holds up to 20 messages
and 16 MiB. Prefetch uses up to 4 MiB per neighbor within that budget. It stops
and frees its memory in the tray or when Windows runs low on memory.

**Send** checks the saved draft for a promised file that is missing, an attached file
of 0 bytes, an empty subject and the limits of a certified provider. One dialog lists
what it finds. The core queues the message only for the revision and the warnings that
were accepted.

New profiles block remote images until the reader grants access for that opening.
Upgrades retain the prior loading preference. **Settings → General → Reading**
also controls removal of known advertising parameters when opening or copying
web links. **Show original** displays the unmodified headers and MIME source.
See the [everyday mail guide](../docs/posta-uso-quotidiano.md) for these controls,
pre-send checks, saved searches and rules with a preview.

The clicked row and reading pane show the pending selection immediately.
Conversation details load after the message. **Keep all mail offline** requests
resumable content downloads. Downloaded messages open with their formatting and the
pictures they contain, also without a network. Pictures a sender keeps on a website
still need it. The IMAP path allows 64 MiB of new MIME data per pass. Missing sources,
oversized messages or insufficient quota leave a visible partial state. Protected
offline contents stay in place.
Use **Sync mail** and **Refresh storage status** to check progress.

The [indexing service](../docs/indicizzazione-completa.md) works through accessible
folders in bounded batches and reports coverage for text, attachments and images.
Keyword search works locally. Semantic search uses the capabilities of the
configured embedding service. A saved search stores its criteria and resolves
them against the current index each time it opens.

## Compute and editions

Settings → Compute chooses where indexing, semantic search and transcription run: **No server** (default: mail and keyword search only; nothing leaves the machine) or a **Qamille server** (`server/`, even your own PC with Docker, see `docs/server-sul-pc.md`). The guided form probes the address with `GET /v1/info`, asks consent once per address before sending credentials, signs in (temporary password → new password, device limit → disable one) and keeps one session in the vault (`server-session`); the password is never stored. Connected, the section lists devices and offers change password, change server (self-hosted only), sign out and delete account.

Two builds of the same app (`app/src/edition.rs`):

- **Self-hosted**: `build-release.bat` → `release\`, installed into `D:\Software\Qamille`; the server address is written by hand.
- **Professional**: `set QAMILLE_SERVER=https://…` then `build-release.bat` → `release\`, installed into `D:\Software\Qamille-Professional`, plus the per-user NSIS installer in `release\installer\` (`src-tauri/tauri.professional.conf.json`). `QAMILLE_PRESET_SERVER` is validated by `app/build.rs`: an invalid value fails the build. This edition needs an account: every start without a session shows «Sign in to Qamille», with «Create account» where the server allows it.

Preview scenarios: set `window.__previewServer = { edition: 'professional' | 'self-hosted', probe: 'found' | 'unreachable' | 'not_qamille' | 'incompatible', login: 'ok' | 'wrong' | 'temporary' | 'limit', offline: true, unlinked: true, mismatch: true }` before the app loads (`unlinked`: the server answers `401` after the sign-in until «Sign in again»; `mismatch`: it serves another model than the index until «Reindex», compute wave 3). Tests: `node --test tests/server-connect-logic.mjs`, and against the preview `tests/server-connect.mjs`, `tests/compute-settings.mjs`, `tests/onboarding-professional.mjs`.

## Run

The main desktop window is borderless. Drag the header or Qamille logo to move
it; double-click the header to maximize or restore. The header's minimize,
maximize and close buttons follow the selected theme. Close keeps Qamille in the
notification area, unless you turn that off in **Settings → General**. **Quit** in the
icon's menu, or Close with that setting off, checks unsaved settings, saves open
drafts and asks before it stops a recording. Run `node tests/window-native.mjs` with Qamille closed to verify
the controls of `release/Qamille.exe` (or of the program in `QAMILLE_NATIVE_EXE`) with
isolated sample data.

On Windows, double-click **build-release.bat** in the project root to install
the locked frontend dependencies (when `node_modules` is missing), build the interface
and compile Rust in Release mode. The ready-to-run app is written to **release/Qamille.exe**
and installed into **D:\Software\Qamille** (its `data` folder stays).
Node.js, Rust and the Visual Studio C++ build tools must be installed. The first
build downloads dependencies. Errors remain visible in the build window.
Use `build-release.bat --no-install` to stop at `release\`. `Start-Qamille.cmd`
prefers this Release build when present; it falls back to the development build.

From the project directory, double-click `Start-Qamille.cmd` after a standalone
build. Double-click `Preview-Qamille.cmd` for a separate sample workspace.

Qamille is portable by default. All app-owned data lives in **data/** beside
the executable: mail, drafts and copied attachments, meetings, search indexes,
credentials and WebView preferences. Keep the entire **data/**
folder when upgrading to preserve mail history. Follow the [portable storage
guide](../docs/portable.md) when moving to another PC or Windows account. The
folder must be writable. Keep it private and include it in backups.
`QAMILLE_DATA` remains an explicit workspace
override for tests and external tools. The normal launcher clears inherited
workspace/demo overrides; the preview launcher uses **preview/data/** beside the
executable. Existing Windows-profile workspaces are not imported automatically.

For a new workspace, connect an account in **Settings → Accounts** to load
real mail. Synthetic accounts and mail are seeded only when
`QAMILLE_DEMO=1`, as set by `Preview-Qamille.cmd`. Preview and normal desktop
windows have separate single-instance identities, so opening the normal app does
not focus an already-open preview. Existing saved workspaces are preserved,
including demo data saved by older versions; rebuilding does not reset local data.
After a Release build, `npm run test:startup:native` checks empty startup, restart,
account settings and the separate demo window with disposable workspaces. The
release runs it on the program it publishes (`.github/release.json`). Close
existing Qamille windows before running it.

Development:

```powershell
cd desktop
npm ci
npm run desktop
```

Standalone debug build (no development server required):

```powershell
cd desktop
npm run build
cd src-tauri
cargo build --locked --features custom-protocol
```

The executable is `app/target/debug/qamille-desktop.exe`. The first build needs
Rust, Microsoft's C++ build tools and WebView2.
This is a debug build, not a performance or installer release.

## Mail in the desktop app

Migrated Gmail accounts use the History API on startup, reconnect, periodic
checks and manual sync. Where an existing grant supports IMAP IDLE, mailbox
notifications trigger an earlier history check. No Pub/Sub setup is required.
Accounts using IMAP keep the existing notification connection and recovery
sync. The IMAP notification connection renews after 50 minutes, with a
five-minute recovery sync and retry delays from 1 to 60 seconds.
See [Gmail and local storage](../docs/gmail.md).

While a sync runs, manual or in the background, only the single activity indicator
shows it: the empty inbox does not repeat the sync phase. The **Sync mail** button
waits for the sync to end and carries no spinner of its own. When a sync fails, a
notice says why, and **Sync failed** with **Retry** stays under the title bar until
mail is up to date. When Google cannot be reached there is one notice at a time, and
it goes by itself after ten seconds; the same holds for the server of another mailbox.
Other errors stay until you close them or the problem changes. First
sync starts when the account is discovered (within five seconds), even if the
IDLE notification connection is unavailable. Status is restored from the running
service when the interface opens; no estimated percentage is shown.
Regression checks: the `sync_feedback` service tests and the `application::mail_sync`
unit tests in `app`.
`npm run test:sync:native` verifies the packaged background worker and retry UI
using a disposable account without credentials; it never connects to Google.

Incoming sync updates read and starred flags while preserving local tasks and
pending Undo operations. Inbox has priority over the historical inventory.
The app reports coverage separately for metadata, offline content and indexes.
The IMAP sync path keeps its initial window of 200 Inbox messages by default
and synchronizes replied flags where supported.

**Settings → Local storage** is the only control for how much mail stays on this
computer ([ADR-0005](../docs/adr/ADR-0005-archivio-unico-per-account.md)); see
[Storage for each account](#storage-for-each-account). The former global
**Offline mail** age and size limits were removed. Data files that still contain
them open normally, evict nothing and drop the fields on the next save.

- **Emails / Threads** at the top of the message list switches between individual messages and
  account-scoped conversations. Thread counts and bulk selection include messages
  matching the current folder and search; the reading pane lets you open any
  locally synced member, including replies in other folders. Reader actions apply
  to the displayed message. Conversations are grouped before pagination.
- **Collapse sidebar** keeps account avatars, folders, labels, tools and settings
  accessible as icons with tooltips. **Expand sidebar** restores their names.
  Sidebar size and mail display are remembered on this device.
- Smart Inbox, account filter, keyword search, pagination, message reading and
  attachment previews. Mail bodies are fetched only when opened.
- Archive, trash, read/unread, pins, done, snooze and local task views. Gmail
  actions use the account's active transport. Provider failures remain visible.
- Rich-text drafts with autosave, explicit save on close, signatures, attachments,
  reply/forward and immediate sending. Deliveries scheduled through MCP and older
  scheduled drafts leave while the app is running.
- Multiple draft tabs at the foot of the window, shown only while a draft is open. Open several messages with
  **New message**; click a tab to switch, and use **−** or **Esc** to collapse
  its editor. The inbox remains usable. **×** saves and closes just that tab.
  Each draft keeps its own text, formatting and autosave while collapsed. Quitting
  Qamille waits for every open draft to save; a failed save keeps it open.
- Settings, Google sign-in, app passwords, local calendar, existing meeting notes
  and assistant questions.
- Light/dark/automatic appearance and keyboard shortcuts: Ctrl+K, N, R, E, arrows. **Settings → General → Appearance** selects Light, Dark or Automatic; Automatic follows the operating-system theme immediately. The choice is stored on this device, also applies to the meeting reminder window and adapts sandboxed HTML email content without changing the saved message. The toolbar button switches between explicit Light and Dark.
- Email actions (including Done, Send and discarding drafts) show an
  Undo notification at the bottom right with a countdown and progress bar. The
  default is 5 seconds; Settings → General → Undo time offers 5–30 seconds.
  An action given to several messages at once has one countdown for all of them.
  Ctrl+Z outside a text field undoes the latest available action, on every
  message it was given to.

Pending actions update the displayed mailbox immediately, but provider changes
and delivery wait until the countdown ends. Messages that had the same action
share one notice and one Undo button; a send or a discarded draft has its own.
Several changes to one message are applied together after their deadlines, so a
sequence of moves uses only the final destination. Keep the app open to apply
pending actions; they are saved and resume on reopening. An interrupted operation
whose server result is unknown is shown for review and never automatically retried.
Actions that failed, and those that wait for the network, stand at the top of the
page in every section, with their reason. A waiting action shows the seconds to its
next attempt and **Give up**. A failed one stays until **Dismiss**.
Done messages appear in Archive as well as being archived on the original account.
- The interface uses the Windows interface font (Segoe UI), taken from the system.

## Attachment previews

Clicking a PDF, DOCX, XLSX or PPTX attachment opens a visual preview in the reading
pane. The pages are rendered by the ArtCraft engines (PdfCraft, WordCraft, GridCraft,
DeckCraft) compiled to WebAssembly and **embedded in the app**: nothing is installed or
downloaded, and no external program is started. Each document runs in its own Web
Worker; the WebAssembly module only sees the bytes it is given, with no access to
files, network or the desktop bridge. Macro-enabled files (`.xlsm`, `.pptm`) and legacy
Office formats are not previewed.

Flow: `attachment_preview_source` returns the document as one raw IPC frame
(`[u32 length][JSON {kind}][bytes]`, 25 MiB limit; online and nested attachments are
retrieved on demand like the text preview). `src/lib/embedded-preview/` decodes it and
the worker loads the engine for that kind, renders PNG pages at the chosen zoom and is
terminated when the panel closes, the attachment changes or an operation exceeds 60
seconds. Unsupported types, encrypted PDFs and rejected documents show the error and
offer the extracted text. The browser sample preview never renders real documents.

The engines come from the `artcraft-web` repository (public, `acaprino/artcraft-web`).
`npm run artcraft:sync` (run automatically before `dev` and `build`) takes the latest
GitHub release of it (plain HTTPS, no sign-in; `scripts/github-release.mjs`, shared with Sigrid, checks each
package against the release's SHA-256 and caches it in `.cache/artcraft-web`), used only when its tag
is on artcraft-web's `main`, or `dist/` of `ARTCRAFT_WEB_DIR` when set (engines not released
yet). The sync checks every engine and licence against its `provenance.json` before replacing
`src/vendor/artcraft/`. Offline it rechecks the full existing copy. The build copies the notices
into `artcraft-licenses/` from that verified tree and includes the provenance digests for ArtCraft
and Sigrid in `qamille-vendors.json`. The build also checks that the packaged Sigrid notices
match the synced package. Qamille always takes the latest release of artcraft-web's main.
The vendor folder is generated and ignored by git. The app CSP allows `'wasm-unsafe-eval'` and
`connect-src 'self'` for this; `'unsafe-eval'` stays off.

Checks: `npm run test:attachment-preview` (with the real PDF engine),
`npm run test:attachment-panel`, and in `app`:

```powershell
cargo test --offline --test services document_preview
```
## Print and export email

Open a message, choose **More message actions** in the toolbar, then **Print email**,
**Print thread**, or **Download .eml**.
Printing opens a preview with sender, recipients, full date, plain-text body and
attachment names. **Print / Save PDF** opens the system print dialog. Each message
starts on a new page; attachment contents are included in downloads, not printed.

Choose **Select messages** at the top of the message list to show the checkboxes.
**Print selected** and **Download .mbox** then appear above the list.
**Select loaded messages** selects the messages currently loaded in the active list/filter;
use **Load more messages** to include older mail. Selection resets when changing
folder, account, search or inbox tab.

Received Gmail exports download original MIME bytes, including HTML and attachments,
without marking messages read. MBOX uses mboxrd escaping. Local/sample messages are
rebuilt from their saved content and available attachments. Missing originals or
attachments stop the export before any output is saved. The native Save dialog
chooses the destination; canceling it saves nothing.

**Print thread** uses the account's available Gmail sources across labels.
The IMAP path requires access to All Mail and checks exposed Trash and Junk
folders. The reader reports incomplete coverage before printing. Sample
conversations use account-scoped local links.

Checks: `node tests/mail-export.mjs` against the local preview server and
`cargo test --test mail_export --test services --test layers`
in `app`. The browser test uses only synthetic mail and verifies downloads, selection,
print CSS, thread membership and PDF generation. Gmail network behavior still needs
a live-account integration check.

## Desktop and MCP

`Qamille.exe --mcp` starts the same MCP server as `qamille-mcp.exe`. Both
use the desktop's [workspace storage rules](../app/ARCHITECTURE.md#workspace-files).
When running a standalone server from a different directory, set `QAMILLE_DATA`
to the desktop's data directory to share mail and permission profiles.

Windows captures the selected microphone and output device separately.
Recording requires an explicit click. Remote transcription uses
**Settings → Assistant → OpenAI-compatible**,
its endpoint and API key, plus the **Remote model** of **Settings → Meetings**.
The endpoint must expose `/audio/transcriptions`. Transcription with the Qamille server's Whisper engine
runs on the server; without a server the recording is saved and waits.
Both modes process saved audio after recording ends. Summary generation uses the
separate AI text model already configured in Settings.

Scheduled sends are claimed on disk before the active transport is contacted.
An interrupted Gmail API submission is reconciled with Sent before another
attempt. An uncertain outcome stays visible for review. The scheduler never
switches to SMTP to repeat an uncertain API submission.

The browser preview uses sample data in memory, cannot send mail and does not
access local user data. Its behavior is only for visual interaction checks.

## Checks

```powershell
cd app
# Set QAMILLE_DATA to a scratch directory before running the existing suite.
cargo test --test services
cargo test --lib
cd ../desktop
npm run build
# Start npm run dev in another terminal first.
npm test
npm run test:undo
npm run test:composers
npm run test:attachment-preview
```

Native test scripts select English labels: start them on sample data whose regional
format is en-US. Set `WEBVIEW2_USER_DATA_FOLDER` to a test folder, because otherwise the
test window shares browser storage, including language and sidebar preferences, with the
real app.

`tests/smoke.mjs` and `tests/composer-tabs.mjs` also accept `QAMILLE_CDP=http://127.0.0.1:9223` to exercise a
Tauri test window with WebView2 remote debugging enabled. Use only a sample data
directory for this test: its send check uses a Sample account. The script refuses
to proceed if any connected account is not a sample. Set `QAMILLE_TEST_DATA_DIR`
to that same directory to also verify draft persistence after closing the window.

`npm audit` covers the dependencies of `package.json` (React 19, DOMPurify, Tailwind CSS v4 and
the build tools). The libraries Sigrid is built on, such as Ark UI and Motion, are installed in
`vendor/sigrid/node_modules` by `npm run sigrid:sync`, outside that check.
