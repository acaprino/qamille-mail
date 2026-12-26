//! One buffer and one failure state for standard and extension commands.
use super::protocol;
use std::sync::atomic::{AtomicBool, Ordering};
use std::{
    io::{self, BufRead, BufReader, Read, Write},
    ops::{Deref, DerefMut},
    sync::{Arc, Mutex},
};

const OUT_OF_STEP: &str = "The mail server did not finish its answer. Try again.";
/// How long the answer to the goodbye is waited for. The work is over and the server has confirmed it, but for hours IMAP let the
/// whole 30 seconds of a read pass here (two real mailboxes, December 2026).
const GOODBYE: std::time::Duration = std::time::Duration::from_secs(2);

pub(crate) struct LineStream<T>(Arc<Mutex<BufReader<T>>>, Arc<AtomicBool>);
impl<T> LineStream<T> {
    /// The answer may still come. Read as the one of the next command it makes imap panic, so nothing else uses this connection.
    fn out_of_step(&self, error: &io::Error) {
        if error.kind() != io::ErrorKind::Interrupted {
            self.1.store(true, Ordering::Relaxed);
        }
    }
}
impl<T: Read> Read for LineStream<T> {
    fn read(&mut self, out: &mut [u8]) -> io::Result<usize> {
        if self.1.load(Ordering::Relaxed) {
            return Err(io::Error::other(OUT_OF_STEP));
        }
        let mut reader = self
            .0
            .lock()
            .map_err(|_| io::Error::other("IMAP stream lock failed"))?;
        let available = reader.fill_buf().inspect_err(|error| self.out_of_step(error))?;
        if available.is_empty() { self.1.store(true, Ordering::Relaxed); }
        let len = available
            .iter()
            .position(|b| *b == b'\n')
            .map_or(available.len(), |n| n + 1)
            .min(out.len());
        out[..len].copy_from_slice(&available[..len]);
        reader.consume(len);
        Ok(len)
    }
}
impl<T: Write> Write for LineStream<T> {
    fn write(&mut self, bytes: &[u8]) -> io::Result<usize> {
        if self.1.load(Ordering::Relaxed) {
            return Err(io::Error::other(OUT_OF_STEP));
        }
        self.0
            .lock()
            .map_err(|_| io::Error::other("IMAP stream lock failed"))?
            .get_mut()
            .write(bytes)
            .inspect_err(|error| self.out_of_step(error))
    }
    fn flush(&mut self) -> io::Result<()> {
        self.0
            .lock()
            .map_err(|_| io::Error::other("IMAP stream lock failed"))?
            .get_mut()
            .flush().inspect_err(|error| self.out_of_step(error))
    }
}

pub(crate) trait Allowance: Send + Sync {
    fn reserve(&self, bytes: u64) -> Result<(), String>;
}

pub(crate) struct Extensions<T> {
    pub(crate) budget: Option<Arc<dyn Allowance>>,
    stream: Arc<Mutex<BufReader<T>>>,
    counter: Arc<Mutex<u64>>,
    poisoned: Arc<AtomicBool>,
}
impl<T> Clone for Extensions<T> {
    fn clone(&self) -> Self {
        Self {
            budget: self.budget.clone(),
            stream: self.stream.clone(),
            counter: self.counter.clone(),
            poisoned: self.poisoned.clone(),
        }
    }
}
impl<T: Read + Write> Extensions<T> {
    /// Sends one command and consumes every response up to its tagged completion.
    pub(crate) fn run(&self, command: &str, mut untagged: impl FnMut(&[&str])) -> Result<(), String> {
        self.exchange(command, None, |line| {
            let Ok(line) = std::str::from_utf8(line) else { return Err("Invalid IMAP extension response".to_string()) };
            let words: Vec<_> = line
                .split(|c: char| c.is_ascii_whitespace() || c == '(' || c == ')')
                .filter(|p| !p.is_empty())
                .collect();
            untagged(&words);
            Ok(())
        })
    }
    /// Reads one response line, with the bytes of any literal it carries.
    fn read_line(stream: &mut BufReader<T>, total: &mut usize) -> Result<Vec<u8>, String> {
        let mut line = Vec::new();
        loop {
            let start = line.len();
            let read = stream
                .by_ref()
                .take(64 * 1024 + 1)
                .read_until(b'\n', &mut line)
                .map_err(|e| e.to_string())?;
            *total += read;
            if read == 0 {
                return Err("IMAP closed the extension response before completion".into());
            }
            if !line.ends_with(b"\r\n") {
                return Err("IMAP extension response ended with an incomplete line".into());
            }
            if read > 64 * 1024 || *total > 8 * 1024 * 1024 {
                return Err("IMAP extension response exceeded its safety limit".into());
            }
            // A literal's bytes may hold CRLF or a tag; keep them inside this response.
            let Some(size) = literal_size(&line[start..]) else { return Ok(line) };
            if size > 8 * 1024 * 1024 - *total {
                return Err("IMAP extension response exceeded its safety limit".into());
            }
            let before = line.len();
            stream.by_ref().take(size as u64).read_to_end(&mut line).map_err(|e| e.to_string())?;
            if line.len() - before != size {
                return Err("IMAP closed the extension response before completion".into());
            }
            *total += size;
        }
    }
    /// Sends `command`, followed by `literal` as an IMAP literal (`{n}`, after the
    /// server's `+` continuation) when there is one, and hands every untagged
    /// line, literals included, to `untagged` until the tagged completion.
    pub(crate) fn exchange(
        &self,
        command: &str,
        literal: Option<&[u8]>,
        mut untagged: impl FnMut(&[u8]) -> Result<(), String>,
    ) -> Result<(), String> {
        let mut counter = self
            .counter
            .lock()
            .map_err(|_| "IMAP extension lock failed")?;
        if self.poisoned.swap(true, Ordering::Relaxed) {
            return Err(OUT_OF_STEP.into());
        }
        *counter += 1;
        let tag = format!("imapx{}", *counter);
        let mut stream = self.stream.lock().map_err(|_| "IMAP stream lock failed")?;
        let mut total = 0;
        let started = std::time::Instant::now();
        let tagged = |line: &[u8]| {
            line.strip_prefix(tag.as_bytes()).filter(|rest| rest.first() == Some(&b' ')).map(|rest| {
                let status = String::from_utf8_lossy(rest).trim().to_ascii_uppercase();
                status.split_ascii_whitespace().next() == Some("OK")
            })
        };
        match literal {
            None => {
                write!(stream.get_mut(), "{tag} {command}\r\n").map_err(|e| e.to_string())?;
                stream.get_mut().flush().map_err(|e| e.to_string())?;
            }
            Some(bytes) => {
                write!(stream.get_mut(), "{tag} {command} {{{}}}\r\n", bytes.len()).map_err(|e| e.to_string())?;
                stream.get_mut().flush().map_err(|e| e.to_string())?;
                loop {
                    if started.elapsed() > std::time::Duration::from_secs(30) {
                        return Err("IMAP extension response did not complete in time".into());
                    }
                    let line = Self::read_line(&mut stream, &mut total)?;
                    if line.starts_with(b"+") {
                        break;
                    }
                    if let Some(ok) = tagged(&line) {
                        self.poisoned.store(false, Ordering::Relaxed);
                        let _ = ok;
                        return Err("IMAP rejected the extension request".into());
                    }
                    if !line.starts_with(b"* ") || line[2..].to_ascii_uppercase().starts_with(b"BYE") {
                        return Err("Unexpected IMAP extension completion".into());
                    }
                    untagged(&line)?;
                }
                stream.get_mut().write_all(bytes).map_err(|e| e.to_string())?;
                stream.get_mut().write_all(b"\r\n").map_err(|e| e.to_string())?;
                stream.get_mut().flush().map_err(|e| e.to_string())?;
            }
        }
        // A reply line the caller cannot read fails this command only: the rest
        // of the response is still consumed, so the session stays usable.
        let mut unreadable = None;
        loop {
            if started.elapsed() > std::time::Duration::from_secs(30) {
                return Err("IMAP extension response did not complete in time".into());
            }
            let line = Self::read_line(&mut stream, &mut total)?;
            if let Some(ok) = tagged(&line) {
                self.poisoned.store(false, Ordering::Relaxed);
                if !ok {
                    return Err("IMAP rejected the extension request".into());
                }
                return unreadable.map_or(Ok(()), Err);
            }
            if !line.starts_with(b"* ") || line[2..].to_ascii_uppercase().starts_with(b"BYE") {
                return Err("Unexpected IMAP extension completion".into());
            }
            if unreadable.is_none() {
                if let Err(error) = untagged(&line) {
                    unreadable = Some(error);
                }
            }
        }
    }
    pub(crate) fn drain_reply(&self, failed: &[u8]) -> Result<(), String> {
        let mut stream = self.stream.lock().map_err(|_| "IMAP stream lock failed")?;
        // Until the completion is read nobody else may use this connection.
        self.poisoned.store(true, Ordering::Relaxed);
        if let Some(size) = literal_size(failed) {
            let skipped = io::copy(&mut stream.by_ref().take(size as u64), &mut io::sink()).map_err(|e| e.to_string())?;
            if skipped != size as u64 {
                return Err("The mail server closed the connection during a reply".into());
            }
            Self::read_line(&mut stream, &mut 0)?;
        }
        while Self::read_line(&mut stream, &mut 0)?.starts_with(b"* ") {}
        self.poisoned.store(false, Ordering::Relaxed);
        Ok(())
    }
}

/// Size of an IMAP literal (`{n}` or `{n+}`) that ends a response line.
fn literal_size(line: &[u8]) -> Option<usize> {
    let line = line.strip_suffix(b"}\r\n")?;
    let open = line.iter().rposition(|b| *b == b'{')?;
    let digits = line[open + 1..].strip_suffix(b"+").unwrap_or(&line[open + 1..]);
    if digits.is_empty() || !digits.iter().all(u8::is_ascii_digit) {
        return None;
    }
    std::str::from_utf8(digits).ok()?.parse().ok()
}

pub(crate) struct Session<T: Read + Write> {
    inner: protocol::Session<LineStream<T>>,
    pub(crate) extensions: Extensions<T>,
    /// The connection itself, for the time a goodbye may take.
    pub(crate) socket: Option<fn(&T) -> &std::net::TcpStream>,
}
impl<T: Read + Write> Session<T> {
    /// `sign_in` starts from the server's greeting.
    pub(crate) fn open<E>(stream: T, sign_in: impl FnOnce(protocol::Client<LineStream<T>>) -> Result<protocol::Session<LineStream<T>>, E>) -> Result<Self, E> {
        let stream = Arc::new(Mutex::new(BufReader::new(stream)));
        let poisoned = Arc::new(AtomicBool::new(false));
        let inner = sign_in(protocol::Client::new(LineStream(stream.clone(), poisoned.clone())))?;
        Ok(Self {
            inner,
            extensions: Extensions {
                budget: None,
                stream,
                counter: Arc::new(Mutex::new(0)),
                poisoned,
            },
            socket: None,
        })
    }
    /// Says goodbye. imap's own `logout` panics when a command that failed half way left its answer to read.
    pub(crate) fn logout(&mut self) -> Result<(), String> {
        if let (Some(socket), Ok(stream)) = (self.socket, self.extensions.stream.lock()) {
            let socket = socket(stream.get_ref());
            let _ = socket.set_read_timeout(Some(GOODBYE));
            let _ = socket.set_write_timeout(Some(GOODBYE));
        }
        self.extensions.run("LOGOUT", |_| {})
    }
}
impl<T: Read + Write> Deref for Session<T> {
    type Target = protocol::Session<LineStream<T>>;
    fn deref(&self) -> &Self::Target {
        &self.inner
    }
}
impl<T: Read + Write> DerefMut for Session<T> {
    fn deref_mut(&mut self) -> &mut Self::Target {
        &mut self.inner
    }
}
