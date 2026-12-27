//! See docs/provider/namirial.md. An expired application password needs renewal.
use super::catalog::{Entry, PecProvider};

pub(super) struct Namirial;
impl PecProvider for Namirial {
    fn entry(&self) -> Entry {
        Entry::new("namirial", "Namirial", "imaps.sicurezzapostale.it", "smtps.sicurezzapostale.it")
    }
    fn retry_password(&self) -> bool { false }
}
