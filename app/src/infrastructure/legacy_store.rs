//! Compatibility entry points for the native UI and CLI.
use crate::application::{AppError, AppResult, ports::{SecretStore, SettingsCredentials}};
use crate::domain::model::{Account, AccountKind, AiProvider, Store};
use std::path::PathBuf;

impl Store {
    /// Brings in the workspace of the same copy installed before the rebranding.
    ///
    /// The data lives next to the executable, and the app's folder took the new name
    /// (`…\Sparklone` and `…\Qemille` became `…\Qamille`, `Qemille-Professional` became
    /// `Qamille-Professional`): without this the updated app would open empty. Runs once
    /// at startup, before anything reads the data folder. Returns the folder moved.
    pub fn adopt_previous_install() -> Option<PathBuf> {
        let explicit = ["QAMILLE_DATA", "QEMILLE_DATA", "SPARKLONE_DATA"]
            .iter()
            .any(|name| std::env::var_os(name).is_some_and(|v| !v.is_empty()));
        if explicit {
            return None;
        }
        let exe = std::env::current_exe().ok()?;
        adopt_previous_install_at(exe.parent()?)
    }

    pub fn data_dir() -> PathBuf {
        // QEMILLE_DATA and SPARKLONE_DATA: names used before the rebrandings, still set
        // by assistant integrations installed with older versions.
        let base = ["QAMILLE_DATA", "QEMILLE_DATA", "SPARKLONE_DATA"]
            .iter()
            .find_map(|name| std::env::var_os(name).filter(|path| !path.is_empty()))
            .map(PathBuf::from)
            .unwrap_or_else(|| {
                std::env::current_exe()
                    .expect("The executable location is required for portable storage")
                    .parent()
                    .expect("The executable must have a parent directory")
                    .join("data")
            });
        // Backend files and browser profiles must share the same path base.
        let base = std::path::absolute(base)
            .expect("The workspace location is required for portable storage");
        let _ = std::fs::create_dir_all(&base);
        base
    }
    pub fn path() -> PathBuf {
        Self::data_dir().join("store.json")
    }
    pub fn load_or_default() -> crate::application::AppResult<Store> {
        let data_dir = Self::data_dir();
        let mut store = if !super::store_migration::sqlite_active(&data_dir)? && !Self::path().try_exists()? {
            Store::default()
        } else {
            super::store_migration::read_active_store(&data_dir)?
        };
        store.load_secrets();
        store.adopt_old_signature();
        Ok(store)
    }
    pub(crate) fn load_secrets(&mut self) {
        (self.settings.ai_key, self.settings.google_client_secret) =
            crate::secret::settings_credentials(self.settings.settings_credential_receipt.as_deref()).unwrap_or_default();
        for a in &mut self.accounts {
            if a.kind == AccountKind::Gmail {
                a.password = crate::secret::get(&crate::secret::account_key(&a.email));
            }
        }
    }
    pub fn save(&self) -> std::io::Result<()> {
        self.save_snapshot(None).map_err(std::io::Error::other)
    }

    pub(crate) fn save_snapshot(&self, retirement: Option<&Account>) -> AppResult<()> {
        Self::with_persisted_store(&mut |current| self.replace_snapshot(current, retirement))
    }

    pub(crate) fn save_signed_in(&mut self, account: &Account) -> AppResult<()> {
        let mut changes = SettingsCredentials::new(None, None)?;
        changes.mailbox = Some((super::secret::account_key(&account.email), account.password.clone()));
        self.commit_credentials(changes, |snapshot, current| snapshot.replace_snapshot(current, None))
    }

    pub(crate) fn save_ai_settings(&mut self, provider: AiProvider, address: String, key: String) -> AppResult<()> {
        let changes = SettingsCredentials::new(Some(key), None)?;
        self.commit_credentials(changes, |_, current| {
            current.settings.ai_provider = provider;
            current.settings.ai_base_url.clone_from(&address);
            Ok(())
        })?;
        self.settings.ai_provider = provider;
        self.settings.ai_base_url = address;
        Ok(())
    }

    pub(crate) fn save_google_secret(&mut self, secret: String) -> AppResult<()> {
        let changes = SettingsCredentials::new(None, Some(secret))?;
        self.commit_credentials(changes, |snapshot, current| {
            current.settings.google_client_id.clone_from(&snapshot.settings.google_client_id);
            Ok(())
        })
    }

    fn check_receipt(&self, current: &Store) -> AppResult<()> {
        if current.settings.settings_credential_receipt != self.settings.settings_credential_receipt {
            return Err(AppError::new("settings_changed", super::secret::SETTINGS_CHANGED));
        }
        Ok(())
    }

    fn commit_credentials(&mut self, mut changes: SettingsCredentials, change: impl Fn(&Self, &mut Store) -> AppResult<()>) -> AppResult<()> {
        let vault = super::gateways::KeyringSecrets;
        let saved = Self::with_persisted_store(&mut |current| {
            self.check_receipt(current)?;
            change(self, current)?;
            vault.stage_settings_credentials(&changes)?;
            current.settings.settings_credential_receipt = Some(changes.receipt.clone());
            Ok(())
        });
        if let Err(error) = vault.settle_settings_credentials(&changes.receipt, saved.is_ok()) {
            eprintln!("Credential finalization will retry: {}", error.code);
        }
        saved?;
        self.settings.settings_credential_receipt = Some(changes.receipt.clone());
        if let Some(key) = changes.ai_key.take() { self.settings.ai_key = key; }
        if let Some(secret) = changes.google_client_secret.take() { self.settings.google_client_secret = secret; }
        Ok(())
    }

    fn replace_snapshot(&self, current: &mut Store, retirement: Option<&Account>) -> AppResult<()> {
        self.check_receipt(current)?;
        // Another process can detach a mailbox while this whole-store editor is open.
        // Never restore a retired number or replace its owner's address from a stale copy.
        let watermark = current.settings.mailbox_id_high_water;
        for mailbox in &self.accounts {
            let conflict = match current.account(mailbox.id) {
                Some(other) => !other.email.eq_ignore_ascii_case(&mailbox.email)
                    || other.resolved_provider_id() != mailbox.resolved_provider_id(),
                None => watermark.is_some_and(|last| mailbox.id <= last),
            };
            if conflict {
                return Err(crate::application::AppError::new("identity_changed", "Mailboxes changed in another process; reload before saving"));
            }
        }
        if let Some(account) = retirement {
            let original = current.account(account.id).ok_or_else(|| crate::application::AppError::missing("Account"))?;
            if !original.email.eq_ignore_ascii_case(&account.email) || original.resolved_provider_id() != account.resolved_provider_id() {
                return Err(crate::application::AppError::new("identity_changed", "Mailbox changed; reload before removing it"));
            }
        }
        let mut persisted = std::mem::replace(current, self.clone()).settings;
        if let Some(account) = retirement {
            persisted.pending_mailbox_cleanup.insert(account.id, crate::application::accounts::retirement_key(account));
        }
        let settings = &mut current.settings;
        settings.pending_mailbox_cleanup = persisted.pending_mailbox_cleanup;
        settings.mailbox_id_high_water = settings.mailbox_id_high_water.max(watermark);
        // Only the server and sync commands can give consent or share a mailbox.
        settings.mailbox_sync = persisted.mailbox_sync;
        settings.mailbox_sync_consent = persisted.mailbox_sync_consent;
        settings.mailbox_sync_disabled = persisted.mailbox_sync_disabled;
        settings.compute_mode = persisted.compute_mode;
        settings.compute_consented_urls = persisted.compute_consented_urls;
        settings.compute_ca_pem = persisted.compute_ca_pem;
        settings.compute_ca_url = persisted.compute_ca_url;
        settings.llm_consent = persisted.llm_consent;
        settings.onboarding_done = persisted.onboarding_done;
        Ok(())
    }

    pub(crate) fn with_persisted_store(operation: &mut dyn FnMut(&mut Store) -> crate::application::AppResult<()>) -> crate::application::AppResult<()> {
        use crate::application::ports::StoreRepository;
        let data_dir = Self::data_dir();
        if super::store_migration::sqlite_active(&data_dir)? {
            let repository = super::store_migration::active_repository(&data_dir)?;
            return repository.transaction(operation);
        }
        super::repository::JsonStoreRepository::new(Self::path()).transaction(operation)
    }
    pub fn mtime() -> Option<std::time::SystemTime> {
        std::fs::metadata(Self::path()).and_then(|m| m.modified()).ok()
    }
}

/// [`Store::adopt_previous_install`] for the app in `app_dir`.
pub fn adopt_previous_install_at(app_dir: &std::path::Path) -> Option<PathBuf> {
    let name = app_dir.file_name()?.to_str()?;
    let at = name.to_ascii_lowercase().find("qamille")?;
    let target = app_dir.join("data");
    // A workspace already in use is never replaced.
    if std::fs::read_dir(&target).is_ok_and(|mut entries| entries.next().is_some()) {
        return None;
    }
    // Most recent name first: Sparklone became Qemille, Qemille became Qamille.
    let (old_brand, old_dir) = ["Qemille", "Sparklone"].into_iter().find_map(|brand| {
        let old_dir = app_dir.parent()?.join(format!("{}{brand}{}", &name[..at], &name[at + "qamille".len()..]));
        old_dir.join("data").is_dir().then_some((brand, old_dir))
    })?;
    if target.exists() {
        std::fs::remove_dir(&target).ok()?;
    }
    // One rename on the same disk: all or nothing. If the old app is still open its
    // files are locked, the rename fails and the next start tries again.
    std::fs::rename(old_dir.join("data"), &target).ok()?;
    let _ = std::fs::write(
        old_dir.join("DATA-MOVED-TO-QAMILLE.txt"),
        format!(
            "{old_brand} is now called Qamille. This folder's data was moved to:
{}

Open Qamille from there; this folder can be removed.
",
            target.display()
        ),
    );
    Some(target)
}

#[cfg(test)]
mod tests {
    use super::adopt_previous_install_at;
    use std::fs;

    fn root(name: &str) -> std::path::PathBuf {
        let root = std::env::temp_dir().join(format!("qamille-adopt-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        root
    }

    #[test]
    fn native_credentials_follow_the_last_committed_snapshot() {
        use super::{AiProvider, Store};
        const CHILD: &str = "QAMILLE_NATIVE_CREDENTIAL_TEST";
        if std::env::var_os(CHILD).is_none() {
            let root = root("credentials");
            let status = std::process::Command::new(std::env::current_exe().unwrap())
                .args(["--exact", "infrastructure::legacy_store::tests::native_credentials_follow_the_last_committed_snapshot"])
                .env(CHILD, &root)
                .env("QAMILLE_DATA", &root)
                .status().unwrap();
            assert!(status.success());
            assert!(root.join("store.json").is_file());
            fs::remove_dir_all(root).unwrap();
            return;
        }
        assert_eq!(std::env::var_os(CHILD), std::env::var_os("QAMILLE_DATA"));
        let mut editor = Store::default();
        let mut account = crate::mail::gmail_account(1, "Test", "test@example.com", "first-login", [0; 3]);
        editor.accounts.push(account.clone());
        editor.save_signed_in(&account).unwrap();
        editor.settings.google_client_id = "client".into();
        editor.save_google_secret("project-secret".into()).unwrap();
        editor.save_ai_settings(AiProvider::OpenAiCompatible, "https://first.example".into(), "first-key".into()).unwrap();
        let receipt = editor.settings.settings_credential_receipt.clone();
        let blocked = Store::path().with_extension(format!("{}.tmp", std::process::id()));
        fs::create_dir(&blocked).unwrap();
        account.oauth_client_id = "another-client".into();
        account.password = "another-token".into();
        let mut reconnect = editor.clone();
        reconnect.accounts[0] = account.clone();
        assert!(reconnect.save_signed_in(&account).is_err());
        assert!(editor.save_ai_settings(AiProvider::Ollama, String::new(), String::new()).is_err());
        let reopened = Store::load_or_default().unwrap();
        assert_eq!(reopened.settings.settings_credential_receipt, receipt);
        assert!(reopened.accounts[0].oauth_client_id.is_empty());
        assert_eq!(reopened.accounts[0].password, "first-login");
        assert_eq!(reopened.settings.ai_base_url, "https://first.example");
        assert_eq!(reopened.settings.ai_key, "first-key");
        assert_eq!(reopened.settings.google_client_secret, "project-secret");
        fs::remove_dir(blocked).unwrap();
        editor.save_ai_settings(AiProvider::Ollama, String::new(), String::new()).unwrap();
        let reopened = Store::load_or_default().unwrap();
        assert_eq!(reopened.settings.ai_provider, AiProvider::Ollama);
        assert!(reopened.settings.ai_key.is_empty());
        assert_eq!(reopened.accounts[0].password, "first-login");
    }

    #[test]
    fn native_saves_preserve_sync_choices_and_refuse_stale_credential_snapshots() {
        let mut current = super::Store::default();
        let mut editor = current.clone();
        editor.settings.mailbox_sync = true;
        editor.settings.mailbox_sync_consent = Some("old-server".into());
        current.settings.mailbox_sync_disabled = Some(["excluded".to_string()].into());
        current.settings.compute_consented_urls = vec!["approved".into()];
        editor.replace_snapshot(&mut current, None).unwrap();
        assert!(!current.settings.mailbox_sync);
        assert!(current.settings.mailbox_sync_consent.is_none());
        assert!(current.settings.mailbox_sync_disabled.as_ref().unwrap().contains("excluded"));
        assert_eq!(current.settings.compute_consented_urls, ["approved"]);
        current.settings.settings_credential_receipt = Some("another-login".into());
        current.settings.ai_base_url = "new-address".into();
        assert_eq!(editor.replace_snapshot(&mut current, None).unwrap_err().code, "settings_changed");
        assert_eq!(current.settings.ai_base_url, "new-address");
        assert_eq!(current.settings.settings_credential_receipt.as_deref(), Some("another-login"));
    }

    #[test]
    fn the_workspace_of_the_old_folder_moves_into_the_renamed_app() {
        let root = root("move");
        fs::create_dir_all(root.join("Sparklone-Professional/data/webview")).unwrap();
        fs::write(root.join("Sparklone-Professional/data/store.json"), b"{}").unwrap();
        let app = root.join("Qamille-Professional");
        fs::create_dir_all(app.join("data")).unwrap();
        assert_eq!(adopt_previous_install_at(&app), Some(app.join("data")));
        assert_eq!(fs::read(app.join("data/store.json")).unwrap(), b"{}");
        assert!(app.join("data/webview").is_dir());
        assert!(!root.join("Sparklone-Professional/data").exists());
        assert!(root.join("Sparklone-Professional/DATA-MOVED-TO-QAMILLE.txt").exists());
        // Once done there is nothing left to bring in.
        assert_eq!(adopt_previous_install_at(&app), None);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn the_workspace_of_a_qemille_folder_moves_too() {
        let root = root("qemille");
        fs::create_dir_all(root.join("Qemille/data")).unwrap();
        fs::write(root.join("Qemille/data/store.json"), b"{}").unwrap();
        let app = root.join("Qamille");
        fs::create_dir_all(&app).unwrap();
        assert_eq!(adopt_previous_install_at(&app), Some(app.join("data")));
        assert_eq!(fs::read(app.join("data/store.json")).unwrap(), b"{}");
        assert!(fs::read_to_string(root.join("Qemille/DATA-MOVED-TO-QAMILLE.txt")).unwrap().starts_with("Qemille is now called Qamille."));
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn a_workspace_in_use_or_an_unrelated_folder_is_left_alone() {
        let root = root("keep");
        fs::create_dir_all(root.join("Sparklone/data")).unwrap();
        fs::write(root.join("Sparklone/data/store.json"), b"old").unwrap();
        let app = root.join("Qamille");
        fs::create_dir_all(app.join("data")).unwrap();
        fs::write(app.join("data/store.json"), b"new").unwrap();
        assert_eq!(adopt_previous_install_at(&app), None);
        assert_eq!(fs::read(root.join("Sparklone/data/store.json")).unwrap(), b"old");
        // A development build (target\release) has no old sibling to adopt.
        assert_eq!(adopt_previous_install_at(&root.join("release")), None);
        fs::remove_dir_all(root).unwrap();
    }
}
