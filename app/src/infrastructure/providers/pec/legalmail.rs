//! The rate depends on the subscription. Never infer it from the hostname.
use super::catalog::{Entry, PecProvider};

pub(super) struct Legalmail;
impl PecProvider for Legalmail {
    fn entry(&self) -> Entry {
        Entry::new("legalmail", "Legalmail (InfoCert)", "mbox.cert.legalmail.it", "sendm.cert.legalmail.it")
    }

    fn retry_password(&self) -> bool { false }

    fn retry_scheduled_delivery(&self, reason: &str) -> bool {
        // Only a definite SMTP 4xx throttling refusal after the delivery
        // adapter has established that no message was accepted.
        let text = reason.to_ascii_lowercase();
        let Some((code, detail)) = text.strip_prefix("smtp: transient error (")
            .and_then(|line| line.split_once(')')) else { return false };
        code.parse::<u16>().is_ok_and(|code| (400..500).contains(&code))
            && crate::application::connectivity::is_retryable_connect_error(reason)
            && ["too many messages", "rate limit", "sending rate", "troppi messaggi", "frequenza di invio"]
                .iter().any(|marker| detail.contains(marker))
    }
}
