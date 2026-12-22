//! One bounded loop for the browser return used by both sign-in flows. The address keeps answering for a while after
//! the wait ends: a browser that loads the page again, or comes back late, reads what happened and not a refused
//! connection.
use std::{
    collections::VecDeque,
    io::{self, Read, Write},
    net::{Shutdown, TcpListener, TcpStream},
    time::{Duration, Instant},
};

const MAX_PEERS: usize = 32;
const MAX_LINE: usize = 8 * 1024;
const LINE_DEADLINE: Duration = Duration::from_secs(5);
const POLL: Duration = Duration::from_millis(25);
/// How long the address answers after the wait, and how often it looks: nobody waits for that answer.
const LATE: Duration = Duration::from_secs(600);
const LATE_POLL: Duration = Duration::from_millis(200);
/// How long a browser that got its page may take to close the connection.
const CLOSE: Duration = Duration::from_secs(1);
const ENDED: &str = "Questo accesso è già finito: torna a Qamille e, se serve, riprova da lì. / This sign-in has already ended: go back to Qamille and, if needed, try again from there.";
const NOT_FOUND: &str = "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";

pub(super) enum WaitError {
    Open(io::Error),
    Accept(io::Error),
    Cancelled,
    Timeout,
}

struct Peer {
    stream: TcpStream,
    line: Vec<u8>,
    expires: Instant,
}

/// The page the browser shows at the end, as a whole HTTP answer.
pub(super) fn page(text: &str) -> String {
    let body = format!("<!doctype html><meta charset=utf-8><title>Qamille</title><body style=\"font-family:sans-serif;margin:3em\">{text}");
    format!(
        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Security-Policy: default-src 'none'; style-src 'unsafe-inline'\r\nReferrer-Policy: no-referrer\r\nCache-Control: no-store\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    )
}

/// Waits for the return `callback` recognises: it gives the result and the answer for the browser.
pub(super) fn wait<T>(
    listener: &TcpListener,
    wait: Duration,
    cancelled: impl Fn() -> bool,
    callback: impl Fn(&str) -> Option<(T, String)>,
) -> Result<T, WaitError> {
    let ended = serve(listener, wait, POLL, cancelled, |line| callback(line).map(|(result, answer)| (Some(result), answer)));
    let (result, answer) = match ended {
        Ok((result, answer)) => (Ok(result), answer),
        Err(error) => (Err(error), page(ENDED)),
    };
    if let Ok(listener) = listener.try_clone() {
        let _ = std::thread::Builder::new().name("qamille-late-return".into()).spawn(move || {
            let _ = serve::<()>(&listener, LATE, LATE_POLL, || false, |_| Some((None, answer.clone())));
        });
    }
    result
}

/// Answers the browser until `callback` gives a result, with the answer that went with it.
fn serve<T>(
    listener: &TcpListener,
    wait: Duration,
    poll: Duration,
    cancelled: impl Fn() -> bool,
    callback: impl Fn(&str) -> Option<(Option<T>, String)>,
) -> Result<(T, String), WaitError> {
    listener.set_nonblocking(true).map_err(WaitError::Open)?;
    let deadline = Instant::now() + wait;
    let mut peers = VecDeque::<Peer>::new();
    loop {
        if cancelled() {
            return Err(WaitError::Cancelled);
        }
        let now = Instant::now();
        if now >= deadline {
            return Err(WaitError::Timeout);
        }
        // Every peer is served once per turn; silent sockets never own a worker or block a valid callback.
        for _ in 0..peers.len() {
            let Some(mut peer) = peers.pop_front() else { break };
            if now >= peer.expires {
                continue;
            }
            let mut input = [0; 1024];
            match peer.stream.read(&mut input) {
                Ok(0) => continue,
                Ok(size) => {
                    if let Some(newline) = input[..size].iter().position(|byte| *byte == b'\n') {
                        peer.line.extend_from_slice(&input[..=newline]);
                        if let Some((result, answer)) = std::str::from_utf8(&peer.line).ok()
                            .filter(|line| peer.line.len() <= MAX_LINE && valid_return(line))
                            .and_then(&callback)
                        {
                            send(peer.stream, &answer);
                            if let Some(result) = result {
                                return Ok((result, answer));
                            }
                            continue;
                        }
                        let _ = peer.stream.write_all(NOT_FOUND.as_bytes());
                        continue;
                    }
                    peer.line.extend_from_slice(&input[..size]);
                    if peer.line.len() >= MAX_LINE {
                        continue;
                    }
                }
                Err(error) if matches!(error.kind(), io::ErrorKind::WouldBlock | io::ErrorKind::Interrupted) => {}
                Err(_) => continue,
            }
            peers.push_back(peer);
        }
        for _ in 0..MAX_PEERS {
            match listener.accept() {
                Ok((stream, _)) => {
                    if stream.set_nonblocking(true).is_err() {
                        continue;
                    }
                    if peers.len() == MAX_PEERS {
                        peers.pop_front();
                    }
                    peers.push_back(Peer { stream, line: Vec::new(), expires: now + LINE_DEADLINE });
                }
                Err(error) if error.kind() == io::ErrorKind::WouldBlock => break,
                Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
                Err(error) => return Err(WaitError::Accept(error)),
            }
        }
        std::thread::sleep(poll);
    }
}

/// Sends the page and lets the browser close. A socket closed with part of the request still unread is reset, and
/// Windows then drops the page the browser had not read yet: the headers of a request do not fit one read.
fn send(mut stream: TcpStream, answer: &str) {
    let deadline = Instant::now() + CLOSE;
    if stream.write_all(answer.as_bytes()).is_err() || stream.shutdown(Shutdown::Write).is_err() {
        return;
    }
    let mut rest = [0; 4096];
    while Instant::now() < deadline {
        match stream.read(&mut rest) {
            Ok(0) => return,
            Ok(_) => {}
            Err(error) if matches!(error.kind(), io::ErrorKind::WouldBlock | io::ErrorKind::Interrupted) => std::thread::sleep(POLL),
            Err(_) => return,
        }
    }
}

fn valid_return(line: &str) -> bool {
    let mut parts = line.split_ascii_whitespace();
    parts.next() == Some("GET")
        && parts.next().is_some_and(|target| target.starts_with("/?"))
        && matches!(parts.next(), Some("HTTP/1.0" | "HTTP/1.1"))
        && parts.next().is_none()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_request_line_over_the_limit_never_reaches_the_callback() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let mut browser = TcpStream::connect(listener.local_addr().unwrap()).unwrap();
        let oversized = format!("GET /?code={} HTTP/1.1\r\n\r\n", "a".repeat(MAX_LINE));
        browser.write_all(oversized.as_bytes()).unwrap();
        assert!(matches!(
            wait::<()>(&listener, Duration::from_secs(1), || false, |_| {
                panic!("a line over the limit must be dropped")
            }),
            Err(WaitError::Timeout)
        ));
    }

    /// What a browser reads at the address, sending a request longer than one read.
    fn browse(port: u16) -> io::Result<String> {
        let mut browser = TcpStream::connect(("127.0.0.1", port))?;
        browser.write_all(format!("GET /?code=C1 HTTP/1.1\r\nCookie: {}\r\n\r\n", "a".repeat(6000)).as_bytes())?;
        // The page is read after the other side has done its part, as a busy browser does.
        std::thread::sleep(Duration::from_millis(300));
        let mut answer = String::new();
        browser.read_to_string(&mut answer)?;
        Ok(answer)
    }

    #[test]
    fn a_long_request_gets_its_page_and_loading_it_again_does_too() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let browser = std::thread::spawn(move || browse(port));
        let code = wait(&listener, Duration::from_secs(10), || false, |line| line.contains("code=C1").then(|| ("C1", page("Signed in"))));
        assert!(matches!(code, Ok("C1")));
        assert!(browser.join().unwrap().unwrap().ends_with("Signed in"));
        drop(listener);
        assert!(browse(port).unwrap().ends_with("Signed in"), "the page loaded again");
    }

    #[test]
    fn a_browser_that_comes_back_late_is_told_the_sign_in_ended() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        assert!(matches!(wait::<()>(&listener, Duration::from_secs(10), || true, |_| None), Err(WaitError::Cancelled)));
        drop(listener);
        assert!(browse(port).unwrap().contains("This sign-in has already ended"));
    }
}
