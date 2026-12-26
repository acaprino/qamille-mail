//! Local command for collecting a provider case with the owner's consent.
use crate::application::{AppError, AppResult, ports::MailGateway};
use crate::infrastructure::{mcp_config, provider_registry::ProviderRegistry, secret};
use crate::model::Store;
use std::{fs, path::PathBuf, io::Write};

pub fn save(account_id: u32) -> AppResult<PathBuf> {
    let root = Store::data_dir();
    let mut account = mcp_config::active_workspace(&root)?.account(account_id).cloned()
        .ok_or_else(|| AppError::missing("Account"))?;
    let registry = ProviderRegistry::initial(root.join("attachments"));
    if !account.is_real() || !registry.capabilities(&account).sync {
        return Err(AppError::validation("This account has no remote mailbox"));
    }
    account.password = secret::get_result(&account.credential_key()).map_err(AppError::external)?;
    if account.password.is_empty() { return Err(AppError::validation("Reconnect this mail account in Settings")); }
    let report = registry.provider_report(&account)?;
    let bytes = serde_json::to_vec_pretty(&report)?;
    let directory = root.join("provider-reports");
    fs::create_dir_all(&directory)?;
    let file = directory.join(format!("account-{account_id}-{}.json", crate::model::now_ts()));
    let mut options = fs::OpenOptions::new();
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    options.write(true).create_new(true).open(&file)?.write_all(&bytes)?;
    Ok(file)
}
