//! Several reads in one trip: `multipart/mixed` with an HTTP request for each part
//! (developers.google.com/workspace/gmail/api/guides/batch, read on 27 December 2026). An answer 200 says nothing about
//! its parts: each has a status of its own, and is recognized by its `Content-ID`, never by its place.

pub const CONTENT_TYPE: &str = "multipart/mixed; boundary=qamille_batch";
const BOUNDARY: &str = "qamille_batch";

/// `paths` begin with `/gmail/v1/` and hold only checked identifiers, so none can hold the boundary.
pub fn encode(paths: &[String]) -> Vec<u8> {
    let mut text = String::new();
    for (index, path) in paths.iter().enumerate() {
        text.push_str(&format!("--{BOUNDARY}\r\nContent-Type: application/http\r\nContent-ID: <item-{index}>\r\n\r\nGET {path}\r\n\r\n"));
    }
    text.push_str(&format!("--{BOUNDARY}--\r\n"));
    text.into_bytes()
}

#[derive(Debug, PartialEq)]
pub struct Part {
    /// The place of its request in [`encode`].
    pub index: usize,
    pub status: u16,
    headers: Vec<(String, String)>,
    pub body: Vec<u8>,
}
impl Part {
    /// By its lower-case name.
    pub fn header(&self, name: &str) -> Option<String> {
        self.headers.iter().find(|(known, _)| known == name).map(|(_, value)| value.clone())
    }
}

/// The parts that can be read; `None` when this is no batch answer. One cut short or left out is not among them.
pub fn decode(content_type: &str, body: &[u8]) -> Option<Vec<Part>> {
    let boundary = content_type.split(';').find_map(|item| item.trim().strip_prefix("boundary="))?.trim_matches('"');
    let text = String::from_utf8_lossy(body);
    Some(text.split(&format!("--{boundary}")).skip(1).take_while(|part| !part.starts_with("--")).filter_map(part).collect())
}

fn part(text: &str) -> Option<Part> {
    let headers = |text: &str| -> Vec<(String, String)> {
        text.lines().filter_map(|line| line.split_once(':')).map(|(name, value)| (name.trim().to_ascii_lowercase(), value.trim().to_owned())).collect()
    };
    let (outer, http) = text.trim_start().split_once("\r\n\r\n")?;
    let id = headers(outer).into_iter().find(|(name, _)| name == "content-id")?.1;
    let index = id.trim_matches(['<', '>']).strip_prefix("response-item-")?.parse().ok()?;
    let (head, body) = http.split_once("\r\n\r\n").unwrap_or((http.trim_end(), ""));
    let (status, head) = head.split_once("\r\n").unwrap_or((head, ""));
    let status = status.split_whitespace().nth(1)?.parse().ok()?;
    Some(Part { index, status, headers: headers(head), body: body.trim_end().as_bytes().to_vec() })
}
