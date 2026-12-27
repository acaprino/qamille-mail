//! Read only server announcements. Never select a folder, read an envelope
//! or submit mail. The caller keeps this data on the person's own machine.
use super::{protocol::{self, types::NameAttribute}, syntax};
use crate::model::Account;
use serde_json::{Value, json};
use std::io::{self, BufRead, BufReader, Read, Write};

pub fn imap<T: Read + Write>(session: &mut protocol::Session<T>) -> protocol::error::Result<Value> {
    let capabilities = session.capabilities()?;
    let folders: Vec<_> = session.list(Some(""), Some("*"))?.into_iter().map(|folder| {
        let attributes: Vec<&str> = folder.attributes().iter().map(|attr| match attr {
            NameAttribute::NoSelect => "\\NoSelect",
            NameAttribute::Standard(name) => *name,
            NameAttribute::Custom(name) => name.as_ref(),
        }).collect();
        json!({ "name": folder.name(), "delimiter": folder.delimiter(), "attributes": attributes })
    }).collect();
    let append_limit = capabilities.values().iter().find_map(|value| {
        let (key, size) = value.split_once('=')?;
        key.eq_ignore_ascii_case("APPENDLIMIT").then(|| size.parse::<u64>().ok()).flatten()
    });
    let mut storage = Vec::new();
    if capabilities.has_str("QUOTA") {
        match session.command("GETQUOTAROOT INBOX") {
            Ok(lines) => for line in lines {
                if let Ok(([], syntax::Response::Quota(quota))) = syntax::Response::parse(&line) {
                    for resource in quota.resources {
                        if resource.name == syntax::rfc2087::QuotaResourceName::Storage {
                            storage.push(json!({ "used": resource.usage, "limit": resource.limit }));
                        }
                    }
                }
            },
            Err(protocol::Error::No(_) | protocol::Error::Bad(_)) => {}
            Err(error) => return Err(error),
        }
    }
    Ok(json!({
        "capabilities": capabilities.values(),
        "folders": folders,
        "storage_kib": (!storage.is_empty()).then_some(storage),
        "append_limit_bytes": append_limit,
    }))
}

fn reply<T: Read>(reader: &mut BufReader<T>, code: &[u8]) -> io::Result<Vec<String>> {
    let mut lines = Vec::new();
    for _ in 0..64 {
        let mut line = Vec::new();
        reader.by_ref().take(2049).read_until(b'\n', &mut line)?;
        if line.len() > 2048 || line.len() < 6 || !line.starts_with(code)
            || !matches!(line[3], b'-' | b' ') || !line.ends_with(b"\r\n") {
            return Err(io::Error::other("Incomplete SMTP announcement"));
        }
        lines.push(String::from_utf8_lossy(&line[4..]).trim().to_owned());
        if line[3] == b' ' { return Ok(lines); }
    }
    Err(io::Error::other("SMTP announcement too long"))
}

/// SMTP SIZE is separate from IMAP APPENDLIMIT. No SMTP authentication,
/// recipient, sender or message data is needed for EHLO.
pub fn smtp_size(stream: impl Read + Write) -> io::Result<Option<u64>> {
    let mut reader = BufReader::new(stream);
    reply(&mut reader, b"220")?;
    reader.get_mut().write_all(b"EHLO [127.0.0.1]\r\n")?;
    reader.get_mut().flush()?;
    let extensions = reply(&mut reader, b"250")?;
    let _ = reader.get_mut().write_all(b"QUIT\r\n");
    let _ = reader.get_mut().flush();
    Ok(extensions.iter().skip(1).find_map(|line| {
        let mut words = line.split_ascii_whitespace();
        if !words.next()?.eq_ignore_ascii_case("SIZE") { return None; }
        words.next()?.parse::<u64>().ok().filter(|&n| n > 0)
    }))
}

pub(crate) fn inspect(account: &Account, mut session: super::Session) -> crate::application::AppResult<Value> {
    let mut report = imap(&mut session).map_err(|error| crate::application::AppError::external(error.to_string()))?;
    let _ = session.logout();
    let smtp = if matches!(account.smtp_port, 0 | 465) {
        super::transport::connect_tls(&account.smtp_host, 465, "SMTP")
            .ok().and_then(|stream| smtp_size(stream).ok().flatten())
    } else { None };
    report["smtp_size_bytes"] = json!(smtp);
    Ok(report)
}
