//! Two separate services, not aliases. Do not infer the purchased plan or
//! the daily quota from the host. See docs/provider/poste.md.
use super::catalog::Entry;

pub(super) const CERTIFICA: Entry = Entry::new(
    "postecertifica", "Postecertifica (Poste Italiane)", "mail.postecertifica.it", "mail.postecertifica.it",
);
pub(super) const CERT: Entry = Entry::new(
    "postecert", "Postecert (Poste Italiane)", "mail.postecert.it", "mail.postecert.it",
);
