//! Only an IMAP host identifies an installed operator. A private domain
//! keeps the generic policy and the credentials of the same PEC account.
use serde::Serialize;
use crate::domain::outbox::SendLimits;

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Servers {
    pub imap_host: &'static str,
    pub imap_port: u16,
    pub smtp_host: &'static str,
    pub smtp_port: u16,
}

#[derive(Clone, Copy, Serialize)]
pub struct Entry {
    pub id: &'static str,
    pub name: &'static str,
    pub servers: Servers,
    #[serde(skip_serializing_if = "no_aliases")]
    pub aliases: &'static [&'static str],
}

fn no_aliases(names: &[&str]) -> bool { names.is_empty() }

impl Entry {
    pub(super) const fn new(id: &'static str, name: &'static str, imap_host: &'static str, smtp_host: &'static str) -> Self {
        Self { id, name, aliases: &[], servers: Servers { imap_host, imap_port: 993, smtp_host, smtp_port: 465 } }
    }
}

pub trait PecProvider: Sync {
    fn entry(&self) -> Entry;
    fn send_limits(&self) -> Option<SendLimits> { None }
    /// Called only after a definite refusal, never when acceptance is uncertain.
    fn retry_refused_delivery(&self, reason: &str) -> bool {
        crate::application::connectivity::is_retryable_connect_error(reason)
    }
    /// The common one-hour minimum applies independently of the operator.
    fn retry_password(&self) -> bool { true }
}

impl PecProvider for Entry {
    fn entry(&self) -> Entry { *self }
}

static GENERIC: Entry = Entry::new("other", "", "", "");
static OPERATORS: &[&dyn PecProvider] = &[
    &super::aruba::Aruba,
    &Entry::new("legalmail", "Legalmail (InfoCert)", "mbox.cert.legalmail.it", "sendm.cert.legalmail.it"),
    &Entry::new("namirial", "Namirial", "imaps.sicurezzapostale.it", "smtps.sicurezzapostale.it"),
    &Entry::new("postecertifica", "Postecertifica (Poste Italiane)", "mail.postecertifica.it", "mail.postecertifica.it"),
    &Entry::new("postecert", "Postecert (Poste Italiane)", "mail.postecert.it", "mail.postecert.it"),
    &Entry::new("register", "Register.it", "imap.pec-email.com", "smtp.pec-email.com"),
];

pub fn entries() -> Vec<Entry> {
    OPERATORS.iter().map(|operator| operator.entry()).collect()
}

pub fn for_host(host: &str) -> &'static dyn PecProvider {
    OPERATORS.iter().copied()
        .find(|operator| {
            let entry = operator.entry();
            entry.servers.imap_host.eq_ignore_ascii_case(host)
                || entry.aliases.iter().any(|alias| alias.eq_ignore_ascii_case(host))
        })
        .unwrap_or(&GENERIC)
}
