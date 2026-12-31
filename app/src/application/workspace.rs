use super::{
    AppError, AppResult, ServiceContext,
    ports::{AI_KEY, GOOGLE_SECRET, SettingsCredentials},
};
use crate::domain::{
    conversation::View,
    glance::{Glance, mark},
    model::{Account, Draft, Event, Meeting, SenderAlias, Settings, Signature, SignatureBinding},
    saved_search::{GRAMMAR, NEWER, SavedSearch},
};
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, sync::{Arc, Mutex}};

static SETTINGS_WRITE: Mutex<()> = Mutex::new(());

pub type RegionalSnapshot = super::ports::RegionalSettings;

#[derive(Serialize)]
pub struct WorkspaceSnapshot {
    pub regional: RegionalSnapshot,
    pub undo_actions: Vec<crate::domain::undo::UndoAction>,
    pub accounts: Vec<Account>,
    pub counts: BTreeMap<String, usize>,
    pub labels: Vec<String>,
    pub settings: Settings,
    pub has_ai_key: bool,
    pub has_google_secret: bool,
    pub signatures: Vec<Signature>,
    pub saved_searches: Vec<SavedSearchEntry>,
    pub drafts: Vec<Draft>,
    /// A sign-in set the credentials of another Windows user or computer aside in this folder of
    /// the data folder; the interface tells the person once (`vault_dismiss_set_aside`).
    pub credentials_set_aside: Option<String>,
}
/// A kept search, and why it cannot run now (`SavedSearch::problem`).
#[derive(Serialize)]
pub struct SavedSearchEntry {
    #[serde(flatten)]
    pub search: SavedSearch,
    pub problem: Option<String>,
}
#[derive(Deserialize)]
pub struct SettingsUpdate {
    pub settings: Settings,
    pub ai_key: Option<String>,
    pub google_client_secret: Option<String>,
}

#[derive(Deserialize, Default)]
pub struct SenderSettings {
    pub signature: SignatureBinding,
    pub signature_after_quote: bool,
    pub aliases: Vec<SenderAlias>,
}

fn validate_alias(alias: &mut SenderAlias) -> AppResult<()> {
    if alias.email.chars().any(char::is_control) || alias.name.chars().any(char::is_control) {
        return Err(AppError::validation("Check the sender address and name"));
    }
    alias.email = alias.email.trim().to_owned();
    alias.name = alias.name.trim().to_owned();
    if alias.email.parse::<lettre::Address>().is_err() || alias.email.contains(char::is_whitespace) {
        return Err(AppError::validation("Check the sender address and name"));
    }
    Ok(())
}

/// A message the Inbox counter counts: in the Inbox list and unread. The one rule of the sidebar's
/// counter and of the taskbar's (`snapshot`, `inbox_unread`).
fn counts_as_inbox_unread(e: &Glance, now: i64) -> bool {
    !e.has(mark::READ) && View::Inbox.shows(e, now)
}

#[derive(Clone)]
pub struct WorkspaceService {
    context: Arc<ServiceContext>,
}
impl WorkspaceService {
    pub fn new(context: Arc<ServiceContext>) -> Self {
        Self { context }
    }
    pub fn snapshot(&self) -> AppResult<WorkspaceSnapshot> {
        let store = crate::domain::undo::project_shared(self.context.read_shared()?);
        let now = self.context.clock.now();
        // One pass over the mail for every folder count.
        let mut counts: BTreeMap<String, usize> = ["Inbox", "Tasks", "Snoozed", "Waiting", "Sent", "Archive", "Trash"]
            .into_iter()
            .map(|folder| (folder.to_string(), 0))
            .collect();
        let mut add = |folder: &str| *counts.get_mut(folder).expect("known folder") += 1;
        store.emails.glances(None, |e| {
            match e.folder {
                "Inbox" if counts_as_inbox_unread(e, now) => add("Inbox"),
                folder @ ("Archive" | "Trash") => add(folder),
                _ => {}
            }
            let views = [("Tasks", View::Tasks), ("Snoozed", View::Snoozed), ("Waiting", View::Waiting), ("Sent", View::Folder("Sent"))];
            for (name, view) in views {
                if view.shows(e, now) {
                    add(name);
                }
            }
        })?;
        counts.insert("Drafts".into(), store.drafts.len());
        // Credentials that do not open here (a data folder from another Windows user or computer)
        // must not hide the mail and settings: those keys are simply not usable.
        let has_ai_key = self.context.secrets.get(AI_KEY).is_ok_and(|key| !key.is_empty());
        let has_google_secret = self.context.secrets.get(GOOGLE_SECRET).is_ok_and(|secret| !secret.is_empty());
        // A rule's actions are shown with the rule, never as ones the person can undo or dismiss.
        let rules = crate::domain::message_rule::rows(&store);
        let regional = self.context.clock.regional(&store.settings);
        let saved_searches = store.saved_searches.iter().map(|search| SavedSearchEntry {
            problem: search.problem(&store, now, &regional.time_zone, &regional.locale),
            search: search.clone(),
        }).collect();
        Ok(WorkspaceSnapshot {
            regional,
            saved_searches,
            labels: store.all_labels(),
            undo_actions: store.undo_actions.iter().filter(|action| !rules.contains(&action.id)).cloned().collect(),
            accounts: store.accounts.clone(),
            counts,
            settings: store.settings.clone(),
            has_ai_key,
            has_google_secret,
            signatures: store.signatures.clone(),
            drafts: store.drafts.clone(),
            credentials_set_aside: self.context.secrets.set_aside_notice(),
        })
    }
    /// The unread mail of the Inbox, the number of `counts["Inbox"]` of `snapshot` (the sidebar's): the
    /// taskbar overlay and the tray tooltip show it (desktop `taskbar.rs`). Same store view, same rule.
    pub fn inbox_unread(&self) -> AppResult<usize> {
        let store = crate::domain::undo::project_shared(self.context.read_shared()?);
        let now = self.context.clock.now();
        let mut unread = 0;
        store.emails.glances(None, |e| unread += usize::from(counts_as_inbox_unread(e, now)))?;
        Ok(unread)
    }
    /// The accounts whose indexing is under way (`IndexProgress::in_progress`): the taskbar's progress
    /// bar follows only these, so an account that failed, was switched off or removed below 100 %
    /// takes its bar away.
    pub fn indexing_accounts(&self) -> AppResult<Vec<u32>> {
        let store = self.context.read_shared()?;
        Ok(store.accounts.iter().filter(|a| a.search_index.in_progress()).map(|a| a.id).collect())
    }
    pub fn save_settings(&self, mut update: SettingsUpdate) -> AppResult<Option<String>> {
        if !update.settings.time_zone.is_empty() && update.settings.time_zone.parse::<chrono_tz::Tz>().is_err() {
            return Err(AppError::validation("Choose a recognized IANA time zone"));
        }
        if !update.settings.locale.is_empty() && !crate::domain::regional::valid_locale(&update.settings.locale) {
            return Err(AppError::validation("Choose a valid regional format"));
        }
        if !(5..=30).contains(&update.settings.undo_seconds) {
            return Err(AppError::validation(
                "Undo time must be between 5 and 30 seconds",
            ));
        }
        if !crate::domain::reminders::valid_lead(update.settings.reminder_lead_minutes) {
            return Err(AppError::validation(
                "Choose a meeting reminder time of 1, 2, 5 or 10 minutes",
            ));
        }
        {
            use crate::domain::meeting::{
                canonical_engine, valid_remote_model_name, valid_transcription_language, ENGINE_COMPUTE,
                ENGINE_EXTERNAL, LOCAL_SPEECH_MODELS,
            };
            // A window opened before the update may still send the old names.
            update.settings.meeting_engine = canonical_engine(&update.settings.meeting_engine).to_owned();
            let settings = &update.settings;
            if settings.meeting_engine != ENGINE_COMPUTE && settings.meeting_engine != ENGINE_EXTERNAL {
                return Err(AppError::validation(
                    "Scegli se trascrivere con il server di calcolo o con un servizio esterno compatibile OpenAI.",
                ));
            }
            if !valid_transcription_language(&settings.meeting_language) {
                return Err(AppError::validation("Lingua di trascrizione non valida."));
            }
            if !LOCAL_SPEECH_MODELS.contains(&settings.meeting_model.as_str()) {
                return Err(AppError::validation("Modello di trascrizione non supportato."));
            }
            if !valid_remote_model_name(&settings.meeting_remote_model) {
                return Err(AppError::validation("Nome del modello remoto non valido."));
            }
        }
        if update.settings.user_name.trim().is_empty() {
            return Err(AppError::validation("Enter your name"));
        }
        let _settings_write = SETTINGS_WRITE.lock().map_err(|_| AppError::storage("Settings could not be saved"))?;
        let mut credentials = None;
        let saved = self.context.update(|store| {
            if update.settings.settings_credential_receipt != store.settings.settings_credential_receipt {
                return Err(AppError::new("settings_changed", "The provider settings changed. Retry with the updated configuration."));
            }
            if update.ai_key.is_none() && (store.settings.ai_provider != update.settings.ai_provider
                || store.settings.ai_base_url.trim() != update.settings.ai_base_url.trim()) {
                update.ai_key = Some(String::new());
            }
            if update.ai_key.is_some() || update.google_client_secret.is_some() {
                credentials = Some(SettingsCredentials::new(update.ai_key.take(), update.google_client_secret.take())?);
            }
            if let Some(changes) = &credentials {
                self.context.secrets.stage_settings_credentials(changes)?;
            }
            // The link to the server is changed only by its own commands: a settings page
            // opened before a sign-in must not take it back.
            let mut settings = update.settings.clone();
            settings.compute_mode = store.settings.compute_mode;
            settings.compute_consented_urls = store.settings.compute_consented_urls.clone();
            settings.onboarding_done = store.settings.onboarding_done;
            settings.compute_ca_pem = store.settings.compute_ca_pem.clone();
            settings.compute_ca_url = store.settings.compute_ca_url.clone();
            settings.llm_consent = store.settings.llm_consent.clone();
            settings.mailbox_sync = store.settings.mailbox_sync;
            settings.mailbox_sync_consent = store.settings.mailbox_sync_consent.clone();
            settings.mailbox_sync_disabled = store.settings.mailbox_sync_disabled.clone();
            settings.mailbox_id_high_water = store.settings.mailbox_id_high_water;
            settings.pending_mailbox_cleanup = store.settings.pending_mailbox_cleanup.clone();
            settings.settings_credential_receipt = credentials.as_ref().map(|changes| changes.receipt.clone())
                .or_else(|| store.settings.settings_credential_receipt.clone());
            let receipt = settings.settings_credential_receipt.clone();
            store.settings = settings;
            Ok(receipt)
        });
        if let Some(changes) = credentials {
            self.context.settle_settings_credentials(&changes, saved.is_ok());
        }
        // Cache reconciliation has its own background maintenance loop and error reporting.
        saved
    }
    pub fn events(&self) -> AppResult<Vec<Event>> {
        let mut events = self.context.read_shared()?.events.clone();
        events.sort_by_key(|e| e.start);
        Ok(events)
    }
    pub fn save_event(&self, mut event: Event) -> AppResult<Event> {
        if event.title.trim().is_empty() || event.end <= event.start {
            return Err(AppError::validation(
                "Enter a title and an end time after the start",
            ));
        }
        if let Some(url) = &event.meeting_link {
            if !url.starts_with("https://") {
                return Err(AppError::validation(
                    "Meeting links must start with https://",
                ));
            }
        }
        self.context.update(|store| {
            if event.id == 0 {
                event.id = store.new_id();
                store.events.push(event.clone());
            } else {
                *store
                    .events
                    .iter_mut()
                    .find(|e| e.id == event.id)
                    .ok_or_else(|| AppError::missing("Event"))? = event.clone();
            }
            Ok(event)
        })
    }
    pub fn delete_event(&self, id: u64) -> AppResult<()> {
        self.context.update(|s| {
            s.events.retain(|e| e.id != id);
            Ok(())
        })
    }
    pub fn meetings(&self) -> AppResult<Vec<Meeting>> {
        Ok(self.context.read_shared()?.meetings.clone())
    }
    pub fn save_meeting_notes(&self, id: u64, notes: String) -> AppResult<()> {
        self.context.update(|s| {
            s.meetings
                .iter_mut()
                .find(|m| m.id == id)
                .ok_or_else(|| AppError::missing("Meeting"))?
                .notes = notes;
            Ok(())
        })
    }
    pub fn import_sender_aliases(&self, account_id: u32) -> AppResult<usize> {
        let account = self.context.account(self.context.read_shared()?.as_ref(), account_id)?;
        let mut imported = self.context.mail.list_sender_aliases(&account)?;
        for alias in &mut imported {
            validate_alias(alias)?;
        }
        // Merge against the latest preferences, including edits made while Gmail was responding.
        self.context.update(|store| {
            let current = store.accounts.iter_mut()
                .find(|a| a.id == account_id && a.email.eq_ignore_ascii_case(&account.email))
                .ok_or_else(|| AppError::missing("Account"))?;
            let before = current.aliases.len();
            for alias in imported {
                if !current.email.eq_ignore_ascii_case(&alias.email) && current.alias(&alias.email).is_none() {
                    current.aliases.push(alias);
                }
            }
            Ok(current.aliases.len() - before)
        })
    }

    /// The addresses these settings add to a mailbox signed in with Google. An app password does not open Gmail's list: the page says so beside the field.
    fn to_confirm(&self, account_id: u32, settings: &SenderSettings) -> AppResult<Vec<String>> {
        let store = self.context.read_shared()?;
        let account = store.account(account_id).ok_or_else(|| AppError::missing("Account"))?;
        if account.oauth_client_id.is_empty() {
            return Ok(Vec::new());
        }
        Ok(settings.aliases.iter().map(|alias| alias.email.trim())
            .filter(|email| !account.email.eq_ignore_ascii_case(email) && account.alias(email).is_none())
            .map(str::to_owned).collect())
    }

    /// Whether these settings add a sender that Gmail has to confirm: the save then belongs to the account's worker (ADR-0007, INV-003).
    pub fn asks_gmail(&self, account_id: u32, settings: &SenderSettings) -> AppResult<bool> {
        Ok(!self.to_confirm(account_id, settings)?.is_empty())
    }

    pub fn save_sender_settings(&self, account_id: u32, expected: SenderSettings, mut settings: SenderSettings) -> AppResult<()> {
        for alias in &mut settings.aliases {
            validate_alias(alias)?;
        }
        let added = self.to_confirm(account_id, &settings)?;
        if !added.is_empty() {
            let account = self.context.account(self.context.read_shared()?.as_ref(), account_id)?;
            // Before the transaction, which no network call may hold open (ADR-0007, INV-001).
            let verified = self.context.mail.list_sender_aliases(&account)?;
            if let Some(email) = added.iter().find(|email| !verified.iter().any(|alias| alias.email.eq_ignore_ascii_case(email))) {
                return Err(AppError::validation(format!("Gmail has not verified {email}: recipients would see your main address. Add it in Gmail on the web (Settings, Accounts and Import, Send mail as), confirm it from the message Gmail sends there, then save again.")));
            }
        }
        self.context.update(|store| {
            let account = store.account(account_id).ok_or_else(|| AppError::missing("Account"))?;
            if account.signature != expected.signature || account.signature_after_quote != expected.signature_after_quote
                || account.aliases != expected.aliases
            {
                return Err(AppError::new("conflict", "Sender settings changed. Review the addresses and save again."));
            }
            let mut addresses = std::collections::HashSet::from([account.email.to_ascii_lowercase()]);
            for alias in &settings.aliases {
                if !addresses.insert(alias.email.to_ascii_lowercase()) {
                    return Err(AppError::validation("This sender address is already listed"));
                }
            }
            let primary = match settings.signature {
                SignatureBinding::Id(id) => Some(id),
                _ => None,
            };
            if primary.into_iter().chain(settings.aliases.iter().filter_map(|a| a.signature_id))
                .any(|id| store.signature(id).is_none())
            {
                return Err(AppError::missing("Signature"));
            }
            if store.drafts.iter().filter(|d| d.account_id == account_id)
                .filter_map(|d| d.from_alias.as_deref())
                .any(|email| account.alias(email).is_some() && !addresses.contains(&email.to_ascii_lowercase()))
            {
                return Err(AppError::validation("Change the sender of drafts using this alias before removing it"));
            }
            let account = store.accounts.iter_mut().find(|a| a.id == account_id)
                .ok_or_else(|| AppError::missing("Account"))?;
            account.signature = settings.signature;
            account.signature_after_quote = settings.signature_after_quote;
            account.aliases = settings.aliases;
            Ok(())
        })
    }

    pub fn save_signature(&self, mut signature: Signature) -> AppResult<Signature> {
        signature.name = signature.name.trim().to_owned();
        if signature.name.trim().is_empty() {
            return Err(AppError::validation("Enter a signature name"));
        }
        self.context.update(|store| {
            signature.modified = self.context.clock.now();
            if signature.id == 0 {
                signature.id = store.new_signature_id();
                store.signatures.push(signature.clone());
            } else {
                let old = store.signature_mut(signature.id).ok_or_else(|| AppError::missing("Signature"))?;
                signature.modified = signature.modified.max(old.modified + 1);
                *old = signature.clone();
            }
            Ok(signature)
        })
    }
    pub fn delete_signature(&self, id: u64) -> AppResult<()> {
        self.context.update(|s| {
            if s.signature(id).is_none() {
                return Err(AppError::missing("Signature"));
            }
            s.remove_signature(id);
            Ok(())
        })
    }

    /// Keeps a new search (`id` 0) or a change of one. Only a search that can run is kept.
    pub fn save_search(&self, mut search: SavedSearch) -> AppResult<SavedSearch> {
        search.name = search.name.trim().to_owned();
        search.query = search.query.trim().to_owned();
        search.grammar = GRAMMAR;
        if search.name.is_empty() {
            return Err(AppError::validation("Enter a name for the search"));
        }
        if search.query.is_empty() && search.period.is_empty() {
            return Err(AppError::validation("Enter a word or a filter value"));
        }
        self.context.update(|store| {
            let regional = self.context.clock.regional(&store.settings);
            if let Some(problem) = search.problem(store, self.context.clock.now(), &regional.time_zone, &regional.locale) {
                return Err(AppError::validation(problem));
            }
            let name = search.name.to_lowercase();
            if store.saved_searches.iter().any(|other| other.id != search.id && other.name.to_lowercase() == name) {
                return Err(AppError::validation("Another saved search has this name"));
            }
            if search.id == 0 {
                search.id = store.new_id();
                search.revision = 1;
                store.saved_searches.push(search.clone());
            } else {
                let kept = store.saved_searches.iter_mut().find(|kept| kept.id == search.id)
                    .ok_or_else(|| AppError::missing("Saved search"))?;
                if kept.revision != search.revision {
                    return Err(searches_changed());
                }
                if kept.grammar > GRAMMAR {
                    return Err(AppError::validation(NEWER));
                }
                search.revision += 1;
                *kept = search.clone();
            }
            Ok(search)
        })
    }
    /// The messages it found are not touched.
    pub fn delete_search(&self, id: u64, revision: u64) -> AppResult<()> {
        self.context.update(|store| {
            let at = store.saved_searches.iter().position(|kept| kept.id == id)
                .ok_or_else(|| AppError::missing("Saved search"))?;
            if store.saved_searches[at].revision != revision {
                return Err(searches_changed());
            }
            store.saved_searches.remove(at);
            Ok(())
        })
    }
    /// `ids`: every kept search, in the new order.
    pub fn order_searches(&self, ids: Vec<u64>) -> AppResult<()> {
        self.context.update(|store| {
            let place = |search: &SavedSearch| ids.iter().position(|id| *id == search.id);
            if ids.len() != store.saved_searches.len() || store.saved_searches.iter().any(|search| place(search).is_none()) {
                return Err(searches_changed());
            }
            store.saved_searches.sort_by_key(place);
            Ok(())
        })
    }
}

fn searches_changed() -> AppError {
    AppError::new("revision_conflict", "The saved searches changed elsewhere. Reload them and try again.")
}
