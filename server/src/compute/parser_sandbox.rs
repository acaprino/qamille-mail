//! Linux syscall policy for the in-memory document and image reader. The executable
//! and the parent watcher are already initialized when this filter is installed.

use std::io;

#[cfg(all(
    target_pointer_width = "64",
    target_endian = "little",
    any(target_arch = "x86_64", target_arch = "aarch64")
))]
mod filters {
    use super::io;
    use libc::{seccomp_data, sock_filter};
    use std::mem::{offset_of, size_of};

    // Linux UAPI audit.h and seccomp.h. This policy accepts the native 64-bit ABI only.
    #[cfg(target_arch = "x86_64")]
    const AUDIT_ARCH: u32 = 0xc000_003e;
    #[cfg(target_arch = "aarch64")]
    const AUDIT_ARCH: u32 = 0xc000_00b7;
    const SYSCALL: u32 = offset_of!(seccomp_data, nr) as u32;
    const ARCH: u32 = offset_of!(seccomp_data, arch) as u32;
    // On little-endian Linux, read the low word for int-valued syscall arguments.
    const ARG0: u32 = offset_of!(seccomp_data, args) as u32;
    const MMAP_FLAGS: u32 = ARG0 + 3 * size_of::<u64>() as u32;
    const LOAD_WORD_ABSOLUTE: u16 = (libc::BPF_LD | libc::BPF_W | libc::BPF_ABS) as u16;
    const JUMP_IF_EQUAL: u16 = (libc::BPF_JMP | libc::BPF_JEQ | libc::BPF_K) as u16;
    const JUMP_IF_GREATER: u16 = (libc::BPF_JMP | libc::BPF_JGT | libc::BPF_K) as u16;
    const JUMP_IF_BIT_SET: u16 = (libc::BPF_JMP | libc::BPF_JSET | libc::BPF_K) as u16;
    const RETURN: u16 = (libc::BPF_RET | libc::BPF_K) as u16;
    const DENY: u32 = libc::SECCOMP_RET_ERRNO | libc::EPERM as u32;

    fn instruction(code: u16, k: u32, jt: u8, jf: u8) -> sock_filter {
        sock_filter { code, jt, jf, k }
    }

    fn load(offset: u32) -> sock_filter {
        instruction(LOAD_WORD_ABSOLUTE, offset, 0, 0)
    }

    fn verdict(action: u32) -> sock_filter {
        instruction(RETURN, action, 0, 0)
    }

    fn allowlist() -> Vec<sock_filter> {
        let allow = libc::SECCOMP_RET_ALLOW;
        let mut filter = vec![
            load(ARCH),
            instruction(JUMP_IF_EQUAL, AUDIT_ARCH, 1, 0),
            verdict(libc::SECCOMP_RET_KILL_PROCESS),
            load(SYSCALL),
        ];
        // Only standard IO descriptors can be read from or written to, even if a
        // future caller forgets to close other descriptors before exec.
        for syscall in [libc::SYS_read, libc::SYS_readv, libc::SYS_write, libc::SYS_writev, libc::SYS_fstat] {
            filter.extend([
                instruction(JUMP_IF_EQUAL, syscall as u32, 0, 4),
                load(ARG0),
                instruction(JUMP_IF_GREATER, 2, 1, 0),
                verdict(allow),
                verdict(DENY),
            ]);
        }
        filter.extend([
            instruction(JUMP_IF_EQUAL, libc::SYS_mmap as u32, 0, 4),
            load(MMAP_FLAGS),
            instruction(JUMP_IF_BIT_SET, libc::MAP_ANONYMOUS as u32, 0, 1),
            verdict(allow),
            verdict(DENY),
        ]);
        for syscall in [
            // Allocator and thread cleanup.
            libc::SYS_brk, libc::SYS_madvise, libc::SYS_mprotect, libc::SYS_mremap,
            libc::SYS_munmap, libc::SYS_futex, libc::SYS_sched_yield,
            // Pipe closure, entropy and the existing parent's watcher.
            libc::SYS_close, libc::SYS_getrandom, libc::SYS_getpid, libc::SYS_getppid,
            libc::SYS_gettid, libc::SYS_clock_gettime, libc::SYS_clock_nanosleep,
            libc::SYS_nanosleep, libc::SYS_restart_syscall,
            // Signal state and orderly process/thread exit.
            libc::SYS_rt_sigaction, libc::SYS_rt_sigprocmask, libc::SYS_rt_sigreturn,
            libc::SYS_sigaltstack, libc::SYS_exit, libc::SYS_exit_group,
        ] {
            filter.extend([
                instruction(JUMP_IF_EQUAL, syscall as u32, 0, 1),
                verdict(allow),
            ]);
        }
        filter.push(verdict(DENY));
        filter
    }

    pub(super) fn available() -> io::Result<bool> {
        // A kernel supporting TSYNC tries to copy the filter header and returns EFAULT.
        // This checks the same operation as install(), including any outer seccomp policy.
        // SAFETY: the kernel rejects the null user pointer without installing a filter.
        let result = unsafe {
            libc::syscall(
                libc::SYS_seccomp,
                libc::SECCOMP_SET_MODE_FILTER,
                libc::SECCOMP_FILTER_FLAG_TSYNC,
                std::ptr::null::<libc::sock_fprog>(),
            )
        };
        if result == -1 {
            let error = io::Error::last_os_error();
            return match error.raw_os_error() {
                Some(libc::EFAULT) => Ok(true),
                Some(libc::EINVAL | libc::ENOSYS) => Ok(false),
                _ => Err(error),
            };
        }
        Err(io::Error::other("Unexpected response to the parser filter capability check."))
    }

    pub(super) fn install() -> io::Result<()> {
        if !available()? {
            return Err(io::Error::other("seccomp unavailable"));
        }
        let mut filter = allowlist();
        let program = libc::sock_fprog {
            len: u16::try_from(filter.len()).map_err(io::Error::other)?,
            filter: filter.as_mut_ptr(),
        };
        // SAFETY: setting no_new_privs takes a scalar and only restricts this worker.
        // The initialized filter and its header remain valid while the kernel copies them.
        let result = unsafe {
            if libc::prctl(libc::PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0) != 0 {
                return Err(io::Error::last_os_error());
            }
            libc::syscall(
                libc::SYS_seccomp,
                libc::SECCOMP_SET_MODE_FILTER,
                libc::SECCOMP_FILTER_FLAG_TSYNC,
                &program as *const libc::sock_fprog,
            )
        };
        match result {
            0 => Ok(()),
            -1 => Err(io::Error::last_os_error()),
            _ => Err(io::Error::other("Could not apply the parser filter to every thread.")),
        }
    }
}

#[cfg(not(all(
    target_pointer_width = "64",
    target_endian = "little",
    any(target_arch = "x86_64", target_arch = "aarch64")
)))]
mod filters {
    use super::io;

    pub(super) fn available() -> io::Result<bool> {
        Ok(false)
    }

    pub(super) fn install() -> io::Result<()> {
        Err(io::Error::other("unsupported architecture"))
    }
}

pub(crate) fn available() -> io::Result<bool> {
    filters::available()
}

pub(crate) fn install() -> io::Result<()> {
    filters::install()
}

pub(super) const REPORT: &str = "QAMILLE_PARSER_REPORT";
pub(super) const OVERRIDE: &str = "QAMILLE_ALLOW_UNSANDBOXED_PARSER";
static LAST: std::sync::atomic::AtomicU8 = std::sync::atomic::AtomicU8::new(0);

pub(super) fn allow_unsandboxed() -> bool {
    std::env::var(OVERRIDE).as_deref() == Ok("1")
}

fn decision(result: io::Result<()>, allow: bool) -> u8 {
    match result {
        Ok(()) => b'S',
        Err(_) if allow => b'U',
        Err(_) => b'X',
    }
}

/// The one-byte status precedes the first frame only on a server-owned pipe.
pub(crate) fn start_worker() -> io::Result<()> {
    use std::io::Write;
    let report = std::env::var_os(REPORT).is_some();
    let allow = allow_unsandboxed();
    let status = decision(install(), allow);
    if report {
        let mut out = io::stdout().lock();
        out.write_all(&[status])?;
        out.flush()?;
    }
    if status == b'X' {
        return Err(io::Error::other("seccomp required"));
    }
    Ok(())
}

pub(super) fn read_report(output: &mut impl io::Read) -> bool {
    let mut status = [0];
    if output.read_exact(&mut status).is_err() { status[0] = b'X'; }
    LAST.store(status[0], std::sync::atomic::Ordering::Release);
    match status[0] {
        b'S' => true,
        b'U' if allow_unsandboxed() => {
            tracing::warn!("lettore attivo senza seccomp per eccezione esplicita");
            true
        }
        _ => {
            tracing::error!("lettore bloccato, installazione di seccomp non riuscita");
            false
        }
    }
}

pub(super) fn status() -> &'static str {
    match LAST.load(std::sync::atomic::Ordering::Acquire) {
        b'S' => "seccomp",
        b'U' => "unconfined",
        0 if allow_unsandboxed() => "override",
        0 if matches!(available(), Ok(true)) => "required",
        _ => "blocked",
    }
}

#[test]
fn unavailable_requires_explicit_override() {
    assert_eq!(decision(Err(io::Error::other("missing")), false), b'X');
    assert_eq!(decision(Err(io::Error::other("missing")), true), b'U');
    assert_eq!(decision(Ok(()), true), b'S');
}

#[cfg(all(
    test,
    target_pointer_width = "64",
    target_endian = "little",
    any(target_arch = "x86_64", target_arch = "aarch64")
))]
mod tests {
    #[test]
    fn limits_file_and_network_access_in_a_child() {
        const MARKER: &str = "QAMILLE_PARSER_SANDBOX_TEST_CHILD";
        const TEST: &str = "compute::parser_sandbox::tests::limits_file_and_network_access_in_a_child";
        let executable = std::env::current_exe().unwrap();
        if std::env::var_os(MARKER).is_some() {
            assert!(super::available().unwrap());
            assert!(std::fs::File::open(&executable).is_ok());
            super::install().unwrap();
            let file = std::fs::File::open(executable).unwrap_err();
            let socket = std::net::TcpListener::bind("127.0.0.1:0").unwrap_err();
            assert_eq!(file.raw_os_error(), Some(libc::EPERM));
            assert_eq!(socket.raw_os_error(), Some(libc::EPERM));
            std::process::exit(0);
        }
        let result = std::process::Command::new(executable)
            .args(["--exact", TEST, "--nocapture"])
            .env(MARKER, "1")
            .output()
            .unwrap();
        assert!(result.status.success(), "{}", String::from_utf8_lossy(&result.stderr));
        assert!(String::from_utf8_lossy(&result.stdout).contains("running 1 test"));
    }
}
