//! Memory and disk probes of the machine that runs the model (spec D1: the "available memory
//! before loading the model" check lives in the server).

use std::path::Path;
use std::sync::Mutex;

/// The process limit the desktop app applies to the local server (Windows Job Object).
pub const MEMORY_LIMIT_MB: usize = 1024;
static RESERVED_MB: Mutex<u64> = Mutex::new(0);

/// A budget held while a model is starting or a worker is using its workspace.
pub struct MemoryReservation(u64);

impl Drop for MemoryReservation {
    fn drop(&mut self) {
        let mut reserved = RESERVED_MB.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        *reserved -= self.0;
    }
}

/// Admit concurrent work against one process-wide budget. Workers can share a
/// container even when each one individually fits in the available memory.
pub fn reserve_memory(available_mb: Option<u64>, needed_mb: u64) -> Option<MemoryReservation> {
    let Some(available) = available_mb else { return Some(MemoryReservation(0)) };
    let mut reserved = RESERVED_MB.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    let total = reserved.checked_add(needed_mb)?;
    if available < total {
        return None;
    }
    *reserved = total;
    Some(MemoryReservation(needed_mb))
}

/// Available memory in MiB, or `None` where the platform gives no reliable figure.
pub fn available_memory_mb() -> Result<Option<u64>, String> {
    #[cfg(windows)]
    {
        use windows_sys::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
        let mut memory: MEMORYSTATUSEX = unsafe { std::mem::zeroed() };
        memory.dwLength = std::mem::size_of_val(&memory) as u32;
        if unsafe { GlobalMemoryStatusEx(&mut memory) } == 0 {
            return Err(std::io::Error::last_os_error().to_string());
        }
        // Available physical RAM alone is insufficient when the Windows commit
        // limit is nearly exhausted (for example a small paging file).
        Ok(Some(memory.ullAvailPhys.min(memory.ullAvailPageFile) / 1024 / 1024))
    }
    #[cfg(target_os = "linux")]
    {
        let host = std::fs::read_to_string("/proc/meminfo").ok().as_deref().and_then(mem_available_mb);
        Ok(host.into_iter().chain(cgroup_available_mb()).min())
    }
    #[cfg(not(any(windows, target_os = "linux")))]
    {
        Ok(None)
    }
}

#[cfg(target_os = "linux")]
fn cgroup_available_mb() -> Option<u64> {
    let membership = std::fs::read_to_string("/proc/self/cgroup").ok()?;
    let mounts = std::fs::read_to_string("/proc/self/mountinfo").ok()?;
    let mut remaining = None;
    for line in membership.lines() {
        let mut fields = line.splitn(3, ':').skip(1);
        let (Some(controllers), Some(group)) = (fields.next(), fields.next()) else { continue };
        let (filesystem, limit, usage) = if controllers.is_empty() {
            ("cgroup2", "memory.max", "memory.current")
        } else if controllers.split(',').any(|controller| controller == "memory") {
            ("cgroup", "memory.limit_in_bytes", "memory.usage_in_bytes")
        } else {
            continue;
        };
        for line in mounts.lines() {
            let Some((before, after)) = line.split_once(" - ") else { continue };
            let mut filesystem_fields = after.split_ascii_whitespace();
            if filesystem_fields.next() != Some(filesystem) {
                continue;
            }
            if filesystem == "cgroup" && !filesystem_fields.nth(1)
                .is_some_and(|options| options.split(',').any(|option| option == "memory"))
            {
                continue;
            }
            let mut mount_fields = before.split_ascii_whitespace().skip(3);
            let (Some(root), Some(mount)) = (mount_fields.next(), mount_fields.next()) else { continue };
            let mount = Path::new(mount);
            let relative = match Path::new(group).strip_prefix(root) {
                Ok(relative) => relative,
                // In a cgroup namespace the mounted root can have a host path
                // while the same group is named "/" by /proc/self/cgroup.
                Err(_) if group == "/" => Path::new(""),
                Err(_) => continue,
            };
            if relative.components().any(|component| component == std::path::Component::ParentDir) {
                continue;
            }
            let full = mount.join(relative);
            for ancestor in full.ancestors().take_while(|ancestor| ancestor.starts_with(mount)) {
                let (Ok(limit), Ok(usage)) = (
                    std::fs::read_to_string(ancestor.join(limit)),
                    std::fs::read_to_string(ancestor.join(usage)),
                ) else { continue };
                if let Some(bytes) = cgroup_remaining(&limit, &usage) {
                    remaining = Some(remaining.map_or(bytes, |previous: u64| previous.min(bytes)));
                }
            }
        }
    }
    remaining.map(|bytes| bytes / 1024 / 1024)
}

#[cfg(target_os = "linux")]
fn cgroup_remaining(limit: &str, usage: &str) -> Option<u64> {
    let limit = limit.trim().parse::<u64>().ok()?;
    // cgroup v1 exposes a page-aligned LONG_MAX for an unlimited group.
    if limit >= 1u64 << 60 {
        return None;
    }
    Some(limit.saturating_sub(usage.trim().parse::<u64>().ok()?))
}

/// `MemAvailable` of `/proc/meminfo`, in MiB.
pub fn mem_available_mb(meminfo: &str) -> Option<u64> {
    meminfo.lines().find_map(|line| {
        let rest = line.strip_prefix("MemAvailable:")?;
        let kib: u64 = rest.trim().strip_suffix("kB")?.trim().parse().ok()?;
        Some(kib / 1024)
    })
}

/// Free disk space for the folder (or its nearest existing parent), where the platform tells.
pub fn available_disk_bytes(path: &Path) -> Option<u64> {
    #[cfg(windows)]
    {
        use std::os::windows::ffi::OsStrExt;
        let mut existing = path;
        while !existing.is_dir() {
            existing = existing.parent()?;
        }
        let absolute = std::path::absolute(existing).ok()?;
        let mut wide: Vec<u16> = absolute.as_os_str().encode_wide().collect();
        // Verbatim form: free of the classic 260-character limit of portable folders.
        if !absolute.as_os_str().to_string_lossy().starts_with(r"\\") {
            let mut prefixed: Vec<u16> = r"\\?\".encode_utf16().collect();
            prefixed.extend(wide);
            wide = prefixed;
        }
        wide.push(0);
        let mut available = 0u64;
        let result = unsafe {
            windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW(
                wide.as_ptr(),
                &mut available,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
            )
        };
        (result != 0).then_some(available)
    }
    #[cfg(not(windows))]
    {
        let _ = path;
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn meminfo_available_is_read_in_mib() {
        let sample = "MemTotal:       16471956 kB\nMemFree:        11305912 kB\nMemAvailable:   15019616 kB\n";
        assert_eq!(mem_available_mb(sample), Some(14667));
        assert_eq!(mem_available_mb("MemTotal: 1 kB\n"), None);
    }
    #[test]
    fn the_probe_never_fails_on_this_host() {
        assert!(available_memory_mb().is_ok());
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn cgroup_memory_is_bounded_by_usage_and_ignores_unlimited_values() {
        assert_eq!(cgroup_remaining("5000\n", "2000\n"), Some(3000));
        assert_eq!(cgroup_remaining("5000", "8000"), Some(0));
        assert_eq!(cgroup_remaining("max", "2000"), None);
        assert_eq!(cgroup_remaining("9223372036854771712", "2000"), None);
    }
}
