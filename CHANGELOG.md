# Changelog

One section per release, newest first: `## <version>` and what changed for whoever uses the app. The section of the
version the files hold is the release's notes on GitHub; the pull request into main is refused without it.

## 0.0.17

- Updated the desktop interface to Sigrid 0.0.87, adopting grayscale desktop text smoothing in Ashfall across both windows.

## 0.0.16

**Notices**

- A notice that stands for several messages, such as “Archived: 4 messages”, lists their subjects when you point at
  it, or from the arrow beside its buttons. Five show at a time and the others scroll.
- Each subject has its own **Undo**, which brings back that message alone. The first is always the most recent, so
  pressing it again goes back one message at a time. The **Undo** of the notice still brings them all back.

## 0.0.15

**Selecting and undoing**

- A box over the message list selects every loaded message. It works the same in the inbox, in labels, in folders and
  in search results. **Shift+click** selects a range of rows, **Ctrl+A** in the list selects the loaded messages and
  **Esc** ends the selection.
- Archive, complete or move many messages to the bin and **Undo** or **Ctrl+Z** brings all of them back together.
  Before, **Ctrl+Z** brought back one message at a time.
- If an action on several messages is refused, none of them changes and **Retry** repeats it for all of them.

**Notices**

- Messages with the same action share one notice with one **Undo**, such as “Archived: 4 messages”. The notices form
  a pile that opens when you point at it, and the draft you are writing stays usable.
- The close button of a notice only hides it. **Ctrl+Z** still undoes the action until its time runs out.
- The Windows notification of a message offers to copy its verification code also when the code has only letters or
  symbols, such as the two-factor codes some providers send.

**Look**

- Icons are sharper on screens at 100% scaling. They come from the Omakase set, which has a drawing made for each size.
  In this set Reply and Forward use the same arrows as Undo and Redo.

## 0.0.14

**Before you update**

Quit Qamille and close any connected MCP clients. Back up the entire **data** folder before you start the new
version. Qamille upgrades the mail archive automatically. You will need the backup to return to 0.0.13 or earlier.

**Organising mail**

- Save a search in the sidebar with its filters and sort order. Unread counts use only data on this computer.
- Create a rule from a message to apply a label, mark mail as read or archive it. Preview the changes before
  applying a rule to older mail. You can stop a run or undo its changes.
- Offline changes to the same message reach the server in order. If you move a message to the bin and back
  to the inbox while offline, it stays in the inbox when you reconnect.

**Reading and sending**

- Qamille prepares nearby messages from local data without marking them as read or downloading attachments.
- New profiles block remote images by default. Existing profiles keep their setting. The block also applies
  when you open an HTML draft. **Load images** shows the pictures without changing your preference.
- Open or copy web links without recognised advertising parameters. The original link remains available.
- **Show original** lets you search headers and source and save the original `.eml` file. For certified mail
  (PEC), you can inspect the provider's envelope and the enclosed message separately.
- Qamille displays unusually complex HTML as plain text when the layout could freeze the window.
- A message that cannot be opened says so in the reading pane, with **Retry**. Its row stays selected and the
  arrow keys go on from it.
- A calendar invitation shows its calendar file once. The original message and forwarded copies keep both parts.
- Empty attachments can be opened and saved.
- With **Keep all mail offline**, downloaded messages open with their formatting and the pictures they contain, also
  without a network. They used to open as plain text. Messages an earlier version downloaded are downloaded once more in
  the background. Pictures a sender keeps on a website still need the network.
- Before sending, review a missing subject, a possible missing attachment and any PEC warnings together.
  The attachment reminder recognises more English and Italian phrases. Each prompt appears over its own draft.
- An empty attached file (0 bytes) is part of that review, because Gmail does not deliver it.
- When a firewall, a VPN or a missing network blocks the connection to Gmail, your message waits and leaves once by
  itself when the connection is back. A message an assistant sends waits up to 15 minutes, then asks you to decide.
- Actions that failed or wait for the network stand at the top of the page and no longer cover buttons or the calendar.

**Search and the assistant**

- See how much of each mailbox you can search by word or by meaning in **Settings → Search**. If your search
  service changes models, you can still search by word while you rebuild the index.
- Searches by file type, file name or `has:attachment` say how many messages still have attachments to read, instead of
  leaving them out without a word. **Search server** finds them for the filters Gmail knows.
- In a large mailbox connected with Google sign-in you can search new mail by its text and files the same day, also
  while Qamille is still indexing the older mail.
- The assistant distinguishes matching messages from replies included for context and can cite specific
  passages in meeting transcripts. Images quoted from mail stay as text.
- Conversation summaries are off by default. You can enable them per account after checking which service
  receives the text and how many requests it can make each day.

**Gmail**

- Sign in with Google to read, organise and send mail through the Gmail API. Qamille switches existing Google
  connections automatically when it verifies the saved permissions and mailbox address. No new sign-in is
  needed while the authorisation remains valid.
- An explicit return to IMAP or a suspension stays in effect after a restart. Gmail app passwords and
  certified mail (PEC) keep their existing connections.
- An attached `.eml` arrives whole, with its text, pictures and files inside, also when it has long lines or
  accented letters. Gmail used to take it apart.
- A message to your own address is listed in Sent as well as in the Inbox. The first start after this update prepares the
  mail lists again in the background.

**Google Calendar and Contacts**

- A mailbox that arrives with your Qamille account brings its calendar and contacts too, when its Google sign-in
  already covers them.
- When Google's permission expires, the calendar keeps showing the appointments of the last sync, read-only, and
  tells you to reconnect.
- Changes to a contact Google already had reach Google again.
- An invitation you have not accepted shows its answer on events of any length: an hourglass when you have not
  answered, a question mark for maybe, a cross and a struck title when declined. The word is written where there is
  room and appears when you hover over the title. Screen readers always read it.
- The place of an event also shows on all-day and short events when there is room.
- When Google cannot be reached you see one notice at a time, instead of one each for mail, calendar, contacts and every
  account. It goes by itself after ten seconds. **Sync failed** and **Retry** stay under the title bar until mail is up to date.

**Everywhere**

- Text uses the Windows interface font instead of Inter. The sidebar and dividers stand out more, secondary text is
  easier to read and icon lines follow the icon size. The dark theme has new shades of grey.
- In the Italian interface, errors are no longer shown in English alone.
- In the address book settings, shared addresses typed right after opening the page are no longer lost.
- The sign-in card stands at the centre of the window.

## 0.0.13

**Gmail and search**

- Automatic Gmail downloads pause at 2 GB per mailbox over 24 hours and resume as the allowance becomes available.
  The counter survives a restart. Gmail also counts traffic from other apps.
- Archiving removes the message from the Gmail inbox. Moving, pinning and labelling a message just after sending it
  now reaches Gmail too. A change to a flag during a search no longer stops indexing.
- Search finds signed invoices (`.xml.p7m`) by the words inside them again.
- When Gmail returns an unreadable message structure, Qamille can still retrieve the text and embedded pictures
  from the original message.
- Reconnect a Gmail account that uses an app password directly from Settings. The sync warning clears when
  the mailbox works again.
- A mailbox warning such as “disk almost full” no longer interrupts a successful search, download, flag change
  or save to Sent.

**Certified mail (PEC)**

- Before sending through Aruba PEC, you can review warnings about recipient counts, the encoded size for all
  recipients and blocked attachment types. You can edit the draft or send it anyway.
- If Legalmail refuses a scheduled message for sending too fast, Qamille tries once more after two minutes.
  If Legalmail or Namirial rejects a password, Qamille waits for you to reconnect.
- Postecertifica and Postecert have separate server settings. Reconnecting to the same provider keeps your saved
  servers. The form explains the Namirial application password and Register.it single-server option.

**Messages, contacts and calendar**

- Forwarding keeps embedded pictures in the right place. Text attachments keep their original bytes and accents.
  Attachment names, sizes and previews are more reliable, including for RTF files.
- Undoing Send brings back the message as written. Replying to a message you sent to another of your accounts
  uses the intended address.
- A new message no longer misses its Windows notification when Qamille finds it first while reading older mail or
  preparing the search index.
- You can open a newly saved contact even past the first 500. Importing a damaged contacts file preserves more names.
- All-day events stay on their date when you change time zones. The calendar warns you if a time falls in a
  daylight saving gap.

**Settings and diagnostics**

- Settings show which features the server provides. Administrators can configure transcription and semantic
  search on the server.
- With the mailbox owner's permission, run `Qamille.exe --provider-report <id>` to inspect capabilities,
  folders and limits without downloading messages. Keep the report private. It contains folder names.

**Reading without a connection**

- Qamille no longer downloads the first messages of the list on its own. Without a connection you can read again the
  last messages you opened since Qamille started. To have all your mail, turn on **Keep all mail offline**.

**Before you send**

- If the text mentions an attachment and the message has none, or the subject is empty, Qamille asks once before
  sending. You can attach the file, add the subject or send anyway. Aruba PEC warnings appear in the same question.

**Before you update**

- Quit Qamille and close any assistant connected to it (Claude, for example), then copy the whole data folder.
- This version changes the format of the mail archive by itself. Version 0.0.12 and earlier cannot open it afterwards:
  to go back you need that copy.

## 0.0.12

**Memory and speed with a large mailbox**

- With the window closed Qamille takes much less memory: 300 to 390 MB in our tests with 60,000 messages, where
  0.0.11 took 600 or more.
- **Quit** (the icon by the clock) ends Qamille within a few seconds, and nothing of it keeps running. If something
  still holds it after 15 seconds, the window comes back and tells you.
- Preparing the search index no longer keeps a whole processor busy for hours.
- An assistant connected to Qamille gives its memory back a minute after its last use.

**Before you update**

- Close any assistant connected to Qamille (Claude, for example) before the first start of this version.
- At that start your mail moves to a database by itself. The old file, `store.json`, stays in the data folder as a
  backup: it is no longer updated, and it still holds the mail of an account you remove later.

## 0.0.11

**Speed**

- Your click counts at once. Marking as read, archiving, labels, calendar events and contacts change on screen
  immediately and reach Google in the background, also with a large mailbox. A new action on a message no longer
  waits for the one before it. If Google refuses a change, Qamille puts it back and tells you.
- On the first start the newest messages appear while the rest of the mailbox is still downloading.
- Clicking a notification opens its message straight away.
- A notice over an open event floats in front of it, above its buttons, and moves nothing.

**Google sign-in**

- One sign-in with Google covers mail, calendar and contacts. Keep every box ticked on Google's page. An account
  connected before needs one last sign-in, from the calendar, the contacts or "Reconnect", which covers them all.
- The browser no longer ends the sign-in on "127.0.0.1 refused to connect".

**Calendar**

- Invitations can be answered, and a series can be changed or stopped. Zoom, Teams and Webex meetings have a
  button to join, and events can be dragged and stretched with the mouse.
- Google's events refresh while the calendar is open and stay visible offline. A meeting Google refused once can
  be saved again.

**Writing and sending**

- A message sent offline waits and leaves once, as soon as the connection is back.
- Forwards keep the original's files. Dropped files, pasted pictures and the pictures of a signature arrive whole,
  and names with brackets or colons no longer stop a message.

**Mail and search**

- If Google's permission expires, the account shows **Reconnect** and sync starts again right after.
- **Mark done** also marks the message as read in Gmail, and a message read offline stays read.
- Images in a message load as soon as you open it. The sender can therefore know when you opened it.
- Two or more words are searched wherever they are in a message, not only as an exact phrase, and messages found
  by Gmail or archived a moment ago are among the results.
- Attachments of a message that has just arrived open and save without an error.

**Certified mailboxes (PEC)**

- Connect Italian certified mailboxes such as Aruba, Legalmail, Namirial, Poste Italiane and Register.it from
  **Settings → Accounts → Add account**. Messages open as their sender wrote them, and each one you send shows
  what the receipts say for every recipient. This is the first version: Qamille does not verify the provider's
  signature.

**Interface**

- The sidebar, the accounts page, the mail list, the contact form and the event panel are redrawn: more messages
  fit in the window, **Save** stays in sight, and the time of an event is no longer cut.
- Closing a contact or a settings page with unsaved changes asks first.

**Before you update**

- This version upgrades the local database. An older Qamille cannot open it afterwards.

## 0.0.10

- In the mail list, **Mark done** and **Pin** appear only when you point at a message or reach it by keyboard
  (and stay visible on touch screens), giving subjects and previews the full row width at rest. Pinned messages
  still show a pin icon while row actions are hidden.
- Received HTML messages keep words intact inside narrow table columns instead of breaking them letter by
  letter, while long links still wrap cleanly.
- Newly connected Google and app-password mailboxes appear immediately in **Settings → Accounts** and the
  account selector, without waiting for a full refresh or marking settings as unsaved.
- Accounts that shared the same default colour automatically receive distinct colours, and an account whose name
  matches its email address no longer displays the address twice.
- The unsaved-settings dialog wraps its buttons cleanly so **Discard**, **Keep editing** and **Save** stay
  readable in narrow windows and at high display scaling.

## 0.0.9

- The inbox is one list by date. Chips at the top show All, Urgent, Notifications or Newsletter, and each
  message carries the dot of its kind. "Priority" is now called "Urgent".
- Choose how Qamille moves in **Settings → Look**: no motion, Rich, Calm or Minimal, or each movement on its
  own under Advanced. The same choices are in the command palette. Your system's reduced motion still wins.
- An attachment preview shows every page one under the other. Zoom in and out, or rotate a scan that came in
  sideways.
- When the sidebar is folded to icons, the labels are one button that opens a list you can search, a folder's
  count shows as a dot, and the width you drag the sidebar to is kept.
- A Google Calendar connection that waits for the browser can be cancelled from its row, and you can copy
  Google's link to paste in a browser by hand.
- Fixes to mail, the calendar, the tray icon and assistant jobs, so that what you see stays right after slow
  replies, recovery and restarts.

## 0.0.8

- Desktop and server builds now run in parallel. Each release waits for both builds to succeed.
- The server image is checked against its SHA-256 checksum before publication.

## 0.0.7

- A small arrow marks messages and activities you can open, even before you hover.
- When you resize the window, the sidebar keeps your place. Keyboard focus follows the folder
  you were on or moves to the menu button when the sidebar folds away.

## 0.0.6

- In messages and signatures, open **Paste format** to keep the original formatting, remove styles
  such as fonts and colors while keeping bold text and links, or paste plain text.
- Choose **Ask every time** to decide when you paste formatted content. Press Escape to cancel
  and return to your text without replacing the selection.

## 0.0.5

- Search results stay in the mail list. You can match a whole phrase and change filters or sorting
  there. A new search or sort starts at the first result. Refreshing keeps your scroll position.
- Activity Center shows a new error even when it arrives in the same millisecond you open the panel.
- File uploads release their slot as soon as the transfer finishes. Document reading and model
  requests take turns across accounts. A temporary database error now asks the app to retry
  instead of treating a valid session as expired.
- The server batches usage counters, reads sync data on a separate connection and limits how
  long connections can hold up shutdown. Compose checks server health and defaults to an 8 GiB
  memory limit. On Linux, document reading requires seccomp by default.
- Before upgrading a self-hosted server, back up the database and provider settings. Set
  `QAMILLE_SETTINGS_KEY` outside the data volume. Otherwise the server uses the admin key to
  encrypt saved provider credentials. Older servers cannot open the upgraded database.

## 0.0.4

- Sending, scheduling and discarding a draft now check the version you reviewed. If a batch action
  stops partway through, you can retry the remaining messages. Gmail drafts keep their attachments
  when a download fails, and you can send to recipients in Cc or Bcc alone.
- Excluded mailboxes stay excluded when the sync cache is rebuilt. Settings explain which copies
  remain on the server when you pause sync. Review local drafts before removing a mailbox.
- Changing AI services clears the previous key and separates conversations. Failed requests stay
  out of the conversation, and private writing instructions stay out of draft replies.
- Contacts preserve independent changes made on Google while you edit. Calendar and audio cleanup
  check the version you confirmed. If opening a meeting link fails, recording does not start.
- Search reports incomplete results more accurately. Server administrators can reinstall damaged
  models, and failed transcriptions no longer consume audio seconds.
- The sidebar and open drafts are more compact. The previous standalone egui client and its indexing
  commands have been removed. The Windows desktop app and MCP continue to use your existing mail history.

## 0.0.3

- Create signatures in the visual editor or edit the HTML directly. You can also view both side by side.
- Import verified Gmail aliases or add an address you already use for sending. Choose a default signature for each
  address. In replies and forwards, place it after your text or at the end of the conversation, and change that
  choice for a single message.
- Reply all leaves out your own aliases. Synced drafts reflect changes to signatures, and groups of avatars help
  you recognize accounts and recipients at a glance.
- Start a message from the title bar, mark inbox conversations as done and act on multiple messages at once.
  The reader is more compact and spacing follows your chosen density.
- The status bar shows available shortcuts and lets you retry a failed sync. Brief Gmail disconnects produce
  fewer repeated alerts.

## 0.0.2

- Mail now has a separate selection mode for working with several messages. Keyboard focus stays on the active row.
- On Windows, you can copy a verification code directly from the notification when Qamille recognizes one in an email.
- Qamille uses Sigrid's Ashfall theme and keeps your saved appearance settings across windows.
- Every word Sigrid's parts say by themselves (a date picker, a close button, a page count) now comes from Sigrid in
  Italian and in English, and dates and numbers follow your regional format.
- Settings → Meetings: the page has the look of the rest of the app: transcription, devices and reminders are rows
  under their own headings, each with what it does under its name; the microphone and the computer audio each say
  whom they record. A missing OpenAI-compatible provider for remote transcription is said in a warning under the
  model. Deleting the audio of transcribed meetings asks first in the app's own question, which starts on «Cancel».
- Settings → Search: each account is a section of its own, with its state, its progress as a bar that says the
  percentage and the messages done, and its actions in one row; the server's search model and a removed part of the
  index are said in notes.
- Settings → Local storage: the page has the look of the rest of the app. The limit, the offline copy and the space
  used are under their own headings; a limit that is not a positive number is said under its field. Applying a limit
  that clears local copies is asked in the app's own question, which starts on «Cancel».
- The Google sign-in window has the look of the rest of the app: its title at the top, its buttons at the foot, a
  failure in a note.
- The guide to setting up Google sign-in reads as one text: five numbered steps with their links, the scopes in a list,
  and the window's buttons at its foot.
- Settings → Compute: the page has the look of the rest of the app. The server account, its models, its devices and
  the password change are under their own headings; the models are names beside their state, the devices a list
  with «Disable» at the end of each row, and a paused subscription, a device no longer connected and a model that
  differs from the index come in notes with the action that fixes them. Disabling another device asks first in the
  app's own question, with the choice to revoke the mailboxes' access inside it.
- Settings → Compute → Subscription: the month's usage is one bar for each quota under its name and what is left;
  the plans are a list with «Subscribe» at the end of each row.
- Signing in to a server, creating an account and resetting a password have the look of the rest of the app: each
  field has its label above it, «or» between Google and the form is a line with the word in it, «Forgot password?»
  stands under the password, the custom certificate opens under its own row, and the devices to disable when the
  account is full are a list.
- The sign-in screen of Qamille Professional lies on the app's quiet ground in the app's own frame, its card the same
  width at every step.
- With no mailbox yet, the empty reader says what is missing and offers the one way in, with the other ways under it.
- What a revocation of the mailboxes' access did is said in a note, one line per mailbox, with «Try again» and the
  link to your Google permissions while one is still to revoke.
- A message attached to another opens with its sender, recipients and date as a list of facts, the same as the rest
  of the app, and its text can still be selected and copied.
- Meetings: the summary reads as a page, each part (in brief, key points, decisions, actions) under its own heading;
  the actions are a list of tasks, ticked from the box or from the whole row. When there is no summary yet, the page
  says so with «Generate summary»; without an assistant, a note leads to Settings.
- Meetings: the transcript shows every passage with its moment at the end of the line; a search result opens on its
  passage, marked and brought into view.
- Meetings: while recording, the time is the one large figure of the page and each source has its own level meter;
  «Record now» says why it waits while another recording goes on, and deleting a meeting's audio is asked once, in
  plain words.
- Settings → Meetings: «Keep the audio» keeps a meeting's recording once it is transcribed (off by default: the audio is
  deleted then, as before). A meeting that keeps it offers «Listen to the recording»: the player sits above the summary
  and the transcript, the passage being heard is marked in the transcript, and a time in the transcript takes the
  recording there. «Delete audio» stays beside it.
- Assistant: the conversation and the messages and attachments its answers point at are tabs of a dock: they can be
  split side by side, moved, floated and closed, the conversation always stays.
- Meetings: the list has the look of the app's other lists: the time at the end of each row, a tag for what is to do,
  the progress of a transcription under its row. Renaming a meeting is a window with its field, deleting it asks first
  in the app's own question. The page of a meeting keeps its name, its audio and its tabs in sight while the summary or
  the transcript scrolls.
- The recording going on, and an update ready to install, are said in a line under the title bar on every page (no
  longer in a card floating over the window), with «Open Meeting» and «Restart and update» in it.
- The activity of the sidebar has the look of its other rows: the work going on is a row with its account and how far
  it is; its panel lists what is going on and the recent activity, each with its icon, a failure in red.
- Calendar: the event's panel has the app's bar, body and foot; deleting an event asks first in the app's own question.
- An HTML message with remote images blocked says so in a note with «Show images».
- The window's page is opaque, as the window is: the ground no longer turns paler on a window with no glass behind it.
- Settings → General: the page has the look of the rest of the app: every choice is a row, its name at the start and
  its control at the end, and the Windows choices, which apply at once without «Save changes», are under their own
  heading.
- Settings → Assistant: the page has the look of the rest of the app; the server's request to confirm its new
  provider comes in a note above the list of providers, and a saved key is said under the key field, where it stays
  while you type.
- Settings → Signatures: the page has the look of the rest of the app; the signatures are a list, the one open
  below is marked in it, and the name field says it is required, since a signature is saved only with a name.
- Settings → Accounts: the page has the look of the rest of the app. The connected accounts are a list; each
  mailbox's sync switch is at the end of its row, beside «Remove the mailbox», whose question appears under the row
  and starts on «Cancel»; when the two transfer passphrases differ, it is said under the second one. From the
  keyboard, the focus no longer falls to the top of the page when the passphrase form or a question closes, and the
  fields a form needs are marked as required.
- Settings: in a short window the page scrolls again (in 0.0.1 the bottom of a section was cut off). The title and
  «Save changes» stay in sight, the section's content scrolls under them, and each section opens at its top.
- Calendar: the calendar fills the page edge to edge, without the frame it had inside the page, and has the look of
  the rest of the app. The calendars are in the sidebar, where the mail has its folders: a press on one shows or hides
  it, and an account that still needs Google says so there, with the one action that fixes it. A click on an empty
  hour starts an event on that hour, and the new event shows in the grid while you write it; dragging across the
  hours to draw an event's length is gone: the length is set in the event's panel. A day with more events than fit
  in the month says how many more, and its number opens the day. The days' heads and the all-day band stay on the
  columns of the hours under them, and «All day» lines up with the hours. In the event's panel the start and the end
  take one row each: the day and, beside it, the time.

## 0.0.1

- The numbering starts again from 0.0.1: the earlier releases (1.x) were withdrawn and their downloads are gone.
- Open drafts: the tabs at the foot of the window and the message being written are one piece. The open tab hangs
  from the composer, a click on it puts the message away, and a long subject is cut instead of pushing the others.
- The sidebar follows where you are: the address books in Contacts, the sections in Settings (in four groups), the
  folders in Mail. Activity history and Settings are always its last rows.
- Contacts: «Write» on a contact's card opens a new message to them; hide and delete are in the card's menu; the
  kind of an address is said in your language («Work», not «work»).
- Calendar: day, week and month are in sight in the toolbar; the event panel has its margins and its buttons at
  the foot again.
- Meetings: the tab is named «Riunioni» in Italian, and an open meeting's title no longer touches the edge.
- Activity: an error, an undone action and one done by the assistant say so in a word.
- The lists of mail, contacts and meetings open with the same header, and an empty detail pane looks the same in
  the three.
- «Quit» and «Restart and update» with unsaved settings: after «Save» Qamille quits (and updates) instead of staying
  in the notification area.
- Cc and Bcc: a row that holds an address no longer hides while the message would still go to it; its button takes
  you there.
- Holding N, R or E acts once: it no longer opens several drafts or archives one message after another.
- A failure is said instead of passing in silence: compute that did not move to the server after a payment, a payment
  the server cannot report on, the parts of Settings → Compute that cannot be read, «Show more replies».
- Meetings: renaming a meeting while its transcript or summary is being written no longer throws that work away.
- Search filters: changing, adding to or emptying the people in «From» or «To» replaces the people already there,
  instead of adding a filter that finds nothing.
- Calendar: «All events in the series» from an occurrence moved on its own sets the series to the times you see and
  keeps it on its own days; «This and following» with only a new title no longer moves the later events to that
  occurrence's time.
- Calendar: when the list of calendars cannot be read, the accounts say so with «Try again» instead of offering to
  connect Google Calendar again.
- Said instead of silent: the subscription plans the server cannot give (with «Try again»), a meeting that changed
  and could not be read again, a search that could not be copied, and where the old credentials went when the state
  after «Sign in to the accounts again» cannot be read.
- Attachments: an open attachment has the panel of the rest of the app, its name as the title and the way back to
  the message it came from just under it; a document's pages are counted in its bar («2 of 6»).
- Meeting reminders: when joining fails, the reason is under the meeting's name across the whole chip, instead of two
  squeezed lines beside the buttons.
- Settings → Agent access: the page has the look of the rest of the app; each assistant shows its state as a label
  beside «Review installation», and the files an installation will write, its result and an error each come in a note.
