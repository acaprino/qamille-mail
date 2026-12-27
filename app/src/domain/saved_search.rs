//! The searches the person keeps (specification of 27 December 2026, section 4): their criteria,
//! never their results. What the list is asked for is made from them each time one is opened
//! (`desktop/src/lib/saved-searches.ts`).
use super::{model::Store, search::ParsedQuery};
use serde::{Deserialize, Serialize};

/// The version of the search grammar the texts are kept in.
pub const GRAMMAR: u32 = 1;
/// Of a search kept in a later one.
pub const NEWER: &str = "This search was saved by a newer Qamille. Update the app to open it.";
/// The periods computed again at every opening, in the time zone of that moment.
const PERIODS: [&str; 4] = ["today", "yesterday", "week", "month"];

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
#[serde(default)]
pub struct SavedSearch {
    pub id: u64,
    /// Moves at every change: an editor opened before another change cannot write over it.
    pub revision: u64,
    pub name: String,
    pub grammar: u32,
    /// The words and the filters, without the mailboxes and without a period that moves with the day.
    pub query: String,
    /// One of `PERIODS`; empty when the dates of `query`, if any, stay what they are.
    pub period: String,
    /// The mailboxes by number, which is never given to another one; none: all, those added later too.
    pub accounts: Option<Vec<u32>>,
    pub sort: String,
}

impl SavedSearch {
    /// Why it cannot run as it was kept. Opening it then asks for a correction and never looks
    /// for more than the person chose.
    pub fn problem(&self, store: &Store, now: i64, zone: &str, locale: &str) -> Option<String> {
        if self.grammar > GRAMMAR {
            return Some(NEWER.into());
        }
        if !self.period.is_empty() && !PERIODS.contains(&self.period.as_str()) {
            return Some("Choose the period of this search again".into());
        }
        if let Some(ids) = &self.accounts {
            if ids.is_empty() {
                return Some("Choose at least one mailbox, or all of them".into());
            }
            if ids.iter().any(|id| store.account(*id).is_none()) {
                return Some("A mailbox of this search is no longer connected. Choose its mailboxes again.".into());
            }
        }
        match ParsedQuery::parse_regional(store, &self.query, now, None, zone, locale) {
            Err(message) => Some(message),
            Ok(query) if query.names_account() => {
                Some("Choose the mailboxes of the search from the list, not with account: in its text".into())
            }
            // The days of the period would take the place of the ones in the text.
            Ok(query) if !self.period.is_empty() && query.names_day() => {
                Some("Take the dates out of the text of the search, or choose no period".into())
            }
            Ok(_) => None,
        }
    }
}
