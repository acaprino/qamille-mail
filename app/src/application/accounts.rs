use super::{
    AppError, AppResult, ServiceContext,
    ports::{GoogleGrant, GoogleIdentity, SecretStore, SettingsCredentials, account_key, provider_account_key},
};
use crate::domain::model::{Account, AccountKind, SignatureBinding, Store};
use crate::domain::remote_sync::Transport;
use crate::domain::storage::{AccountStoragePolicy, StorageLimit};
use std::sync::Arc;

/// What a removed mailbox was: enough for the synchronization to delete its item.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RemovedAccount {
    pub provider_id: String,
    pub email: String,
}

/// The committed mailbox list and credential revision can be displayed before the next full workspace snapshot.
#[derive(Debug, serde::Serialize)]
pub struct MailboxConnection {
    pub accounts: Vec<Account>,
    pub settings_credential_receipt: String,
    /// The mailbox just signed in, for the backend to sync it; with Google it may not be the address asked for.
    #[serde(skip)]
    pub account_id: u32,
}

/// What the person enters to connect a certified mailbox (PEC).
#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PecMailbox {
    pub name: String,
    pub email: String,
    /// Empty when the provider signs in with the address.
    #[serde(default)]
    pub username: String,
    pub password: String,
    pub imap_host: String,
    pub imap_port: u16,
    pub smtp_host: String,
    pub smtp_port: u16,
}

/// Holds off contact delivery while the vault and the mail repository detach the mailbox.
pub type MailboxRetirement = fn(u32, &mut dyn FnMut() -> AppResult<()>) -> AppResult<()>;

#[derive(Clone)]
pub struct AccountService {
    context: Arc<ServiceContext>,
    identity: Arc<dyn GoogleIdentity>,
    retire_mailbox: MailboxRetirement,
}
fn gmail_account<'a>(store: &'a Store, email: &str) -> Option<&'a Account> {
    store.accounts.iter().find(|old| old.resolved_provider_id() == "gmail" && old.email.eq_ignore_ascii_case(email.trim()))
}

impl AccountService {
    pub fn new(context: Arc<ServiceContext>, identity: Arc<dyn GoogleIdentity>) -> Self {
        Self { context, identity, retire_mailbox: |_, detach| detach() }
    }
    pub fn with_grant_cleanup(mut self, cleanup: MailboxRetirement) -> Self {
        self.retire_mailbox = cleanup;
        self
    }
    /// `login_hint` is the address the person expects to use; empty lets Google ask.
    pub fn connect_google(&self, login_hint: &str) -> AppResult<MailboxConnection> {
        // Before the browser opens: a sign-in whose token could not be saved is not started.
        self.context.secrets.check_writable()?;
        let store = self.context.read_shared()?;
        let secret = match self.context.secrets.settings_credentials(store.settings.settings_credential_receipt.as_deref()) {
            Ok((_, google)) => google,
            Err(error) if error.code == super::error::vault_codes::FOREIGN => String::new(),
            Err(error) => return Err(error),
        };
        let (client_id, secret) = self.identity.client_credentials(&store.settings.google_client_id, &secret)?;
        let grant = if gmail_account(&store, login_hint).is_some_and(|a| a.remote.keep_folders) {
            let grant = self.identity.reconnect_imap(&client_id, &secret, login_hint)?;
            if !grant.email.eq_ignore_ascii_case(login_hint.trim()) {
                return Err(AppError::validation("The Google sign-in used a different email; no credentials were changed"));
            }
            grant
        } else {
            self.identity.sign_in(&client_id, &secret, login_hint)?
        };
        let connection = self.connect(None, &grant.email, &grant.token, &client_id)?;
        // The mail's own token is saved with the account. The mailbox is connected even if these are not kept: the
        // calendar and the contacts then ask by themselves.
        if let Err(error) = (GoogleGrant { mail: false, ..grant }).keep(self.context.secrets.as_ref(), connection.account_id) {
            eprintln!("The calendar and contacts permissions were not saved: {error}");
        }
        Ok(connection)
    }
    /// Removes a mailbox from this computer: its credential in the vault, its messages and its
    /// drafts. The mail stays on the provider.
    pub fn remove_account(&self, id: u32) -> AppResult<RemovedAccount> {
        let store = self.context.read_shared()?;
        let account = store.account(id).cloned().ok_or_else(|| AppError::missing("Account"))?;
        let removed = RemovedAccount { provider_id: account.resolved_provider_id().to_string(), email: account.email.clone() };
        let primary = retirement_key(&account);
        let mut committed = false;
        let result = (self.retire_mailbox)(id, &mut || {
            self.context.update(|store| {
                let current = store.account(id).ok_or_else(|| AppError::missing("Account"))?;
                if !current.email.eq_ignore_ascii_case(&account.email) || current.resolved_provider_id() != account.resolved_provider_id() {
                    return Err(AppError::new("identity_changed", "Mailbox changed; refresh before removing it"));
                }
                // Validate the vault without changing it. Only a committed removal may delete keys.
                if !primary.is_empty() { self.context.secrets.get(&primary)?; }
                store.detach_mailbox(id, self.context.clock.now());
                store.settings.pending_mailbox_cleanup.insert(id, primary.clone());
                Ok(())
            })?;
            committed = true;
            self.clear_credentials(id)
        });
        if committed {
            self.settle_cleanup(id, result);
        } else {
            result?;
            return Err(AppError::storage("Mailbox retirement did not commit"));
        }
        Ok(removed)
    }

    fn clear_credentials(&self, id: u32) -> AppResult<()> {
        // Connecting a mailbox sets its credential under this same repository writer lock.
        self.context.repository.transaction(&mut |store| {
            clear_retired_credentials(store, id, self.context.secrets.as_ref())
        })
    }

    fn settle_cleanup(&self, id: u32, result: AppResult<()>) {
        let result = result.and_then(|()| self.context.update(|store| {
            store.settings.pending_mailbox_cleanup.remove(&id);
            Ok(())
        }));
        if let Err(error) = result {
            eprintln!("Mailbox {id} cleanup will resume after restart: {error}");
        }
    }

    pub fn retry_mailbox_cleanup(&self) -> AppResult<()> {
        let pending: Vec<_> = self.context.read_shared()?.settings.pending_mailbox_cleanup.keys().copied().collect();
        for id in pending {
            let result = (self.retire_mailbox)(id, &mut || self.clear_credentials(id));
            self.settle_cleanup(id, result);
        }
        Ok(())
    }
    /// Stops a Google sign-in that is still waiting for the browser.
    pub fn cancel_google(&self) {
        self.identity.cancel_sign_in();
    }
    /// The Google page a sign-in waits on, to open by hand when no browser window appeared.
    pub fn google_sign_in_page(&self) -> Option<String> {
        self.identity.sign_in_page()
    }
    pub fn connect_password(&self, name: &str, email: &str, password: &str) -> AppResult<MailboxConnection> {
        // Google shows an app password in four groups; the spaces are not part of it.
        let password: String = password.chars().filter(|c| !c.is_whitespace()).collect();
        self.connect(Some(name), email, &password, "")
    }
    /// Connects a certified mailbox, or gives new sign-in details to one already here, which keeps
    /// its messages.
    pub fn connect_pec(&self, mailbox: PecMailbox) -> AppResult<MailboxConnection> {
        self.context.secrets.check_writable()?;
        let email = mailbox.email.trim().to_lowercase();
        let username = Some(mailbox.username.trim()).filter(|user| !user.is_empty()).unwrap_or(&email).to_string();
        let name = Some(mailbox.name.trim()).filter(|name| !name.is_empty()).unwrap_or(&email).to_string();
        let (imap_host, smtp_host) = (mailbox.imap_host.trim().to_lowercase(), mailbox.smtp_host.trim().to_lowercase());
        let broken = |text: &str| text.is_empty() || text.contains(char::is_whitespace);
        if !email.contains('@') || broken(&email) || username.contains(['\r', '\n']) || mailbox.password.trim().is_empty() || mailbox.password.contains(['\r', '\n']) {
            return Err(AppError::validation("Enter an email address and valid sign-in details"));
        }
        if broken(&imap_host) || broken(&smtp_host) || mailbox.imap_port == 0 || mailbox.smtp_port == 0 {
            return Err(AppError::validation("Enter the incoming and outgoing servers of the provider"));
        }
        let same = |account: &Account| account.is_pec() && account.email.eq_ignore_ascii_case(&email);
        let mut account = Account {
            provider_id: crate::domain::pec::PROVIDER.into(),
            id: self.context.read_shared()?.accounts.iter().find(|a| same(a)).map_or(0, |a| a.id),
            name,
            email: email.clone(),
            username,
            password: mailbox.password.clone(),
            kind: AccountKind::Gmail,
            color: [65, 106, 219],
            imap_host,
            imap_port: mailbox.imap_port,
            smtp_host,
            smtp_port: mailbox.smtp_port,
            signature: SignatureBinding::MostRecent,
            fetch_count: 200,
            storage_policy: AccountStoragePolicy { limit: StorageLimit::Unlimited, keep_all_offline: true, include_spam_trash: true },
            ..Default::default()
        };
        account.search_index.enabled = false;
        self.context.mail.check_login(&account)?;
        account.password.clear();
        let mut changes = SettingsCredentials::new(None, None)?;
        let saved = self.context.update(|store| {
            let known = store.accounts.iter().position(|a| same(a));
            account.id = match known {
                Some(index) => store.accounts[index].id,
                None => store.allocate_mailbox_id().ok_or_else(|| AppError::storage("Mailbox identifiers exhausted"))?,
            };
            let account_id = account.id;
            changes.mailbox = Some((provider_account_key(crate::domain::pec::PROVIDER, account_id), mailbox.password.clone()));
            self.context.secrets.stage_settings_credentials(&changes)?;
            store.settings.settings_credential_receipt = Some(changes.receipt.clone());
            if let Some(index) = known {
                let old = &mut store.accounts[index];
                old.name = account.name;
                old.username = account.username;
                (old.imap_host, old.imap_port) = (account.imap_host, account.imap_port);
                (old.smtp_host, old.smtp_port) = (account.smtp_host, account.smtp_port);
            } else {
                store.accounts.push(account);
            }
            Ok(MailboxConnection {
                accounts: store.accounts.clone(),
                settings_credential_receipt: changes.receipt.clone(),
                account_id,
            })
        });
        self.context.settle_settings_credentials(&changes, saved.is_ok());
        saved
    }
    /// `name` is what the person typed; `None` (Google sign-in) names a new account after its address
    /// and leaves the name of an account that is already there alone.
    fn connect(&self, name: Option<&str>, email: &str, password: &str, client_id: &str) -> AppResult<MailboxConnection> {
        self.context.secrets.check_writable()?;
        let rename = name.is_some();
        let name = name.unwrap_or(email).trim().to_string();
        let email = email.trim().to_lowercase();
        if !email.contains('@') || email.contains([' ', '\r', '\n']) || password.trim().is_empty() {
            return Err(AppError::validation(
                "Enter an email address and valid sign-in details",
            ));
        }
        let mut account = Account {
            provider_id: "gmail".into(),
            name,
            email: email.clone(),
            username: email.clone(),
            password: password.into(),
            oauth_client_id: client_id.into(),
            kind: AccountKind::Gmail,
            color: [65, 106, 219],
            signature: SignatureBinding::MostRecent,
            fetch_count: 200,
            ..Default::default()
        };
        if account.has_google_login() {
            let store = self.context.read_shared()?;
            if !gmail_account(&store, &email).is_some_and(|a| a.remote.keep_folders) {
                account.remote.transport = Transport::Identities;
            }
        }
        self.context.mail.configure(&mut account)?;
        self.context.mail.check_login(&account)?;
        account.password.clear();
        let mut changes = SettingsCredentials::new(None, None)?;
        changes.mailbox = Some((account_key(&email), password.to_owned()));
        let saved = self.context.update(|store| {
            if account.has_google_login() && let Some(old) = gmail_account(store, &email) {
                if account.by_identity() == old.remote.keep_folders {
                    return Err(AppError::new("mailbox_moved", "The connection of this account changed meanwhile. Sync again."));
                }
                // Never replace a working password or IMAP grant while an outstanding send prevents migration.
                if account.by_identity() && old.transport() == Transport::Folders {
                    super::mail::check_transfer(store, old.id)?;
                }
            }
            self.context.secrets.stage_settings_credentials(&changes)?;
            store.settings.settings_credential_receipt = Some(changes.receipt.clone());
            let account_id = if let Some(old) = store.accounts.iter_mut().find(|a| {
                a.email.eq_ignore_ascii_case(&email) && a.resolved_provider_id() == account.resolved_provider_id()
            }) {
                crate::domain::remote_sync::sign_in_with(old, account.oauth_client_id);
                old.provider_id = "gmail".into();
                if rename {
                    old.name = account.name;
                }
                old.id
            } else {
                account.id = store.allocate_mailbox_id().ok_or_else(|| AppError::storage("Mailbox identifiers exhausted"))?;
                let id = account.id;
                store.accounts.push(account);
                id
            };
            Ok(MailboxConnection {
                accounts: store.accounts.clone(),
                settings_credential_receipt: changes.receipt.clone(),
                account_id,
            })
        });
        self.context.settle_settings_credentials(&changes, saved.is_ok());
        saved
    }
}

pub(crate) fn retirement_key(account: &Account) -> String {
    if !account.is_real() { String::new() } else { super::sync::credential_key(account) }
}

pub(crate) fn clear_retired_credentials(store: &Store, id: u32, secrets: &dyn SecretStore) -> AppResult<()> {
    let Some(primary) = store.settings.pending_mailbox_cleanup.get(&id) else { return Ok(()); };
    if store.account(id).is_some() { return Err(AppError::storage("Pending cleanup belongs to an active mailbox")); }
    if primary.is_empty() { return Ok(()); }
    // The real vault accepts remove as a no-op while locked. Leave the journal for a retry.
    secrets.get(primary)?;
    for key in [format!("calendar:{id}"), format!("contacts:{id}")] {
        secrets.remove(&key)?;
    }
    if !store.accounts.iter().any(|account| super::sync::credential_key(account) == *primary) {
        secrets.remove(primary)?;
        if let Some(email) = primary.strip_prefix("gmail:") { super::sync::forget_access_hook(email); }
    }
    Ok(())
}
