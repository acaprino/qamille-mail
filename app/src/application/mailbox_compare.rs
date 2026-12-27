//! What a mailbox holds at its provider beside what is here, before it changes its way
//! (docs/specs/2026-12-27-gmail-api-design.md, 8). It only reads lists, never a message, and writes nothing: no row, no
//! event, no notice.
use super::{AppError, AppResult, ServiceContext, mailbox_ports::{MailboxSource, PAGE, Pace}};
use crate::domain::{
    emails::{Parts, Which},
    model::Account,
    remote_sync::{RemoteSync, SYSTEM_FOLDERS, sorted, unverified},
};
use std::collections::{BTreeMap, HashMap};

/// Counts only: a report that can be sent to somebody names no message and no label.
#[derive(Clone, Debug, Default, PartialEq, Eq, serde::Serialize)]
pub struct Comparison {
    /// In both, by identity.
    pub common: u32,
    /// Of these, how many differ here in their folder, in a label of the person, and as read or starred.
    pub other_folder: u32,
    pub other_labels: u32,
    pub other_read: u32,
    pub other_star: u32,
    /// Only at the provider, by the reason they are not here.
    pub only_there: BTreeMap<&'static str, u32>,
    /// Here with an identity that the lists do not name.
    pub only_here: u32,
    /// Here without an identity: nobody can say which message they are.
    pub unverified: u32,
}

/// Every message of a list.
fn listed(source: &dyn MailboxSource, account: &Account, label: Option<&str>) -> AppResult<Vec<u64>> {
    let (mut found, mut place) = (Vec::new(), String::new());
    loop {
        let page = source.page(account, label, &place, PAGE, Pace::Asked)?;
        found.extend(page.messages.iter().map(|(id, _)| *id));
        if page.next.is_empty() {
            return Ok(found);
        }
        place = page.next;
    }
}

pub fn compare(context: &ServiceContext, account_id: u32) -> AppResult<Comparison> {
    let store = context.repository.read_pinned()?;
    let account = context.account(&store, account_id)?;
    let source = context.mail.mailbox(&account).ok_or_else(|| AppError::new("unsupported_capability", "This account does not read its mail this way"))?;
    let remote = RemoteSync { labels: source.labels(&account)?, ..Default::default() };
    let mut there: HashMap<u64, Vec<String>> = listed(source, &account, None)?.into_iter().map(|id| (id, Vec::new())).collect();
    for label in remote.labels.iter().filter(|label| label.matters()) {
        for id in listed(source, &account, Some(&label.id))? {
            // One that arrived after the first list waits for the next comparison.
            if let Some(labels) = there.get_mut(&id) {
                labels.push(label.id.clone());
            }
        }
    }
    let mut result = Comparison::default();
    store.emails.visit(Some(account_id), Which::All, Parts::Heads, |row| {
        let Some(id) = row.remote_global_id else {
            result.unverified += u32::from(unverified(row));
            return;
        };
        let Some(labels) = there.remove(&id) else {
            result.only_here += u32::from(!row.remote_deleted);
            return;
        };
        let (placement, read) = remote.placement(&sorted(labels));
        // A folder of the person's own is a label for the provider.
        let folder = if SYSTEM_FOLDERS.contains(&row.folder.as_str()) { row.folder.as_str() } else { "Archive" };
        // A label given only here is not in the provider's list.
        let mine = sorted(row.labels.iter().filter(|label| remote.label_id(label).is_some()).cloned());
        result.common += 1;
        result.other_folder += u32::from(folder != placement.folder);
        result.other_labels += u32::from(mine != sorted(placement.labels));
        result.other_read += u32::from(row.read != read);
        result.other_star += u32::from(row.starred != placement.starred);
    })?;
    for labels in there.into_values() {
        let (placement, _) = remote.placement(&labels);
        let reason = match placement.folder.as_str() {
            _ if placement.skip => "draft",
            "Spam" | "Trash" => "spam_or_bin",
            _ if !account.history.complete => "not_listed_yet",
            _ => "unexplained",
        };
        *result.only_there.entry(reason).or_default() += 1;
    }
    Ok(result)
}
