//! The sacrificial parser process of the server (INV-11): document readers and image decoding
//! run in `qamille-server --parser-worker`, never in the process that holds the model. The
//! frame protocol is the one of the app's former `--embedding-worker`.
//!
//! A process that dies on a file may have died on its own: one fresh process decides whether
//! the file is at fault (one repetition, spec D2). A second death on the same file, or a reader
//! that runs past its budget, makes the file `document_unreadable`; the server and the model
//! stay up.

use std::io::Write;
use std::path::PathBuf;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, mpsc};
use std::time::{Duration, Instant};

use qamille_compute::frames::{self, Request, Response};

use super::{ComputeError, DOCUMENT_UNREADABLE};

#[cfg(any(target_os = "linux", windows))]
const PARSER_MEMORY_BYTES: usize = 1024 * 1024 * 1024;

/// The program of the parser process and its arguments.
#[derive(Clone, Debug)]
pub struct ParserCommand {
    pub program: PathBuf,
    pub args: Vec<String>,
}

impl ParserCommand {
    /// This same executable with `--parser-worker`.
    /// The process watches this server's PID and ends with it, even inside a stuck reader.
    pub fn current_exe() -> std::io::Result<Self> {
        #[cfg(target_os = "linux")]
        match super::parser_sandbox::available() {
            Ok(true) => {}
            Ok(false) => tracing::warn!("Syscall confinement for the document reader is unavailable on this Linux host"),
            Err(error) => tracing::error!(%error, "This Linux host prevents the document reader from installing its syscall filter"),
        }
        Ok(ParserCommand {
            program: std::env::current_exe()?,
            args: vec!["--parser-worker".to_owned(), "--parent".to_owned(), std::process::id().to_string()],
        })
    }
}

struct Process {
    /// Shared with [`ParserPool::shutdown`], which kills it without waiting for the slot.
    child: Arc<Mutex<ParserChild>>,
    input: ChildStdin,
    replies: mpsc::Receiver<std::io::Result<(Response, Vec<u8>)>>,
}

impl Process {
    fn exchange(
        &mut self,
        request: &Request,
        data: &[u8],
        timeout: Duration,
    ) -> Result<(Response, Vec<u8>), String> {
        let Self { child, input, replies } = self;
        let started = Instant::now();
        let expired = || "Embedding worker stopped or exceeded its time budget".to_owned();
        std::thread::scope(|scope| {
            let (sent, written) = mpsc::sync_channel(1);
            let writer = std::thread::Builder::new()
                .name("parser-request".to_owned())
                .spawn_scoped(scope, move || {
                    let result = frames::write_message(input, request, data).and_then(|()| input.flush());
                    let _ = sent.send(result);
                })
                .map_err(|error| error.to_string())?;
            let result = (|| {
                written.recv_timeout(timeout).map_err(|_| expired())?.map_err(|error| error.to_string())?;
                let remaining = timeout.saturating_sub(started.elapsed());
                replies.recv_timeout(remaining).map_err(|_| expired())?.map_err(|error| error.to_string())
            })();
            if result.is_err() {
                // Close both ends of a stuck worker's pipes before joining the writer.
                kill(child);
            }
            writer.join().map_err(|_| expired())?;
            result
        })
    }
}

struct ParserChild {
    child: Child,
    #[cfg(windows)]
    group: crate::process::ChildGroup,
    stopped: bool,
}

impl ParserChild {
    fn spawn(command: &mut Command) -> std::io::Result<Self> {
        #[cfg(unix)]
        {
            use std::os::unix::process::CommandExt;
            command.process_group(0);
            #[cfg(target_os = "linux")]
            // SAFETY: the post-fork closure only calls async-signal-safe getrlimit/setrlimit
            // with a pointer to a local value. It preserves any stricter inherited limit.
            unsafe {
                command.pre_exec(|| {
                    let mut limit = libc::rlimit { rlim_cur: 0, rlim_max: 0 };
                    if libc::getrlimit(libc::RLIMIT_AS, &mut limit) != 0 {
                        return Err(std::io::Error::last_os_error());
                    }
                    let bytes = (PARSER_MEMORY_BYTES as libc::rlim_t).min(limit.rlim_cur);
                    let limit = libc::rlimit { rlim_cur: bytes, rlim_max: bytes };
                    if libc::setrlimit(libc::RLIMIT_AS, &limit) != 0 {
                        return Err(std::io::Error::last_os_error());
                    }
                    Ok(())
                });
            }
        }
        #[cfg(windows)]
        let (child, group) = crate::process::ChildGroup::spawn_with_memory_limit(command, Some(PARSER_MEMORY_BYTES))?;
        #[cfg(not(windows))]
        let child = command.spawn()?;

        Ok(Self {
            child,
            #[cfg(windows)]
            group,
            stopped: false,
        })
    }

    fn stop(&mut self) {
        if self.stopped {
            return;
        }
        self.stopped = true;
        #[cfg(windows)]
        self.group.kill_all();
        #[cfg(unix)]
        // SAFETY: the child owns the process group and has not been reaped. The
        // group ID cannot be reused until after its leader has been waited for.
        unsafe {
            libc::kill(-(self.child.id() as libc::pid_t), libc::SIGKILL);
        }
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

impl Drop for ParserChild {
    fn drop(&mut self) {
        self.stop();
    }
}

fn kill(child: &Mutex<ParserChild>) {
    child.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).stop();
}

impl Drop for Process {
    fn drop(&mut self) {
        kill(&self.child);
    }
}

struct Slot {
    process: Option<Process>,
    last_used: Option<Instant>,
}

pub struct ParserPool {
    command: ParserCommand,
    slot: Mutex<Slot>,
    /// Budget of one file, as the embedding worker had.
    timeout: Duration,
    idle: Duration,
    current: Mutex<Option<Arc<Mutex<ParserChild>>>>,
    stopped: AtomicBool,
}

impl ParserPool {
    pub fn new(command: ParserCommand) -> Self {
        Self::with_timeout(command, Duration::from_secs(120))
    }

    pub fn with_timeout(command: ParserCommand, timeout: Duration) -> Self {
        ParserPool {
            command,
            slot: Mutex::new(Slot { process: None, last_used: None }),
            timeout,
            idle: Duration::from_secs(60),
            current: Mutex::new(None),
            stopped: AtomicBool::new(false),
        }
    }

    fn spawn(&self) -> std::io::Result<Process> {
        if self.stopped.load(Ordering::SeqCst) {
            return Err(std::io::Error::other("the server is stopping"));
        }
        let mut command = Command::new(&self.command.program);
        command.args(&self.command.args).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
        command.env_clear();
        #[cfg(target_os = "linux")]
        let report = self.command.args.first().is_some_and(|arg| arg == "--parser-worker");
        #[cfg(target_os = "linux")]
        if report {
            command.env(super::parser_sandbox::REPORT, "1");
            if super::parser_sandbox::allow_unsandboxed() {
                command.env(super::parser_sandbox::OVERRIDE, "1");
            }
        }
        #[cfg(windows)]
        if let Some(root) = std::env::var_os("SystemRoot") {
            command.env("SystemRoot", root);
        }
        let mut child = ParserChild::spawn(&mut command)?;
        let input = child.child.stdin.take().ok_or_else(|| std::io::Error::other("Embedding input unavailable"))?;
        let mut output = child.child.stdout.take().ok_or_else(|| std::io::Error::other("Embedding output unavailable"))?;
        let (sender, replies) = mpsc::sync_channel(1);
        std::thread::Builder::new().name("parser-replies".to_owned()).spawn(move || {
            #[cfg(target_os = "linux")]
            if report && !super::parser_sandbox::read_report(&mut output) {
                return;
            }
            loop {
                let reply = frames::read_frame(&mut output).and_then(|bytes| {
                    let response: Response = serde_json::from_slice(&bytes).map_err(std::io::Error::other)?;
                    let payload = frames::read_payload(&mut output, response.bytes)?;
                    Ok((response, payload))
                });
                let failed = reply.is_err();
                if sender.send(reply).is_err() || failed {
                    break;
                }
            }
        })?;
        let child = Arc::new(Mutex::new(child));
        let mut current = self.current.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        if self.stopped.load(Ordering::SeqCst) {
            return Err(std::io::Error::other("the server is stopping"));
        }
        *current = Some(Arc::clone(&child));
        Ok(Process { child, input, replies })
    }

    /// One request; the answer's own error (a reader that refused the file) is returned as
    /// `document_unreadable` with the reader's message.
    pub fn request(&self, kind: &str, name: &str, data: &[u8]) -> Result<(Response, Vec<u8>), ComputeError> {
        let request = Request { kind: kind.to_owned(), name: name.to_owned(), bytes: data.len() };
        let mut slot = self.slot.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        let started = Instant::now();
        let mut result: Result<(Response, Vec<u8>), String> = Err(String::new());
        for _ in 0..2 {
            if slot.process.is_none() {
                slot.process = Some(self.spawn().map_err(|error| ComputeError::Internal(format!("Cannot start the document reader: {error}")))?);
            }
            let process = slot.process.as_mut().expect("parser process");
            result = process.exchange(&request, data, self.timeout.saturating_sub(started.elapsed()));
            slot.last_used = Some(Instant::now());
            if result.is_ok() {
                break;
            }
            slot.process = None;
            // One repetition on a fresh process (the old one may have died on its own); a
            // reader that ran out of time is not given a second budget.
            if started.elapsed() >= self.timeout {
                break;
            }
        }
        match result {
            Ok((response, payload)) => match response.error {
                Some(error) => {
                    // A failed reader may leave large allocations behind.
                    slot.process = None;
                    Err(ComputeError::DocumentUnreadable(error))
                }
                None => Ok((response, payload)),
            },
            Err(_) => Err(ComputeError::DocumentUnreadable(DOCUMENT_UNREADABLE.to_owned())),
        }
    }

    pub fn release_idle(&self) {
        if let Ok(mut slot) = self.slot.try_lock()
            && slot.last_used.is_some_and(|at| at.elapsed() >= self.idle)
        {
            slot.process = None;
        }
    }

    /// Kills the parser process now, even one stuck in a reader (the server is stopping).
    pub fn shutdown(&self) {
        self.stopped.store(true, Ordering::SeqCst);
        let current = self.current.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).take();
        if let Some(child) = current {
            kill(&child);
        }
    }

    /// Whether a parser process is running (for tests and diagnostics).
    pub fn running(&self) -> bool {
        self.pid().is_some()
    }

    /// The running parser process, if any (for tests and diagnostics).
    pub fn pid(&self) -> Option<u32> {
        let slot = self.slot.lock().ok()?;
        let child = slot.process.as_ref()?.child.lock().ok()?;
        Some(child.child.id())
    }
}
