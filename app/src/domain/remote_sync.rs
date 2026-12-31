//! A mailbox read by the identity its provider gives each message: how far its changes were read, the
//! inventory that goes on beside them, its labels and the messages still to read
//! (docs/specs/2026-12-27-gmail-api-design.md). Identifiers and counters only, saved with the account.
use super::{
    gmail_labels::{GmailPlacement, classify},
    history::HistoryProgress,
    model::{Account, Email},
};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

/// Who reads and changes a mailbox at its provider: one way at a time.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Transport {
    /// Folders and numbers in a folder (IMAP), and SMTP to send.
    #[default]
    Folders,
    /// The identity of each message, for everything.
    Identities,
    /// Neither: what is here can be read, and nothing is asked or sent.
    Suspended,
}

/// A label as the provider names it now. The names of its own ones begin with a backslash, as
/// `gmail_labels::classify` reads them.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct RemoteLabel {
    pub id: String,
    pub name: String,
}
/// The name of the label a message has until it is read.
pub const UNREAD: &str = "\\Unread";
impl RemoteLabel {
    /// Whether it says something a row shows. The provider has others of its own, such as the tabs of the inbox.
    pub fn matters(&self) -> bool {
        !self.name.starts_with('\\')
            || matches!(self.name.as_str(), "\\Inbox" | "\\Sent" | "\\Draft" | "\\Trash" | "\\Spam" | "\\Starred" | "\\Important" | UNREAD)
    }
}

/// A message of the provider that waits to be read.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Waiting {
    #[serde(with = "identity_text")]
    pub id: u64,
    /// It came in after the last look: when it is written it is new mail.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub arrived: bool,
    /// Its row has the provider's words already, and shows them when the action of the person on it ends.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub known: bool,
}

/// The walk of the whole mailbox, page by page from the newest message.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Inventory {
    /// Where the page being read begins, in the words of the provider; empty is the first.
    pub page: String,
    /// Messages of this page that take no row: drafts, those gone meanwhile, those the changes will tell of.
    #[serde(with = "identity_texts")]
    pub apart: Vec<u64>,
    /// Messages in the pages read to the end.
    pub done: u32,
    /// Every page was read.
    pub walked: bool,
    /// And every row the pages did not name was asked for by itself.
    pub checked: bool,
    /// And the changes were read to the end after that, with nothing left to read.
    pub complete: bool,
    /// Rows with no verified identity when the walk ended: nobody can say which message they are.
    pub unverified: u32,
    /// Until the walk is complete, when the look before it was: the messages received since came while nobody was
    /// looking. `None` for the first walk of a mailbox: all of it was already there.
    pub since: Option<i64>,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct RemoteSync {
    pub transport: Transport,
    /// An explicit return to IMAP survives restarts. Older archives have no preference.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub keep_folders: bool,
    /// One more at every new inventory and every change of transport: an answer asked for in another
    /// generation is not written.
    pub generation: u32,
    /// The changes up to here are in the archive, or in `waiting`. The provider's own words; empty before the first look.
    pub cursor: String,
    pub inventory: Inventory,
    pub waiting: Vec<Waiting>,
    pub labels: Vec<RemoteLabel>,
    pub labels_at: i64,
    /// The last look that went well.
    pub looked_at: Option<i64>,
}

/// What the provider says of a message.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct RemoteState {
    pub id: u64,
    pub thread: String,
    /// The ids of its labels.
    pub labels: Vec<String>,
}

impl RemoteSync {
    /// The step an answer was asked at: a different one means that somebody wrote meanwhile.
    pub fn step(&self) -> (Transport, u32, String) {
        (self.transport, self.generation, self.cursor.clone())
    }
    /// A new look at the whole mailbox from `cursor`. The rows stay as they are until it reaches them.
    pub fn begin(&mut self, cursor: String, labels: Vec<RemoteLabel>, now: i64) {
        *self = Self {
            transport: self.transport,
            generation: self.generation + 1,
            cursor,
            labels,
            labels_at: now,
            looked_at: Some(now),
            ..Self::default()
        };
    }
    /// Leaves the mailbox to `transport`, that knows nothing of it yet.
    pub fn leave_to(&mut self, transport: Transport) {
        *self = Self { transport, generation: self.generation + 1, ..Self::default() };
    }
    /// Adds a message to read, once.
    pub fn wait_for(&mut self, id: u64, arrived: bool) {
        match self.waiting.iter_mut().find(|waiting| waiting.id == id) {
            Some(waiting) => *waiting = Waiting { id, arrived: arrived || waiting.arrived, known: false },
            None => self.waiting.push(Waiting { id, arrived, known: false }),
        }
    }
    /// Notes a message whose row waits only for the end of an action.
    pub fn hold(&mut self, id: u64) {
        if self.waiting.iter().all(|waiting| waiting.id != id) {
            self.waiting.push(Waiting { id, arrived: false, known: true });
        }
    }
    fn name(&self, id: &str) -> Option<&str> {
        self.labels.iter().find(|label| label.id == id).map(|label| label.name.as_str())
    }
    pub fn label_id(&self, name: &str) -> Option<&str> {
        named(&self.labels, name).map(|label| label.id.as_str())
    }
    fn names(&self, ids: &[String]) -> Vec<String> {
        ids.iter().filter_map(|id| self.name(id)).map(str::to_owned).collect()
    }
    /// Whether every label of `ids` has a name here.
    pub fn knows(&self, ids: &[String]) -> bool {
        ids.iter().all(|id| self.name(id).is_some())
    }
    /// The folder, the labels of the person and whether it was read.
    pub fn placement(&self, ids: &[String]) -> (GmailPlacement, bool) {
        let names = self.names(ids);
        let read = !names.iter().any(|name| name == UNREAD);
        (classify(&names), read)
    }
    /// Makes of a listed message the row it is written as; `None` for a draft, which has a list of its own.
    pub fn row(&self, mut email: Email) -> Option<Email> {
        let (placement, read) = self.placement(&email.remote_labels);
        if placement.skip {
            return None;
        }
        email.folder = placement.folder;
        email.labels = placement.labels;
        email.starred = placement.starred;
        email.read = read;
        email.remote_only = true;
        email.remote_generation = self.generation;
        Some(email)
    }
    /// Brings into its row what the provider says of a message now. `seen` is the row as it was when the
    /// answer was asked for: what changed here since then is newer, and stays. While an action of the
    /// person on it waits (`held`) only the provider's own words are noted, and the labels it no longer has
    /// leave: nothing would tell them from those given here alone. Returns whether the row shows something
    /// else now.
    pub fn place(&self, row: &mut Email, state: &RemoteState, seen: Option<&Email>, held: bool) -> bool {
        let (before, sent) = (self.names(&row.remote_labels), row.is_sent());
        let (placement, read) = self.placement(&state.labels);
        row.remote_global_id = Some(state.id);
        if !state.thread.is_empty() {
            row.remote_thread = state.thread.clone();
        }
        row.remote_labels = state.labels.clone();
        row.remote_generation = self.generation;
        // Nobody follows from now on where it is in the folders: who goes back to them looks for it by its identity.
        forget_place(row);
        let mut changed = put(&mut row.local_sent, false) | (row.is_sent() != sent);
        if !placement.skip && seen.is_none_or(|was| was.labels == row.labels) {
            // A label given only here is not in the provider's list, and stays.
            let mut labels = row.labels.clone();
            labels.retain(|label| placement.labels.contains(label) || !before.contains(label));
            for label in placement.labels.iter().filter(|_| !held) {
                if !labels.contains(label) {
                    labels.push(label.clone());
                }
            }
            changed |= put(&mut row.labels, labels);
        }
        if held || placement.skip {
            return changed;
        }
        changed |= put(&mut row.remote_deleted, false);
        if seen.is_none_or(|was| was.read == row.read) {
            changed |= put(&mut row.read, read);
        }
        if seen.is_none_or(|was| was.starred == row.starred) {
            changed |= put(&mut row.starred, placement.starred);
        }
        // A folder of the person's own is a label for the provider: the message stays there until it has another place.
        let own = placement.folder == "Archive" && !SYSTEM_FOLDERS.contains(&row.folder.as_str());
        if !own && row.folder != placement.folder && seen.is_none_or(|was| was.folder == row.folder) {
            // Moved back to the inbox elsewhere: a completed message is in no list there.
            row.done &= placement.folder != "Inbox";
            row.folder = placement.folder;
            changed = true;
        }
        changed
    }
    /// Gives `row` the names its labels have now, where `before` knew them by others, and takes away those that are gone.
    pub fn rename(&self, before: &Self, row: &mut Email) -> bool {
        let names: Vec<(&str, Option<&str>)> = row.remote_labels.iter().filter_map(|id| Some((before.name(id)?, self.name(id)))).collect();
        let now = |label: &String| match names.iter().find(|(name, _)| name == label) {
            Some((_, name)) => name.map(str::to_owned),
            None => Some(label.clone()),
        };
        let labels = row.labels.iter().filter_map(now).collect();
        let ids = row.remote_labels.iter().filter(|id| self.name(id).is_some()).cloned().collect();
        put(&mut row.labels, labels) | put(&mut row.remote_labels, ids)
    }
    /// The labels of the person that this catalogue names differently from `before`, or no longer has: their ids and the
    /// names they had.
    pub fn renamed<'a>(&self, before: &'a Self) -> Vec<&'a RemoteLabel> {
        before.labels.iter().filter(|label| !label.name.starts_with('\\') && self.name(&label.id) != Some(&label.name)).collect()
    }
    /// What the provider still has to do so that a message with `labels` is as `wanted` says: the ids to give and those
    /// to take away. `None`: nobody knows which labels it has.
    pub fn missing(&self, labels: Option<&[String]>, wanted: &[(String, bool)]) -> (Vec<String>, Vec<String>) {
        let has = |id: &str| labels.map(|labels| labels.iter().any(|label| label == id));
        let differs = |on: bool| {
            let ids = wanted.iter().filter(|(_, want)| *want == on).filter_map(|(name, _)| self.label_id(name));
            sorted(ids.filter(|id| has(id) != Some(on)).map(str::to_owned))
        };
        (differs(true), differs(false))
    }
    /// The labels of a message after the changes of `labels`: its id, and whether the message has it now.
    pub fn after(before: &[String], labels: &[(String, bool)]) -> Vec<String> {
        let changed: HashSet<&str> = labels.iter().map(|(id, _)| id.as_str()).collect();
        let kept = before.iter().filter(|id| !changed.contains(id.as_str())).cloned();
        sorted(kept.chain(labels.iter().filter(|(_, on)| *on).map(|(id, _)| id.clone())))
    }
}

/// The label with this name; it is found whatever the case, as at the provider.
pub fn named<'a>(labels: &'a [RemoteLabel], name: &str) -> Option<&'a RemoteLabel> {
    let alike = |label: &&RemoteLabel| label.name.to_lowercase() == name.to_lowercase();
    labels.iter().find(|label| label.name == name).or_else(|| labels.iter().find(alike))
}

/// The labels, by name, that the commands of the person give to a message or take away from it at the provider: each once,
/// as the last command leaves it. None when all they change is on this computer. `push_labels`: the labels given here are
/// the provider's too.
pub fn wanted(row: &Email, commands: &[(String, Option<String>)], push_labels: bool) -> Vec<(String, bool)> {
    fn put(wanted: &mut Vec<(String, bool)>, name: &str, on: bool) {
        wanted.retain(|(known, _)| known.to_lowercase() != name.to_lowercase());
        wanted.push((name.to_owned(), on));
    }
    let moves = |(action, _): &(String, Option<String>)| {
        matches!(action.as_str(), "archive" | "markAsDone" | "moveToTrash" | "moveToInbox" | "moveToFolder" | "markAsSpam")
    };
    let mut wanted = Vec::new();
    for (action, value) in commands {
        let value = value.as_deref().unwrap_or_default();
        match action.as_str() {
            "markAsSeen" | "markAsUnseen" => put(&mut wanted, UNREAD, action == "markAsUnseen"),
            "pin" | "unpin" => put(&mut wanted, "\\Starred", action == "pin"),
            "attachLabel" | "detachLabel" if push_labels => put(&mut wanted, value, action == "attachLabel"),
            "markAsDone" => {
                put(&mut wanted, UNREAD, false);
                if row.pinned || wanted.iter().any(|(name, on)| name == "\\Starred" && *on) {
                    put(&mut wanted, "\\Starred", false);
                }
            }
            _ => {}
        }
    }
    // Of several moves only the last one leaves the message somewhere.
    if let Some((action, value)) = commands.iter().rev().find(|command| moves(command)) {
        let folder = match action.as_str() {
            "moveToTrash" => "Trash",
            "moveToInbox" => "Inbox",
            "markAsSpam" => "Spam",
            "moveToFolder" => value.as_deref().unwrap_or_default(),
            _ => "Archive",
        };
        for place in ["Inbox", "Trash", "Spam"] {
            put(&mut wanted, &format!("\\{place}"), folder.eq_ignore_ascii_case(place));
        }
        // Any other folder is a label for the provider: from one to another, it changes.
        let own = |folder: &str| !SYSTEM_FOLDERS.iter().any(|system| system.eq_ignore_ascii_case(folder));
        if own(folder) {
            if own(&row.folder) {
                put(&mut wanted, &row.folder, false);
            }
            put(&mut wanted, folder, true);
        }
    }
    wanted
}

/// The folders the labels of the provider decide; any other folder is the person's own.
pub const SYSTEM_FOLDERS: [&str; 5] = ["Inbox", "Archive", "Sent", "Trash", "Spam"];

/// In the order they are saved.
pub fn sorted(ids: impl IntoIterator<Item = String>) -> Vec<String> {
    let mut ids: Vec<String> = ids.into_iter().collect();
    ids.sort_unstable();
    ids.dedup();
    ids
}

fn put<T: PartialEq>(place: &mut T, value: T) -> bool {
    let differs = *place != value;
    if differs {
        *place = value;
    }
    differs
}

/// `account` goes by `to` from the beginning: by its folders again, by nothing, or by the identities after that. The walk of
/// its history starts over, with the choices of the person; its messages keep what they have.
pub fn go_back(account: &mut Account, to: Transport) {
    account.remote.leave_to(to);
    let HistoryProgress { unread_notice_shown, mark_read_before, .. } = account.history;
    account.history = HistoryProgress { unread_notice_shown, mark_read_before, ..Default::default() };
}

/// The person signs in to `account` in another way. An app password opens folders only: a mailbox that was not going by them
/// goes back there. The next sync after a Google sign-in can move it to the API.
pub fn sign_in_with(account: &mut Account, client_id: String) {
    account.oauth_client_id = client_id;
    if !account.has_google_login() && account.remote.transport != Transport::Folders {
        go_back(account, Transport::Folders);
    }
}

/// The number it had in a folder says nothing any more.
pub fn forget_place(row: &mut Email) {
    row.uid = None;
    row.remote_folder = None;
    row.remote_uid_validity = None;
    row.remote_locations.clear();
}

/// The provider no longer has this message. What the person kept of it here stays, as a message of the bin.
pub fn deleted(row: &mut Email, generation: u32) -> bool {
    if row.remote_deleted {
        return false;
    }
    row.remote_deleted = true;
    row.folder = "Trash".into();
    row.remote_labels.clear();
    row.remote_generation = generation;
    forget_place(row);
    true
}

/// Gmail's IMAP writes an identity in decimal digits and its API in hexadecimal ones: the same 64 bits, without
/// a sign. JavaScript's numbers do not hold them, so what leaves the engine is always this text.
pub fn identity_of(text: &str) -> Option<u64> {
    let digits = (1..=16).contains(&text.len()) && text.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'));
    digits.then(|| u64::from_str_radix(text, 16).ok()).flatten().filter(|id| *id != 0)
}
pub mod identity_text {
    use serde::{Deserialize, Deserializer, Serializer, de::Error};
    pub fn serialize<S: Serializer>(id: &u64, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.collect_str(&format_args!("{id:x}"))
    }
    pub fn deserialize<'de, D: Deserializer<'de>>(deserializer: D) -> Result<u64, D::Error> {
        let text = String::deserialize(deserializer)?;
        super::identity_of(&text).ok_or_else(|| D::Error::custom("not the identity of a message"))
    }
}
mod identity_texts {
    use super::{Deserialize, Serialize, identity_text};
    use serde::{Deserializer, Serializer};
    #[derive(Serialize, Deserialize)]
    #[serde(transparent)]
    struct Text(#[serde(with = "identity_text")] u64);
    pub fn serialize<S: Serializer>(ids: &[u64], serializer: S) -> Result<S::Ok, S::Error> {
        serializer.collect_seq(ids.iter().map(|id| Text(*id)))
    }
    pub fn deserialize<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Vec<u64>, D::Error> {
        Ok(Vec::<Text>::deserialize(deserializer)?.into_iter().map(|Text(id)| id).collect())
    }
}

/// How many rows have no verified identity and are still at the provider for all this device knows.
pub fn unverified(email: &Email) -> bool {
    email.remote_global_id.is_none() && !email.remote_deleted && !email.local_sent
}

#[cfg(test)]
mod tests {
    use super::*;
    fn sync() -> RemoteSync {
        let label = |id: &str, name: &str| RemoteLabel { id: id.into(), name: name.into() };
        RemoteSync {
            generation: 3,
            labels: vec![label("INBOX", "\\Inbox"), label("UNREAD", UNREAD), label("STARRED", "\\Starred"), label("DRAFT", "\\Draft"),
                label("SENT", "\\Sent"), label("TRASH", "\\Trash"), label("Label_1", "Clienti"), label("Label_2", "Fatture")],
            ..Default::default()
        }
    }
    fn state(labels: &[&str]) -> RemoteState {
        RemoteState { id: 9, thread: "9".into(), labels: sorted(labels.iter().map(|id| id.to_string())) }
    }
    fn row(labels: &[&str]) -> Email {
        let listed = Email { remote_global_id: Some(9), remote_labels: state(labels).labels, ..Default::default() };
        sync().row(listed).unwrap()
    }

    #[test]
    fn an_identity_goes_through_the_text_of_the_api_and_comes_back() {
        for (decimal, text) in [("18446744073709551615", "ffffffffffffffff"), ("1700000000000000001", "17979cfe362a0001"), ("1", "1")] {
            let id: u64 = decimal.parse().unwrap();
            assert_eq!(format!("{id:x}"), text);
            assert_eq!(identity_of(text), Some(id));
        }
        for wrong in ["", "0", "10000000000000000", "FF", "-1", "+1", "1g", " 1"] {
            assert_eq!(identity_of(wrong), None, "{wrong}");
        }
        let kept = RemoteSync { waiting: vec![Waiting { id: u64::MAX, arrived: true, known: false }], inventory: Inventory { apart: vec![u64::MAX], ..Default::default() }, ..sync() };
        let json = serde_json::to_string(&kept).unwrap();
        assert!(json.contains("\"ffffffffffffffff\"") && !json.contains("18446744073709551615"), "{json}");
        assert_eq!(serde_json::from_str::<RemoteSync>(&json).unwrap(), kept);
        assert_eq!(serde_json::from_str::<RemoteSync>("{}").unwrap(), RemoteSync::default());
    }

    #[test]
    fn labels_place_a_message_and_what_changed_here_since_stays() {
        let mut email = row(&["INBOX", "UNREAD", "Label_1"]);
        assert_eq!((email.folder.as_str(), email.read, &email.labels[..]), ("Inbox", false, &["Clienti".to_owned()][..]));
        email.labels.push("solo qui".into());
        email.uid = Some(4);
        assert!(sync().place(&mut email, &state(&["Label_2"]), None, false));
        assert_eq!((email.folder.as_str(), email.read, email.uid), ("Archive", true, None));
        assert_eq!(email.labels, ["solo qui", "Fatture"]);
        assert!(!sync().place(&mut email, &state(&["Label_2"]), None, false), "the same words change nothing");

        let seen = Email { read: false, ..email.clone() };
        sync().place(&mut email, &state(&["INBOX", "UNREAD"]), Some(&seen), false);
        assert_eq!((email.folder.as_str(), email.read), ("Inbox", true), "read here meanwhile");

        let mut waiting = row(&["INBOX"]);
        waiting.folder = "Archive".into();
        assert!(!sync().place(&mut waiting, &state(&["INBOX", "UNREAD"]), None, true));
        assert_eq!((waiting.folder.as_str(), waiting.read), ("Archive", true), "the action of the person has not left yet");
        assert_eq!(waiting.remote_labels, ["INBOX", "UNREAD"]);
        let mut labelled = row(&["INBOX", "Label_1"]);
        sync().place(&mut labelled, &state(&["INBOX", "Label_2"]), None, true);
        assert!(labelled.labels.is_empty(), "taken away at the provider: {:?}", labelled.labels);
        sync().place(&mut labelled, &state(&["INBOX", "Label_2"]), None, false);
        assert_eq!(labelled.labels, ["Fatture"]);

        let mut mine = row(&["INBOX"]);
        assert!(sync().place(&mut mine, &state(&["INBOX", "SENT"]), None, false), "Sent lists it too from now on");
        assert_eq!(mine.folder, "Inbox");
    }

    #[test]
    fn a_folder_of_the_person_holds_until_the_message_has_another_place() {
        let mut email = row(&["Label_1"]);
        email.folder = "Progetti".into();
        sync().place(&mut email, &state(&["Label_1", "STARRED"]), None, false);
        assert_eq!((email.folder.as_str(), email.starred), ("Progetti", true));
        sync().place(&mut email, &state(&["Label_1", "TRASH"]), None, false);
        assert_eq!(email.folder, "Trash");
    }

    #[test]
    fn a_new_name_reaches_the_rows_that_had_the_old_one() {
        let mut now = sync();
        now.labels.retain(|label| label.id != "Label_2");
        now.labels.iter_mut().find(|label| label.id == "Label_1").unwrap().name = "Clienti/2027".into();
        let before = sync();
        assert_eq!(now.renamed(&before).iter().map(|label| label.name.as_str()).collect::<Vec<_>>(), ["Clienti", "Fatture"]);
        let mut email = row(&["INBOX", "Label_1", "Label_2"]);
        email.labels.push("solo qui".into());
        assert!(now.rename(&before, &mut email) && !now.rename(&now.clone(), &mut email));
        assert_eq!((email.labels, email.remote_labels), (vec!["Clienti/2027".to_owned(), "solo qui".into()], vec!["INBOX".to_owned(), "Label_1".into()]));
    }

    #[test]
    fn commands_become_labels_and_only_what_is_missing_is_asked_for() {
        let command = |action: &str, value: Option<&str>| (action.to_owned(), value.map(str::to_owned));
        let ask = |email: &Email, commands: &[(String, Option<String>)]| sync().missing(Some(&email.remote_labels), &wanted(email, commands, true));
        let ids = |on: &[&str], off: &[&str]| (state(on).labels, state(off).labels);

        let email = row(&["INBOX", "UNREAD", "Label_1", "Label_2"]);
        assert_eq!(ask(&email, &[command("archive", None)]), ids(&[], &["INBOX"]), "no label of the person is touched");
        assert_eq!(ask(&email, &[command("markAsDone", None)]), ids(&[], &["INBOX", "UNREAD"]));
        assert_eq!(ask(&email, &[command("pin", None), command("markAsDone", None)]), ids(&[], &["INBOX", "UNREAD"]), "done takes the star away");
        assert_eq!(ask(&email, &[command("archive", None), command("moveToTrash", None)]), ids(&["TRASH"], &["INBOX"]), "the last move counts");
        assert_eq!(ask(&email, &[command("detachLabel", Some("clienti")), command("mute", None)]), ids(&[], &["Label_1"]));
        assert_eq!(ask(&email, &[command("moveToFolder", Some("Fatture"))]), ids(&[], &["INBOX"]), "it has that label already");
        assert!(wanted(&email, &[command("attachLabel", Some("Clienti")), command("snooze", Some("domani"))], false).is_empty(), "of this computer alone");

        let binned = row(&["TRASH", "Label_1"]);
        assert_eq!(ask(&binned, &[command("archive", None)]), ids(&[], &["TRASH"]));
        assert_eq!(ask(&binned, &[command("moveToFolder", Some("inbox"))]), ids(&["INBOX"], &["TRASH"]));
        let filed = Email { folder: "Clienti".into(), ..row(&["Label_1"]) };
        assert_eq!(ask(&filed, &[command("moveToFolder", Some("Fatture"))]), ids(&["Label_2"], &["Label_1"]));
        assert_eq!(sync().missing(None, &wanted(&email, &[command("markAsSeen", None)], true)), ids(&[], &["UNREAD"]), "nobody knows what it has");
    }

    #[test]
    fn a_message_that_waits_to_be_read_is_not_taken_for_a_known_one() {
        let mut remote = sync();
        remote.hold(7);
        assert!(remote.waiting[0].known);
        remote.wait_for(7, true);
        remote.hold(7);
        assert_eq!(remote.waiting, [Waiting { id: 7, arrived: true, known: false }]);
    }

    #[test]
    fn drafts_take_no_row_and_a_deleted_message_keeps_what_is_here() {
        assert_eq!(sync().row(Email { remote_labels: vec!["DRAFT".into()], ..Default::default() }), None);
        let mut email = Email { body: "testo".into(), pinned: true, ..row(&["INBOX"]) };
        assert!(deleted(&mut email, 3) && !deleted(&mut email, 3));
        assert_eq!((email.folder.as_str(), email.body.as_str(), email.pinned, email.remote_deleted), ("Trash", "testo", true, true));
    }

    #[test]
    fn changes_of_labels_apply_in_their_order_and_a_new_look_keeps_only_the_transport() {
        let on = |id: &str, on| (id.to_owned(), on);
        assert_eq!(RemoteSync::after(&["INBOX".into(), "UNREAD".into()], &[on("INBOX", false), on("Label_1", true)]), ["Label_1", "UNREAD"]);
        let mut again = RemoteSync { transport: Transport::Identities, cursor: "7".into(), waiting: vec![Waiting { id: 1, arrived: true, known: false }], ..sync() };
        again.begin("8".into(), Vec::new(), 5);
        assert_eq!((again.transport, again.generation, again.cursor.as_str(), again.waiting.len()), (Transport::Identities, 4, "8", 0));
    }
}
