//! Google Calendar REST adapter. No filesystem, UI, or credential persistence.
use crate::application::{AppError, AppResult};
use serde_json::Value;
use std::sync::Arc;
use std::time::Duration;

/// A page of a thousand events with long notes is larger than ureq's default of 10 MiB.
const MAX_BODY: u64 = 64 << 20;

pub fn encode(value: &str) -> String {
    value
        .bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                (b as char).to_string()
            }
            _ => format!("%{b:02X}"),
        })
        .collect()
}

pub struct GoogleCalendar {
    token: String,
    base: String,
    authorization: Option<Arc<dyn Fn() -> AppResult<()> + Send + Sync>>,
}
impl GoogleCalendar {
    pub fn new(token: String) -> Self {
        Self {
            token,
            base: "https://www.googleapis.com/calendar/v3".into(),
            authorization: None,
        }
    }
    pub fn with_authorization(
        mut self,
        authorization: Arc<dyn Fn() -> AppResult<()> + Send + Sync>,
    ) -> Self {
        self.authorization = Some(authorization);
        self
    }
    /// One request. A read Google turned away for its load is asked again; a write never is.
    pub fn request(
        &self,
        method: &str,
        path: &str,
        params: &[(&str, String)],
        body: Option<&Value>,
        etag: Option<&str>,
    ) -> AppResult<Value> {
        let mut waits = [500, 1500].into_iter();
        loop {
            let result = self.request_once(method, path, params, body, etag);
            match &result {
                Err(e) if method == "GET" && matches!(e.code, "rate_limited" | "calendar_provider_busy") => {
                    let Some(wait) = waits.next() else { return result };
                    std::thread::sleep(Duration::from_millis(wait));
                }
                _ => return result,
            }
        }
    }
    fn request_once(
        &self,
        method: &str,
        path: &str,
        params: &[(&str, String)],
        body: Option<&Value>,
        etag: Option<&str>,
    ) -> AppResult<Value> {
        if let Some(authorize) = &self.authorization {
            authorize()?;
        }
        let query = params
            .iter()
            .map(|(k, v)| format!("{}={}", encode(k), encode(v)))
            .collect::<Vec<_>>()
            .join("&");
        let url = format!(
            "{}{}{}{}",
            self.base,
            path,
            if query.is_empty() { "" } else { "?" },
            query
        );
        let agent: ureq::Agent = ureq::Agent::config_builder()
            .timeout_global(Some(Duration::from_secs(30)))
            .tls_config(super::tls::system())
            .http_status_as_error(false)
            .build()
            .into();
        let auth = format!("Bearer {}", self.token);
        let empty = serde_json::json!({});
        let mut response = match method {
            "GET" => agent.get(&url).header("Authorization", &auth).call(),
            "POST" => agent
                .post(&url)
                .header("Authorization", &auth)
                .send_json(body.unwrap_or(&empty)),
            "PATCH" => agent
                .patch(&url)
                .header("Authorization", &auth)
                .header("If-Match", etag.unwrap_or("*"))
                .send_json(body.unwrap_or(&empty)),
            "PUT" => agent
                .put(&url)
                .header("Authorization", &auth)
                .header("If-Match", etag.unwrap_or("*"))
                .send_json(body.unwrap_or(&empty)),
            "DELETE" => agent
                .delete(&url)
                .header("Authorization", &auth)
                .header("If-Match", etag.unwrap_or("*"))
                .call(),
            _ => return Err(AppError::validation("Unsupported calendar HTTP method")),
        }
        .map_err(|e| {
            AppError::new(
                "provider_unavailable",
                format!("Calendar request did not complete: {e}"),
            )
        })?;
        let status = response.status().as_u16();
        if status == 204 {
            return Ok(empty);
        }
        let value: Value = response
            .body_mut()
            .with_config()
            .limit(MAX_BODY)
            .read_json()
            .map_err(|_| AppError::external("Calendar provider returned an unreadable response"))?;
        if status >= 400 {
            let reason = value["error"]["errors"][0]["reason"].as_str().unwrap_or("");
            let code = match status {
                401 => "sign_in_expired",
                403 if reason == "insufficientPermissions" => "calendar_consent_required",
                403 if reason.to_ascii_lowercase().contains("limitexceeded") => "rate_limited",
                403 => "calendar_permission_denied",
                404 => "not_found",
                409 => "already_exists",
                // A list whose sync token is too old; for one event, an event already deleted.
                410 if method == "GET" => "sync_token_expired",
                410 => "not_found",
                412 => "revision_conflict",
                429 => "rate_limited",
                500..=599 => "calendar_provider_busy",
                _ => "calendar_provider_error",
            };
            // Google's own words are in English, speak of tokens and fields and may name an address: they only help to
            // choose ours.
            let said = value["error"]["message"].as_str().unwrap_or("");
            let written = status == 400 && method != "GET";
            return Err(AppError::new(code, match code {
                "sign_in_expired" => super::oauth::SIGN_IN_EXPIRED,
                "calendar_consent_required" => "Google Calendar needs your permission. Connect the calendar of this account again.",
                "rate_limited" => "Google Calendar limits the requests. Try again in a few minutes.",
                "calendar_permission_denied" if reason == "forbiddenForNonOrganizer" => "Only the organizer can change this event.",
                "calendar_permission_denied" if reason == "quotaExceeded" => "This account reached a limit of Google Calendar. Try again in a few hours.",
                "calendar_permission_denied" => "This account does not have permission to do this on this Google calendar.",
                "not_found" => "Google Calendar no longer has this item.",
                "already_exists" => "This event is already on Google Calendar.",
                "sync_token_expired" => "Google Calendar asks to read this calendar again from the start.",
                "revision_conflict" => "This event changed on Google Calendar. Open it again and retry.",
                "calendar_provider_busy" => "Google Calendar is not answering now. Try again in a moment.",
                _ if written && reason == "timeRangeEmpty" => "Event end must be after start",
                _ if written && said.contains("attendee") => "Invalid attendee address",
                _ if written => "Google Calendar did not accept these details. Check the times, the repetition and the guests.",
                _ => "Google Calendar rejected the operation",
            }));
        }
        Ok(value)
    }
    pub fn event_path(calendar: &str, event: Option<&str>) -> String {
        let path = format!("/calendars/{}/events", encode(calendar));
        match event {
            Some(id) => format!("{path}/{}", encode(id)),
            None => path,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    #[test]
    fn calendar_and_event_identifiers_are_encoded_as_path_components() {
        assert_eq!(
            GoogleCalendar::event_path("a/b@example.com", Some("../x")),
            "/calendars/a%2Fb%40example.com/events/..%2Fx"
        );
    }
    #[test]
    fn remote_conflicts_are_not_reported_as_success() {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let server = std::thread::spawn(move || {
            let (mut s, _) = listener.accept().unwrap();
            let mut buf = [0; 4096];
            let size = s.read(&mut buf).unwrap();
            let request = String::from_utf8_lossy(&buf[..size]).to_string();
            let body = r#"{"error":{"message":"Changed elsewhere"}}"#;
            write!(s,"HTTP/1.1 412 Precondition Failed\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",body.len()).unwrap();
            request
        });
        let gateway = GoogleCalendar {
            token: "synthetic-token".into(),
            base,
            authorization: None,
        };
        let err = gateway
            .request("GET", "/calendars/a/events/x", &[], None, None)
            .unwrap_err();
        assert_eq!(err.code, "revision_conflict");
        assert!(server.join().unwrap().contains("Bearer synthetic-token"));
    }
    /// Answers the given statuses and bodies, one connection each, and counts them.
    fn scripted(replies: Vec<(u16, &'static str)>) -> (GoogleCalendar, std::thread::JoinHandle<usize>) {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        listener.set_nonblocking(true).unwrap();
        let server = std::thread::spawn(move || {
            let mut answered = 0;
            for (status, body) in replies {
                let deadline = std::time::Instant::now() + Duration::from_secs(4);
                let mut stream = loop {
                    match listener.accept() {
                        Ok((stream, _)) => break stream,
                        Err(_) if std::time::Instant::now() < deadline => std::thread::sleep(Duration::from_millis(10)),
                        Err(_) => return answered,
                    }
                };
                stream.set_nonblocking(false).unwrap();
                let mut buf = [0; 4096];
                let _ = stream.read(&mut buf).unwrap();
                write!(stream, "HTTP/1.1 {status} X\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len()).unwrap();
                // Whatever is left of the request is read first: closing over it would reset the reply.
                stream.set_read_timeout(Some(Duration::from_secs(1))).unwrap();
                stream.shutdown(std::net::Shutdown::Write).unwrap();
                let _ = std::io::copy(&mut stream, &mut std::io::sink());
                answered += 1;
            }
            answered
        });
        (GoogleCalendar { token: "synthetic".into(), base, authorization: None }, server)
    }
    #[test]
    fn a_read_google_was_too_busy_for_is_asked_again_and_a_write_is_not() {
        let (api, server) = scripted(vec![
            (503, r#"{"error":{"message":"Backend Error"}}"#),
            (403, r#"{"error":{"message":"Rate Limit Exceeded","errors":[{"reason":"rateLimitExceeded"}]}}"#),
            (200, r#"{"items":[]}"#),
        ]);
        assert!(api.request("GET", "/x", &[], None, None).is_ok());
        assert_eq!(server.join().unwrap(), 3);
        let (api, server) = scripted(vec![(503, r#"{"error":{"message":"Backend Error"}}"#), (200, "{}")]);
        assert_eq!(api.request("POST", "/x", &[], None, None).unwrap_err().code, "calendar_provider_busy");
        assert_eq!(server.join().unwrap(), 1, "a creation whose answer was lost is never repeated blindly");
    }
    #[test]
    fn google_refusals_keep_their_meaning_and_not_their_words() {
        for (method, status, body, code) in [
            ("GET", 401, r#"{"error":{"message":"Invalid Credentials"}}"#, "sign_in_expired"),
            ("GET", 403, r#"{"error":{"message":"Insufficient Permission","errors":[{"reason":"insufficientPermissions"}]}}"#, "calendar_consent_required"),
            ("PATCH", 403, r#"{"error":{"message":"Forbidden","errors":[{"reason":"requiredAccessLevel"}]}}"#, "calendar_permission_denied"),
            ("GET", 410, r#"{"error":{"message":"Sync token is no longer valid"}}"#, "sync_token_expired"),
            ("DELETE", 410, r#"{"error":{"message":"Resource has been deleted"}}"#, "not_found"),
            ("PATCH", 403, r#"{"error":{"message":"Shared properties can only be changed by the organizer of the event.","errors":[{"reason":"forbiddenForNonOrganizer"}]}}"#, "calendar_permission_denied"),
            ("POST", 403, r#"{"error":{"message":"Calendar usage limits exceeded.","errors":[{"reason":"quotaExceeded"}]}}"#, "calendar_permission_denied"),
            ("POST", 400, r#"{"error":{"message":"Invalid attendee email.","errors":[{"reason":"invalid"}]}}"#, "calendar_provider_error"),
            ("POST", 400, r#"{"error":{"message":"Invalid recurrence rule.","errors":[{"reason":"invalid"}]}}"#, "calendar_provider_error"),
            ("POST", 409, r#"{"error":{"message":"The requested identifier already exists."}}"#, "already_exists"),
            ("PATCH", 412, r#"{"error":{"message":"Precondition Failed"}}"#, "revision_conflict"),
            ("POST", 429, r#"{"error":{"message":"Too Many Requests"}}"#, "rate_limited"),
            ("POST", 503, r#"{"error":{"message":"Backend Error"}}"#, "calendar_provider_busy"),
        ] {
            let (api, server) = scripted(vec![(status, body)]);
            let error = api.request(method, "/x", &[], None, None).unwrap_err();
            assert_eq!(error.code, code, "{method} {status}");
            assert_eq!(error.message == crate::oauth::SIGN_IN_EXPIRED, status == 401, "{method} {status}");
            let said = serde_json::from_str::<Value>(body).unwrap()["error"]["message"].as_str().unwrap().to_owned();
            assert!(!error.message.contains(&said), "{method} {status}: {}", error.message);
            server.join().unwrap();
        }
    }
    #[test]
    fn patch_sends_conditional_revision_and_notification_policy() {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let server = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            stream
                .set_read_timeout(Some(Duration::from_secs(5)))
                .unwrap();
            let mut bytes = Vec::new();
            let mut buffer = [0; 4096];
            loop {
                let n = stream.read(&mut buffer).unwrap();
                assert!(n > 0);
                bytes.extend_from_slice(&buffer[..n]);
                let request = String::from_utf8_lossy(&bytes);
                if let Some(end) = request.find("\r\n\r\n") {
                    let length = request[..end].lines().find_map(|line| {
                        line.to_ascii_lowercase()
                            .strip_prefix("content-length: ")
                            .and_then(|v| v.trim().parse::<usize>().ok())
                    });
                    let complete = if let Some(length) = length {
                        bytes.len() >= end + 4 + length
                    } else if request[..end]
                        .to_ascii_lowercase()
                        .contains("transfer-encoding: chunked")
                    {
                        bytes[end + 4..].ends_with(b"0\r\n\r\n")
                    } else {
                        true
                    };
                    if complete {
                        break;
                    }
                }
            }
            let body = r#"{"id":"e","etag":"v2"}"#;
            write!(stream,"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",body.len()).unwrap();
            // The JSON sender may split even a JSON property across HTTP
            // chunks. Assertions inspect decoded content, not chunk boundaries.
            let end = bytes
                .windows(4)
                .position(|part| part == b"\r\n\r\n")
                .unwrap()
                + 4;
            if String::from_utf8_lossy(&bytes[..end])
                .to_ascii_lowercase()
                .contains("transfer-encoding: chunked")
            {
                let mut position = end;
                let mut body = Vec::new();
                loop {
                    let line_end = position
                        + bytes[position..]
                            .windows(2)
                            .position(|part| part == b"\r\n")
                            .unwrap();
                    let size = usize::from_str_radix(
                        std::str::from_utf8(&bytes[position..line_end]).unwrap(),
                        16,
                    )
                    .unwrap();
                    if size == 0 {
                        break;
                    }
                    position = line_end + 2;
                    body.extend_from_slice(&bytes[position..position + size]);
                    position += size + 2;
                }
                bytes.truncate(end);
                bytes.extend(body);
            }
            String::from_utf8(bytes).unwrap()
        });
        let api = GoogleCalendar {
            token: "synthetic".into(),
            base,
            authorization: None,
        };
        let result = api
            .request(
                "PATCH",
                "/calendars/primary/events/e",
                &[("sendUpdates", "all".into())],
                Some(&serde_json::json!({"summary":"Changed"})),
                Some("\"v1\""),
            )
            .unwrap();
        assert_eq!(result["etag"], "v2");
        let sent = server.join().unwrap();
        assert!(sent.starts_with("PATCH /calendars/primary/events/e?sendUpdates=all "));
        assert!(sent.to_ascii_lowercase().contains("if-match: \"v1\""));
        let body = sent
            .split_once("\r\n\r\n")
            .expect("Captured HTTP request has headers")
            .1;
        let payload: Value = serde_json::from_str(body).unwrap_or_else(|error| {
            panic!("Captured PATCH body is not JSON: {error}; request={sent:?}")
        });
        assert_eq!(
            payload,
            serde_json::json!({"summary":"Changed"}),
            "Captured request: {sent:?}"
        );
    }
    #[test]
    fn every_provider_effect_revalidates_authorization_before_network() {
        use std::sync::atomic::{AtomicUsize, Ordering};
        let checks = Arc::new(AtomicUsize::new(0));
        let count = checks.clone();
        let api = GoogleCalendar::new("unused".into()).with_authorization(Arc::new(move || {
            count.fetch_add(1, Ordering::SeqCst);
            Err(AppError::new("permission_denied", "Revoked"))
        }));
        for method in ["GET", "POST"] {
            assert_eq!(
                api.request(method, "/unused", &[], None, None)
                    .unwrap_err()
                    .code,
                "permission_denied"
            );
        }
        assert_eq!(checks.load(Ordering::SeqCst), 2);
    }
}
