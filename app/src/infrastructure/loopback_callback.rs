//! One bounded loop for the browser return used by both sign-in flows.
use std::{
    collections::VecDeque,
    io::{self, Read, Write},
    net::{TcpListener, TcpStream},
    time::{Duration, Instant},
};

const MAX_PEERS: usize = 32;
const MAX_LINE: usize = 8 * 1024;
const LINE_DEADLINE: Duration = Duration::from_secs(5);
const POLL: Duration = Duration::from_millis(25);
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

pub(super) fn wait<T>(
    listener: &TcpListener,
    wait: Duration,
    cancelled: impl Fn() -> bool,
    callback: impl Fn(&str) -> Option<(T, String)>,
) -> Result<T, WaitError> {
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
                        if let Some((result, response)) = std::str::from_utf8(&peer.line).ok()
                            .filter(|line| peer.line.len() <= MAX_LINE && valid_return(line))
                            .and_then(&callback)
                        {
                            let _ = peer.stream.write_all(response.as_bytes());
                            return Ok(result);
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
        std::thread::sleep(POLL);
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
}
