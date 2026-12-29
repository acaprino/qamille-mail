//! MCP server (stdio, JSON-RPC 2.0). Start with `qamille --mcp`. Lets an AI assistant search
//! mail, read threads and attachments, manage drafts, act on mail, read the calendar and meeting
//! notes. Access level (read-only / triage / send) is set in Qamille's Settings.

use crate::actions;
use crate::ai;
use crate::attach;
use crate::domain::{emails::Parts, glance::{Glance, mark}};
use crate::model::{Access, Draft, Event, Store, now_ts};
use crate::rag;
use crate::rules;
use chrono::{NaiveDate, TimeZone};
use serde_json::{Value, json};
pub mod server;
pub use server::serve;
pub mod tools;
pub mod files;
pub mod calendar;
pub mod contacts;
pub mod jobs;
mod grants;
pub use crate::application::mcp_outbox as outbox;

fn need(level: Access, have: Access) -> Result<(), String> {
    let rank = |a: Access| match a {
        Access::ReadOnly => 0,
        Access::Triage => 1,
        Access::Send => 2,
    };
    if rank(have) >= rank(level) {
        Ok(())
    } else {
        Err(format!(
            "This needs '{}' access; Qamille allows '{}'. Change it in Qamille → Settings → Assistant access.",
            level.label(),
            have.label()
        ))
    }
}

fn arg_str<'a>(a: &'a Value, k: &str) -> Option<&'a str> {
    a[k].as_str().filter(|s| !s.is_empty())
}

fn day_start(s: &str, store: &Store) -> Result<i64, String> {
    let date = NaiveDate::parse_from_str(s, "%Y-%m-%d").map_err(|_| "Use YYYY-MM-DD".to_owned())?;
    crate::domain::regional::day_start(date, &crate::infrastructure::timezone::resolved_timezone(&store.settings))
}

pub fn call(store: &mut Store, name: &str, a: &Value) -> Result<(String, bool), String> {
    let access = store.settings.mcp_access;
    let mut changed = false;
    let out = match name {
        "list_accounts" => {
            let mut s = format!("Access level: {}\n\nAccounts:\n", access.label());
            for acc in &store.accounts {
                s.push_str(&format!("  {} <{}> ({:?})\n", acc.name, acc.email, acc.kind));
            }
            let mut folders = std::collections::BTreeMap::<String, (usize, usize)>::new();
            store.emails.glances(None, |e| {
                for folder in e.folders() {
                    let (all, unread) = folders.entry(folder.to_owned()).or_default();
                    *all += 1;
                    *unread += usize::from(!e.has(mark::READ));
                }
            }).map_err(|error| error.0)?;
            s.push_str("\nFolders:\n");
            for (f, (n, u)) in folders {
                s.push_str(&format!("  {f}: {n} ({u} unread)\n"));
            }
            s.push_str("\nLabels:\n");
            for l in store.all_labels() {
                s.push_str(&format!("  {l}\n"));
            }
            s
        }
        "list_emails" => {
            let folder = arg_str(a, "folder").unwrap_or("Inbox");
            let filter = arg_str(a, "filter").unwrap_or("");
            let page = a["page"].as_u64().unwrap_or(1).max(1) as usize;
            let size = a["page_size"].as_u64().unwrap_or(rules::PAGE_SIZE as u64).clamp(1, 200) as usize;
            let now = now_ts();
            let scope = format!("in:\"{}\"", folder.replace('"', "\\\""));
            let scoped_filter = if filter.is_empty() { scope } else { format!("({filter}) {scope}") };
            let matching = crate::infrastructure::search_support::execute(store, &scoped_filter, None, now, "date")?;
            let mut found = Vec::new();
            for e in store.emails.pick(&matching, Parts::Heads).map_err(|error| error.0)? {
                let listed = match folder.to_lowercase().as_str() {
                    "tasks" => e.is_task(),
                    "snoozed" => e.is_snoozed(now),
                    f => {
                        Glance::of(&e).folders().any(|own| own.to_lowercase() == f) && !e.is_snoozed(now) && !(f == "inbox" && e.done)
                    }
                };
                if listed {
                    found.push((e.inbox_date(), e.id));
                }
            }
            found.sort_by_key(|(date, _)| std::cmp::Reverse(*date));
            let total = found.len();
            let ids: Vec<u64> = found.into_iter().skip(page.saturating_sub(1).saturating_mul(size)).take(size).map(|(_, id)| id).collect();
            let mut s = format!("{total} local emails in {folder} (page {page}, {size} per page). Server coverage is not verified.\n\nID | From | Date | Subject | Flags\n");
            for e in store.emails.pick(&ids, Parts::Heads).map_err(|error| error.0)? {
                s.push_str(&format!(
                    "{} | {} | {} | {} | {}{}{}\n",
                    e.id, e.from_name, crate::infrastructure::timezone::format_timestamp(&store.settings, e.date), e.subject,
                    if e.read { "" } else { "unread " },
                    if e.pinned { "pinned " } else { "" },
                    if e.attachments.is_empty() { "" } else { "attachment" }
                ));
            }
            s
        }
        "search_emails" => {
            let q = arg_str(a, "query").ok_or("query is required")?;
            let query = if let Some(folder) = arg_str(a, "folder") { format!("({q}) in:\"{}\"", folder.replace('"', "\\\"")) } else { q.into() };
            let ids = crate::infrastructure::search_support::execute(store, &query, None, now_ts(), "")?;
            let page = a["page"].as_u64().unwrap_or(1).max(1) as usize;
            let size = a["page_size"].as_u64().unwrap_or(20).clamp(1, 100) as usize;
            let mut display = store.clone();
            crate::infrastructure::search_support::resolve_region(&mut display);
            let mut s = format!("{} local results for \"{q}\" (page {page}, {size} per page). Server coverage is not verified.\n\n", ids.len());
            for id in ids.into_iter().skip(page.saturating_sub(1).saturating_mul(size)).take(size) {
                if let Some(e) = store.email(id) {
                    s.push_str(&actions::email_text(&display, e, true));
                    s.push_str("\n---\n");
                }
            }
            s
        }
        "semantic_search" => {
            let q = arg_str(a, "query").ok_or("query is required")?;
            let limit = a["limit"].as_u64().unwrap_or(rules::SEARCH_LIMIT as u64).clamp(1, 100) as usize;
            let compute = crate::infrastructure::compute_factory::current();
            let query = crate::infrastructure::search_support::parse(store, q, None, now_ts())?;
            let rag::Report { hits, missing, .. } = rag::search_disk_reported(store, &query, limit, &*compute)?;
            let mut s = format!("{} results for \"{q}\"\n", hits.len());
            if let Some(error) = missing {
                s.push_str(crate::application::compute::mcp_semantic_notice(error.code));
                s.push('\n');
            }
            s.push('\n');
            s.push_str(&rag::context_from_hits(store, &hits));
            s
        }
        "read_email" => {
            let id = a["id"].as_u64().ok_or("id is required")?;
            let mut display = store.clone();
            crate::infrastructure::search_support::resolve_region(&mut display);
            let e = display.email(id).ok_or("No such email")?;
            let thread: Vec<String> = crate::domain::conversation::thread(&display, e)
                .map_err(|error| error.0)?
                .iter()
                .filter(|o| o.id != e.id)
                .map(|o| actions::email_text(&display, o, true))
                .collect();
            let mut s = actions::email_text(&display, e, true);
            if !thread.is_empty() {
                s.push_str("\nOther messages in this thread:\n");
                s.push_str(&thread.join("\n---\n"));
            }
            s
        }
        "read_attachment" => {
            let id = a["email_id"].as_u64().ok_or("email_id is required")?;
            let aid = a["attachment_id"].as_u64().ok_or("attachment_id is required")?;
            let e = store.email(id).ok_or("No such email")?;
            let at = e.attachments.iter().find(|x| x.id == aid).ok_or("No such attachment")?;
            format!("{} ({})\n\n{}", at.name, attach::human_size(at.size), attach::read_text(at)?)
        }
        "list_drafts" => {
            let mut s = String::from("ID | To | Subject | Send at\n");
            for d in &store.drafts {
                s.push_str(&format!("{} | {} | {} | {}\n", d.id, d.to, d.subject, d.send_at.map(|t| crate::infrastructure::timezone::format_timestamp(&store.settings, t)).unwrap_or_default()));
            }
            s
        }
        "create_draft" => {
            need(Access::Triage, access)?;
            let mut d = Draft { body: arg_str(a, "body").unwrap_or("").to_string(), updated: now_ts(), ..Default::default() };
            d.account_id = arg_str(a, "account")
                .and_then(|m| store.accounts.iter().find(|x| x.email.eq_ignore_ascii_case(m)).map(|x| x.id))
                .unwrap_or_else(|| store.accounts.first().map(|x| x.id).unwrap_or(1));
            if let Some(r) = a["reply_to"].as_u64() {
                let e = store.email(r).ok_or("reply_to email not found")?;
                d.reply_to = Some(r);
                d.to = e.reply_recipients().join(", ");
                d.subject = if e.subject.to_lowercase().starts_with("re:") { e.subject.clone() } else { format!("Re: {}", e.subject) };
                d.account_id = e.account_id;
                d.signature_id = store.signature_for_reply(&e.clone());
            } else {
                d.signature_id = store.signature_for_new(d.account_id);
            }
            if let Some(t) = arg_str(a, "to") {
                d.to = t.into();
            }
            if let Some(t) = arg_str(a, "cc") {
                d.cc = t.into();
            }
            if let Some(t) = arg_str(a, "subject") {
                d.subject = t.into();
            }
            d.id = store.new_id();
            let id = d.id;
            store.drafts.push(d);
            changed = true;
            format!("Draft created. ID: {id}. It is in Qamille → Drafts for review; nothing was sent.")
        }
        "update_draft" => {
            need(Access::Triage, access)?;
            let id = a["id"].as_u64().ok_or("id is required")?;
            let d = store.drafts.iter_mut().find(|d| d.id == id).ok_or("No such draft")?;
            for (k, f) in [("to", &mut d.to), ("cc", &mut d.cc), ("subject", &mut d.subject), ("body", &mut d.body)] {
                if let Some(v) = a[k].as_str() {
                    *f = v.to_string();
                }
            }
            d.updated = now_ts();
            changed = true;
            format!("Draft {id} updated.")
        }
        "delete_draft" => {
            need(Access::Triage, access)?;
            let id = a["id"].as_u64().ok_or("id is required")?;
            let before = store.drafts.len();
            store.drafts.retain(|d| d.id != id);
            if before == store.drafts.len() {
                return Err("No such draft".into());
            }
            changed = true;
            format!("Draft {id} deleted permanently.")
        }
        "send_draft" => {
            need(Access::Send, access)?;
            let id = a["id"].as_u64().ok_or("id is required")?;
            let when = match arg_str(a, "date") {
                Some(t) => crate::infrastructure::timezone::parse_when(&store.settings, t)?,
                None => now_ts(),
            };
            if when < now_ts() - 60 {
                return Err("Date is in the past.".into());
            }
            if when > now_ts() + rules::MAX_DAYS_SEND_LATER * 86_400 {
                return Err(format!("Send Later can be at most {} days ahead.", rules::MAX_DAYS_SEND_LATER));
            }
            let d = store.drafts.iter_mut().find(|d| d.id == id).ok_or("No such draft")?;
            if d.to.trim().is_empty() || d.subject.trim().is_empty() {
                return Err("A draft needs at least one recipient and a subject.".into());
            }
            d.send_at = Some(when);
            changed = true;
            format!("Draft {id} scheduled for {}. Qamille sends it while its window is open.", crate::infrastructure::timezone::format_timestamp(&store.settings, when))
        }
        "email_action" => {
            need(Access::Triage, access)?;
            let action = arg_str(a, "action").ok_or("action is required")?;
            let ids: Vec<u64> = a["ids"].as_array().map(|v| v.iter().filter_map(|x| x.as_u64()).collect()).unwrap_or_default();
            if ids.is_empty() {
                return Err("ids is required".into());
            }
            let mut lines = Vec::new();
            for id in ids {
                lines.push(crate::infrastructure::timezone::apply_email_action(store, id, action, arg_str(a, "value")).unwrap_or_else(|e| e));
            }
            changed = true;
            lines.join("\n")
        }
        "classify_email" => {
            let id = a["id"].as_u64().ok_or("id is required")?;
            let e = store.email(id).ok_or("No such email")?.clone();
            let (cat, labels) = ai::classify(&store.settings, &e, &store.all_labels());
            format!("Category: {}\nLabels: {}", cat.key(), labels.join(", "))
        }
        "generate_reply" => {
            need(Access::Triage, access)?;
            let id = a["id"].as_u64().ok_or("id is required")?;
            let e = store.email(id).ok_or("No such email")?.clone();
            let body = ai::generate_reply(&store.settings, &e, arg_str(a, "instruction").unwrap_or(""))?;
            let did = store.new_id();
            let signature_id = store.signature_for_reply(&e);
            store.drafts.push(Draft {
                signature_id,
                id: did,
                account_id: e.account_id,
                to: e.reply_recipients().join(", "),
                subject: format!("Re: {}", e.subject.trim_start_matches("Re: ")),
                body: body.clone(),
                reply_to: Some(id),
                updated: now_ts(),
                ..Default::default()
            });
            changed = true;
            format!("Draft {did} saved:\n\n{body}")
        }
        "list_events" => {
            let zone = crate::infrastructure::timezone::zone(&store.settings);
            let today = chrono::Utc::now().with_timezone(&zone).date_naive();
            let from_day = match arg_str(a, "from") {
                Some(value) => NaiveDate::parse_from_str(value, "%Y-%m-%d").map_err(|_| "Use YYYY-MM-DD for from")?,
                None => today,
            };
            let until_day = match arg_str(a, "to") {
                Some(value) => NaiveDate::parse_from_str(value, "%Y-%m-%d").map_err(|_| "Use YYYY-MM-DD for to")?.succ_opt().ok_or("End date out of range")?,
                None => from_day.checked_add_signed(chrono::Duration::days(7)).ok_or("End date out of range")?,
            };
            let from = crate::domain::regional::day_start(from_day, zone.name())?;
            let to = crate::domain::regional::day_start(until_day, zone.name())?;
            if to <= from { return Err("The start date must not be after the end date".into()); }
            let mut ev: Vec<&Event> = store.events.iter().filter(|e| e.end > from && e.start < to).collect();
            ev.sort_by_key(|e| e.start);
            let mut s = String::from("ID | Start | End | Title | Location | Link | Attendees\n");
            for e in ev {
                s.push_str(&format!(
                    "{} | {} | {} | {} | {} | {} | {}\n",
                    e.id, crate::infrastructure::timezone::format_timestamp(&store.settings, e.start), crate::infrastructure::timezone::format_timestamp(&store.settings, e.end), e.title, e.location,
                    e.meeting_link.clone().unwrap_or_default(), e.attendees.join(", ")
                ));
            }
            s
        }
        "create_event" => {
            need(Access::Send, access)?;
            let title = arg_str(a, "title").ok_or("title is required")?.to_string();
            let start = crate::infrastructure::timezone::parse_when(&store.settings, arg_str(a, "start").ok_or("start is required")?)?;
            let mins = a["minutes"].as_i64().unwrap_or(30).clamp(5, 1440);
            let id = store.new_id();
            let link = a["online"].as_bool().unwrap_or(false).then(|| meeting_link(&title, id));
            store.events.push(Event {
                id,
                title,
                start,
                end: start + mins * 60,
                location: arg_str(a, "location").unwrap_or("").into(),
                attendees: arg_str(a, "attendees").map(crate::mail::split_addrs).unwrap_or_default(),
                conference: if link.is_some() { "jitsi".into() } else { String::new() },
                meeting_link: link.clone(),
                color: [47, 111, 237],
                ..Default::default()
            });
            changed = true;
            format!("Event {id} created.{}", link.map(|l| format!(" Meeting link: {l}")).unwrap_or_default())
        }
        "find_free_slots" => {
            let day = day_start(arg_str(a, "date").ok_or("date is required")?, store)?;
            let mins = a["minutes"].as_i64().unwrap_or(30).clamp(5, 1440) * 60;
            free_slots(store, day, mins).iter().map(|(s, e)| format!("{} - {}", crate::infrastructure::timezone::format_timestamp(&store.settings, *s), crate::infrastructure::timezone::format_timestamp(&store.settings, *e))).collect::<Vec<_>>().join("\n")
        }
        "list_meetings" => {
            let mut s = String::from("ID | Date | Title | Duration\n");
            for detail in crate::infrastructure::meeting_repository::merged_details(Store::data_dir().join("meetings"), &store.meetings).map_err(|e| e.message)? {
                let m = detail.meeting;
                s.push_str(&format!("{} | {} | {} | {} min\n", m.id, crate::infrastructure::timezone::format_timestamp(&store.settings, m.date), m.title, m.duration_secs / 60));
            }
            s
        }
        "read_meeting" => {
            let id = a["id"].as_u64().ok_or("id is required")?;
            let details = crate::infrastructure::meeting_repository::merged_details(Store::data_dir().join("meetings"), &store.meetings).map_err(|e| e.message)?;
            let detail = details.into_iter().find(|d| d.meeting.id == id).ok_or("No such meeting")?;
            let m = &detail.meeting;
            let mut s = format!(
                "{} — {}\n\nSummary: {}\n\nKey Points:\n{}\n\nAction Items:\n{}\n",
                m.title, crate::infrastructure::timezone::format_timestamp(&store.settings, m.date), m.summary,
                m.key_points.iter().map(|x| format!("- {x}")).collect::<Vec<_>>().join("\n"),
                m.action_items.iter().map(|x| format!("- {x}")).collect::<Vec<_>>().join("\n")
            );
            if a["transcript"].as_bool().unwrap_or(false) {
                s.push_str(&format!("\nTranscript:\n{}\n", m.transcript));
            }
            if a["notes"].as_bool().unwrap_or(false) {
                s.push_str(&format!("\nNotes:\n{}\n", m.notes));
                for note in detail.notes.iter().filter(|note| note.id != "free") {
                    let position = note.at_ms.map(|ms| format!(" [{} ms]", ms)).unwrap_or_default();
                    s.push_str(&format!("- {}{}: {}\n", note.id, position, note.text));
                }
            }
            s
        }
        "search_meetings" => {
            let details = crate::infrastructure::meeting_repository::merged_details(Store::data_dir().join("meetings"), &store.meetings).map_err(|e| e.message)?;
            let hits = crate::application::meetings::search_details(&details, a["query"].as_str().ok_or("query is required")?, 100).map_err(|e| e.message)?;
            serde_json::to_string(&hits).map_err(|e| e.to_string())?
        }
        "read_meeting_segments" => {
            let id = a["id"].as_u64().ok_or("id is required")?;
            let details = crate::infrastructure::meeting_repository::merged_details(Store::data_dir().join("meetings"), &store.meetings).map_err(|e| e.message)?;
            let detail = details.iter().find(|d| d.meeting.id == id).ok_or("No such meeting")?;
            let transcript = a["version"].as_str().and_then(|id| detail.transcripts.iter().find(|t| t.id == id)).or_else(|| if a["version"].is_null() { detail.transcript() } else { None }).ok_or("No timestamped transcript for that version")?;
            let offset = a["offset"].as_u64().unwrap_or(0).min(usize::MAX as u64) as usize;
            let limit = a["limit"].as_u64().unwrap_or(50).clamp(1, 100) as usize;
            let segments: Vec<_> = transcript.segments.iter().skip(offset).take(limit).collect();
            serde_json::to_string(&json!({"version": transcript.id, "segments": segments, "total": transcript.segments.len(), "next_offset": (offset.saturating_add(limit) < transcript.segments.len()).then_some(offset.saturating_add(limit))})).map_err(|e| e.to_string())?
        }
        other => return Err(format!("Unknown tool {other}")),
    };
    Ok((out, changed))
}

pub fn meeting_link(title: &str, id: u64) -> String {
    let slug: String = title
        .to_lowercase()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect::<String>()
        .split('-')
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join("-");
    format!("https://meet.jit.si/qamille-{}-{}", slug, id ^ (now_ts() as u64 & 0xffff))
}

pub fn free_slots(store: &Store, day: i64, len: i64) -> Vec<(i64, i64)> {
    let zone = crate::infrastructure::timezone::zone(&store.settings);
    let Some(date) = zone.timestamp_opt(day, 0).single().map(|time| time.date_naive()) else { return Vec::new(); };
    let Some(morning) = date.and_hms_opt(9, 0, 0) else { return Vec::new(); };
    let Some(evening) = date.and_hms_opt(20, 0, 0) else { return Vec::new(); };
    let (Ok(start), Ok(end)) = (crate::domain::regional::local_timestamp(morning, zone.name()), crate::domain::regional::local_timestamp(evening, zone.name())) else { return Vec::new(); };
    let mut busy: Vec<(i64, i64)> = store.events.iter().filter(|e| e.end > start && e.start < end).map(|e| (e.start, e.end)).collect();
    busy.sort();
    let mut out = Vec::new();
    let mut t = start.max(now_ts() - now_ts() % 1800 + 1800).min(end);
    if day > now_ts() {
        t = start;
    }
    for (bs, be) in busy {
        if bs - t >= len {
            out.push((t, bs));
        }
        t = t.max(be);
    }
    if end - t >= len {
        out.push((t, end));
    }
    out
}

#[cfg(test)]
mod regional_calendar_tests {
    use super::*;
    fn ts(value: &str) -> i64 { chrono::DateTime::parse_from_rfc3339(value).unwrap().timestamp() }
    #[test]
    fn event_range_includes_the_whole_configured_twenty_five_hour_day() {
        let mut store = Store::default();
        store.settings.time_zone = "Europe/Rome".into();
        store.events = vec![
            Event { id: 1, title: "Inside".into(), start: ts("2026-10-25T22:30:00Z"), end: ts("2026-10-25T22:50:00Z"), ..Default::default() },
            Event { id: 2, title: "After".into(), start: ts("2026-10-25T23:00:00Z"), end: ts("2026-10-26T00:00:00Z"), ..Default::default() },
            Event { id: 3, title: "Before".into(), start: ts("2026-10-24T21:00:00Z"), end: ts("2026-10-24T22:00:00Z"), ..Default::default() },
        ];
        let (out, changed) = call(&mut store, "list_events", &json!({"from":"2026-10-25","to":"2026-10-25"})).unwrap();
        assert!(!changed);
        assert!(out.contains("Inside"));
        assert!(!out.contains("After"));
        assert!(!out.contains("Before"));
    }
    #[test]
    fn event_creation_uses_the_configured_zone_and_rejects_a_gap() {
        let mut store = Store::default();
        store.settings.time_zone = "Europe/Rome".into();
        store.settings.mcp_access = Access::Send;
        assert!(call(&mut store, "create_event", &json!({"title":"Gap","start":"2026-03-29T02:30"})).is_err());
        assert!(store.events.is_empty());
        call(&mut store, "create_event", &json!({"title":"Repeated","start":"2026-10-25T02:30"})).unwrap();
        assert_eq!(store.events[0].start, ts("2026-10-25T00:30:00Z"));
    }
}
