//! Keep the existing preset. The single-host configuration remains available
//! under custom servers. No credential probes or automatic host substitution.
use super::catalog::Entry;

pub(super) const REGISTER: Entry = Entry::new(
    "register", "Register.it", "imap.pec-email.com", "smtp.pec-email.com",
);
