//! Seekable audio for the main WebView. A playback token never names a filesystem path.
use qamille::application::{
    AppError, AppResult,
    meetings::{MeetingPlayback, PLAYBACK_RANGE_BYTES},
};
use std::{collections::VecDeque, sync::{Arc, Mutex}};
use tauri::{
    UriSchemeContext, UriSchemeResponder, Wry,
    http::{Method, Request, Response, StatusCode, header},
};

const SCHEME: &str = "meeting-audio";
const BASE: &str = if cfg!(windows) { "http://meeting-audio.localhost/" } else { "meeting-audio://localhost/" };
const MAX_PLAYBACKS: usize = 4;
static PLAYBACKS: Mutex<VecDeque<Arc<MeetingPlayback>>> = Mutex::new(VecDeque::new());

pub fn open(playback: MeetingPlayback) -> AppResult<String> {
    let url = format!("{BASE}{}", playback.token);
    let mut playbacks = PLAYBACKS.lock().map_err(|_| AppError::storage("Cannot open the audio player"))?;
    if playbacks.len() == MAX_PLAYBACKS {
        playbacks.pop_front();
    }
    playbacks.push_back(Arc::new(playback));
    Ok(url)
}

pub fn release(uri: &str) {
    if let Some(token) = uri.strip_prefix(BASE) {
        if let Ok(mut playbacks) = PLAYBACKS.lock() {
            playbacks.retain(|playback| playback.token != token);
        }
    }
}

pub fn register(builder: tauri::Builder<Wry>) -> tauri::Builder<Wry> {
    builder.register_asynchronous_uri_scheme_protocol(SCHEME, serve)
}

fn serve(context: UriSchemeContext<'_, Wry>, request: Request<Vec<u8>>, responder: UriSchemeResponder) {
    // Tokens originate in main-window IPC. The reminder WebView cannot use them.
    // Media element requests need no CORS grant, and an explicit foreign origin is rejected.
    let foreign_origin = request.headers().get(header::ORIGIN).is_some_and(|origin| {
        let expected = crate::native_feel::app_page(context.app_handle(), "index.html")
            .map(|url| url.origin().ascii_serialization());
        let origin = origin.to_str().ok();
        origin.is_none() || (origin != expected.as_deref() && (cfg!(windows) || origin != Some("tauri://localhost")))
    });
    if context.webview_label() != "main" || request.uri().query().is_some() || foreign_origin {
        responder.respond(empty(StatusCode::NOT_FOUND));
        return;
    }
    let token = request.uri().path().trim_start_matches('/');
    let playback = PLAYBACKS.lock().ok()
        .and_then(|playbacks| playbacks.iter().find(|playback| playback.token == token).cloned());
    let Some(playback) = playback else {
        responder.respond(empty(StatusCode::NOT_FOUND));
        return;
    };
    let _task = tauri::async_runtime::spawn_blocking(move || {
        responder.respond(audio_response(&request, &playback));
    });
}

fn empty(status: StatusCode) -> Response<Vec<u8>> {
    let mut response = Response::new(Vec::new());
    *response.status_mut() = status;
    response
}

fn audio_response(request: &Request<Vec<u8>>, playback: &MeetingPlayback) -> Response<Vec<u8>> {
    let total = playback.total_bytes();
    let response = Response::builder()
        .header(header::CONTENT_TYPE, "audio/wav")
        .header(header::ACCEPT_RANGES, "bytes")
        .header(header::CACHE_CONTROL, "no-store")
        .header(header::X_CONTENT_TYPE_OPTIONS, "nosniff");
    if request.method() == Method::HEAD {
        return response.header(header::CONTENT_LENGTH, total.to_string()).body(Vec::new())
            .unwrap_or_else(|_| empty(StatusCode::INTERNAL_SERVER_ERROR));
    }
    if request.method() != Method::GET {
        return empty(StatusCode::METHOD_NOT_ALLOWED);
    }

    let range = request.headers().get(header::RANGE);
    let bounds = match range {
        Some(value) => value.to_str().ok().and_then(|value| byte_range(value, total)),
        None => Some((0, total.min(PLAYBACK_RANGE_BYTES))),
    };
    let Some((start, end)) = bounds else {
        return response.status(StatusCode::RANGE_NOT_SATISFIABLE)
            .header(header::CONTENT_RANGE, format!("bytes */{total}")).body(Vec::new())
            .unwrap_or_else(|_| empty(StatusCode::INTERNAL_SERVER_ERROR));
    };
    let Ok(bytes) = playback.read_bytes(start, end) else {
        return empty(StatusCode::GONE);
    };
    let response = if range.is_some() || end < total {
        response.status(StatusCode::PARTIAL_CONTENT)
            .header(header::CONTENT_RANGE, format!("bytes {start}-{}/{total}", end - 1))
    } else {
        response
    };
    response.header(header::CONTENT_LENGTH, bytes.len().to_string()).body(bytes)
        .unwrap_or_else(|_| empty(StatusCode::INTERNAL_SERVER_ERROR))
}

fn byte_range(value: &str, total: u64) -> Option<(u64, u64)> {
    let (first, last) = value.strip_prefix("bytes=")?.split_once('-')?;
    let (start, end) = if first.is_empty() {
        let suffix: u64 = last.parse().ok()?;
        (total.saturating_sub(suffix), total)
    } else {
        let start: u64 = first.parse().ok()?;
        let end = if last.is_empty() { total } else { u64::saturating_add(last.parse().ok()?, 1).min(total) };
        (start, end)
    };
    (start < end).then_some((start, end.min(start.saturating_add(PLAYBACK_RANGE_BYTES))))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn single_audio_ranges_are_bounded_and_seekable() {
        let total = 2_000_000;
        assert_eq!(byte_range("bytes=500-901", total), Some((500, 902)));
        assert_eq!(byte_range("bytes=500-", total), Some((500, 500 + PLAYBACK_RANGE_BYTES)));
        assert_eq!(byte_range("bytes=-500", total), Some((total - 500, total)));
        assert_eq!(byte_range("bytes=2000000-", total), None);
        assert_eq!(byte_range("bytes=0-8,20-200", total), None);
    }
}
