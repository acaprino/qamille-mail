//! See docs/provider/aruba.md for the server aliases and official file list.
use super::catalog::{Entry, PecProvider};
use crate::domain::outbox::SendLimits;

pub(super) struct Aruba;
impl PecProvider for Aruba {
    fn entry(&self) -> Entry {
        Entry {
            aliases: &["imap.pec.it"],
            ..Entry::new("aruba", "Aruba", "imaps.pec.aruba.it", "smtps.pec.aruba.it")
        }
    }

    fn send_limits(&self) -> Option<SendLimits> {
        let blocked = concat!(
            "asp bat chm cla class cmd com cpl csh exe hlp hpj hta inf ins jar js jse lnk ",
            "msc msh msh1 msh1xml msh2 msh2xml mshxml msi msp ocx ops pif pl prf prg ps1 ",
            "ps1xml ps2 ps2xml psc1 psc2 pst reg scf scr sct shb shs tmp url vb vbe vbp ",
            "vbs vsmacros ws wsc wsf wsh",
        );
        Some(SendLimits {
            recipients: Some(500),
            recipients_per_field: None,
            bytes_times_recipients: Some(100_000_000),
            blocked_extensions: blocked.split_ascii_whitespace().map(str::to_owned).collect(),
        })
    }
}
