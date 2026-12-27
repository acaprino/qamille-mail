//! Prepare the same message for SMTP, certified mail or a draft API.
//! Resolve the account alias and local files here. MIME only sees names and bytes.
use crate::application::ports::OutgoingMessage;
use crate::domain::message::write::{Fields, Mode, Writer};
use crate::model::Account;
use lettre::Message;

pub struct Outgoing {
    pub from_alias: Option<String>,
    pub message_id: Option<String>,
    pub to: Vec<String>,
    pub cc: Vec<String>,
    pub bcc: Vec<String>,
    pub subject: String,
    pub body: String,
    /// When set, sent together with the plain text so every mail program can show it.
    pub html: Option<String>,
    pub in_reply_to: Option<String>,
    /// The Message-IDs above `in_reply_to`, oldest first.
    pub references: Vec<String>,
    pub attachments: Vec<String>,
}

impl From<OutgoingMessage> for Outgoing {
    fn from(message: OutgoingMessage) -> Self {
        Self {
            from_alias: message.from_alias,
            message_id: message.message_id,
            to: message.to,
            cc: message.cc,
            bcc: message.bcc,
            subject: message.subject,
            body: message.plain,
            html: message.html,
            in_reply_to: message.in_reply_to,
            references: message.references,
            attachments: message.attachments,
        }
    }
}

fn prepare(account: &Account, name: &str, out: &Outgoing, mode: Mode<'_>) -> Result<Message, String> {
    let sender = account.sender_address(out.from_alias.as_deref())
        .ok_or("Choose a sender configured for this account")?;
    let fields = Fields {
        from_name: name,
        from_addr: sender,
        message_id: out.message_id.as_deref(),
        subject: &out.subject,
        to: &out.to,
        cc: &out.cc,
        bcc: &out.bcc,
        in_reply_to: out.in_reply_to.as_deref(),
        references: &out.references,
    };
    let mut writer = Writer::new(fields, mode)?;
    for path in &out.attachments {
        let (name, bytes) = super::attach::read_outgoing(path)?;
        writer.attach(name, bytes);
    }
    writer.finish(out.body.clone(), out.html.as_deref())
}

/// Keep data URLs intact for an editable message or a certified copy.
pub fn build_message(account: &Account, name: &str, out: &Outgoing) -> Result<Message, String> {
    prepare(account, name, out, Mode::Embedded)
}

/// SMTP receives the blind recipients separately in its envelope.
pub fn build_delivery(account: &Account, name: &str, out: &Outgoing) -> Result<Message, String> {
    prepare(account, name, out, Mode::Smtp)
}

/// Only the draft API receives serialized blind recipients. Return bytes
/// rather than a message that could accidentally be handed to SMTP.
pub fn cloud_draft(account: &Account, name: &str, out: &Outgoing, key: &str) -> Result<Vec<u8>, String> {
    Ok(prepare(account, name, out, Mode::Draft(key))?.formatted())
}

pub fn cloud_delivery(account: &Account, name: &str, out: &Outgoing) -> Result<Vec<u8>, String> {
    Ok(prepare(account, name, out, Mode::Submission)?.formatted())
}
