//! Saved attachments carry the Mark-of-the-Web, so Windows warns before a dangerous one is opened
//! (SmartScreen, Office Protected View, the "file came from another computer" prompt).

use crate::native_feel;
use std::io::{self, Write};
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};

/// Identifies Qamille to Attachment Services, which keeps per-client trust decisions under it.
#[cfg(windows)]
const QAMILLE_CLIENT: windows::core::GUID = windows::core::GUID::from_u128(0x54bc681d_1756_43ae_86c6_1a05d0f6ece4);

/// The Internet zone, for files without a web origin (a mail attachment): the URL Windows maps to zone 3.
#[cfg(windows)]
const INTERNET_SOURCE: &str = "about:internet";

/// Shown to the user through `backendText` (`desktop/src/lib/backend-text.ts` has the Italian).
const REMOVED_BY_WINDOWS_SECURITY: &str = "Windows security removed the saved file. Check Windows Security.";

/// Returns whether the saved file can be offered for opening. Saving still succeeds on volumes
/// without zone support, but those files must be opened outside Qamille.
pub fn save_downloaded(path: &Path, bytes: &[u8], source_url: Option<&str>) -> io::Result<bool> {
    save_downloaded_with(path, bytes, |path| mark_from_internet(path, source_url))
}

fn save_downloaded_with(path: &Path, bytes: &[u8], zone: impl FnOnce(&Path) -> io::Result<bool>) -> io::Result<bool> {
    replace_file(path, bytes)?;
    let can_open = match zone(path) {
        Ok(marked) => marked,
        Err(error) => {
            native_feel::report(&format!("saved file left without its Internet zone: {error}"));
            false
        }
    };
    // Attachment Services hand the file to the antivirus and the attachment policy, which may delete it.
    // Only a file known to be gone fails the save: a denied look is not a removal.
    if matches!(path.try_exists(), Ok(false)) {
        return Err(io::Error::new(io::ErrorKind::NotFound, REMOVED_BY_WINDOWS_SECURITY));
    }
    Ok(can_open)
}

pub(crate) fn replace_file(path: &Path, bytes: &[u8]) -> io::Result<()> {
    static NEXT: AtomicU64 = AtomicU64::new(0);
    let (temporary, mut file) = loop {
        let sequence = NEXT.fetch_add(1, Ordering::Relaxed);
        let temporary = path.with_file_name(format!(".qamille-save-{}-{sequence}.tmp", std::process::id()));
        match std::fs::OpenOptions::new().create_new(true).write(true).open(&temporary) {
            Ok(file) => break (temporary, file),
            Err(error) if error.kind() == io::ErrorKind::AlreadyExists => continue,
            Err(error) => return Err(error),
        }
    };
    let written = file.write_all(bytes).and_then(|()| file.sync_all());
    drop(file);
    let result = written.and_then(|()| std::fs::rename(&temporary, path));
    if result.is_err() {
        let _ = std::fs::remove_file(temporary);
    }
    result
}

/// Fall back to an ADS only if Attachment Services could not be initialized. A refusal by its
/// Save operation must not be used as approval for the Open action.
fn mark_from_internet(path: &Path, source_url: Option<&str>) -> io::Result<bool> {
    #[cfg(windows)]
    {
        match attachment_services(path, source_url) {
            Ok(()) => Ok(has_internet_zone(path)),
            Err(AttachmentFailure::Save(error)) => Err(error),
            Err(AttachmentFailure::Setup(error)) => {
                native_feel::report(&format!("Attachment Services unavailable, writing Zone.Identifier: {error}"));
                write_zone_identifier(path)?;
                Ok(has_internet_zone(path))
            }
        }
    }
    #[cfg(not(windows))]
    {
        let _ = (path, source_url);
        Ok(true)
    }
}

#[cfg(windows)]
#[derive(Debug)]
enum AttachmentFailure {
    Setup(io::Error),
    Save(io::Error),
}

#[cfg(windows)]
fn attachment_services(path: &Path, source_url: Option<&str>) -> Result<(), AttachmentFailure> {
    let _apartment = Apartment::enter();
    // An empty or missing source makes Save fail or pick no zone: a mail attachment has no URL.
    let source = source_url.filter(|url| !url.trim().is_empty()).unwrap_or(INTERNET_SOURCE);
    // Turned into text while COM is still initialised: the error may hold an IErrorInfo, released
    // when it drops, which must not happen after the apartment closes.
    save_with_attachment_execute(path, source)
}

#[cfg(windows)]
fn save_with_attachment_execute(path: &Path, source: &str) -> Result<(), AttachmentFailure> {
    use windows::Win32::System::Com::{CLSCTX_INPROC_SERVER, CoCreateInstance};
    use windows::Win32::UI::Shell::{AttachmentServices, IAttachmentExecute};
    use windows::core::HSTRING;

    let setup = |error: windows::core::Error| AttachmentFailure::Setup(io::Error::other(error.to_string()));
    unsafe {
        let execute: IAttachmentExecute = CoCreateInstance(&AttachmentServices, None, CLSCTX_INPROC_SERVER).map_err(setup)?;
        execute.SetClientGuid(&QAMILLE_CLIENT).map_err(setup)?;
        execute.SetLocalPath(&HSTRING::from(path)).map_err(setup)?;
        execute.SetSource(&HSTRING::from(source)).map_err(setup)?;
        execute.Save().map_err(|error| AttachmentFailure::Save(io::Error::other(error.to_string())))
    }
}

/// COM on the calling thread (a pooled blocking thread) for as long as the guard lives.
#[cfg(windows)]
pub(crate) struct Apartment {
    owned: bool,
}

#[cfg(windows)]
impl Apartment {
    pub(crate) fn enter() -> Self {
        use windows::Win32::System::Com::{COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE, CoInitializeEx};
        // S_OK and S_FALSE each take one reference to give back. RPC_E_CHANGED_MODE: the thread already
        // has COM in the other apartment, usable as it is and not ours to close.
        let result = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE) };
        Apartment { owned: result.is_ok() }
    }
}

#[cfg(windows)]
impl Drop for Apartment {
    fn drop(&mut self) {
        if self.owned {
            unsafe { windows::Win32::System::Com::CoUninitialize() };
        }
    }
}

/// Marks the file as coming from the Internet zone without COM: the `Zone.Identifier` stream that
/// Attachment Services would write. Fails on a volume without alternate data streams (FAT32, exFAT).
pub fn write_zone_identifier(path: &Path) -> io::Result<()> {
    // Opening the stream of a missing file would create the file.
    std::fs::metadata(path)?;
    std::fs::write(zone_path(path), "[ZoneTransfer]\r\nZoneId=3\r\n")
}

fn zone_path(path: &Path) -> std::ffi::OsString {
    let mut stream = path.as_os_str().to_owned();
    stream.push(":Zone.Identifier");
    stream
}

pub fn has_internet_zone(path: &Path) -> bool {
    !cfg!(windows) || std::fs::read_to_string(zone_path(path)).is_ok_and(|contents|
        contents.lines().any(|line| matches!(line.trim(), "ZoneId=3" | "ZoneId=4")))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    /// A folder owned by one test, under the ignored `desktop/.cache`, removed when the test ends.
    struct Scratch(PathBuf);

    impl Scratch {
        fn new(name: &str) -> Self {
            let dir = Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("../.cache/zone-tests")
                .join(format!("{name}-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&dir);
            std::fs::create_dir_all(&dir).expect("test folder");
            Scratch(dir)
        }
    }

    impl Drop for Scratch {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn replacement_publishes_all_bytes_and_leaves_no_temporary_copy() {
        let scratch = Scratch::new("replace");
        let file = scratch.0.join("contacts.vcf");
        std::fs::write(&file, b"old content").unwrap();
        replace_file(&file, b"new").unwrap();
        assert_eq!(std::fs::read(file).unwrap(), b"new");
        assert_eq!(std::fs::read_dir(&scratch.0).unwrap().count(), 1);
    }

    #[cfg(windows)]
    fn zone_stream(file: &Path) -> io::Result<String> {
        let mut stream = file.as_os_str().to_owned();
        stream.push(":Zone.Identifier");
        std::fs::read_to_string(stream)
    }

    #[cfg(windows)]
    #[test]
    fn a_saved_file_carries_zone_3() {
        let scratch = Scratch::new("zone-3");
        let file = scratch.0.join("invoice.docx");
        std::fs::write(&file, b"PK").expect("file");
        write_zone_identifier(&file).expect("zone");
        assert!(zone_stream(&file).expect("Zone.Identifier stream").contains("ZoneId=3"));
        assert_eq!(std::fs::read(&file).expect("file"), b"PK");
    }

    #[cfg(windows)]
    #[test]
    fn attachment_services_mark_a_saved_attachment_as_internet() {
        let scratch = Scratch::new("attachment-services");
        let file = scratch.0.join("invoice.docx");
        std::fs::write(&file, b"PK").expect("file");
        // Called directly, not through `save_downloaded`, whose stream fallback would hide a COM failure.
        attachment_services(&file, None).expect("Attachment Services");
        // With that policy on, Save succeeds and writes no zone: the machine, not the code, is the cause.
        let policy = concat!(
            r"is the policy 'Do not preserve zone information in file attachments' on? (Attachment Manager, ",
            r"SaveZoneInformation=1 under Software\Microsoft\Windows\CurrentVersion\Policies\Attachments)",
        );
        let zone = zone_stream(&file).unwrap_or_else(|error| panic!("no Zone.Identifier stream ({error}): {policy}"));
        assert!(zone.contains("ZoneId=3"), "zone {zone:?} is not the Internet: {policy}");
        assert_eq!(std::fs::read(&file).expect("file"), b"PK");
    }

    #[cfg(windows)]
    #[test]
    fn the_zone_stream_never_recreates_a_removed_file() {
        let scratch = Scratch::new("missing");
        let file = scratch.0.join("invoice.exe");
        assert!(write_zone_identifier(&file).is_err());
        assert!(!file.exists());
    }

    #[test]
    fn a_volume_without_streams_still_keeps_the_file() {
        let scratch = Scratch::new("no-streams");
        let file = scratch.0.join("invoice.docx");
        let no_streams = |_: &Path| Err(io::Error::new(io::ErrorKind::Unsupported, "no alternate data streams"));
        let can_open = save_downloaded_with(&file, b"PK", no_streams).expect("the save keeps the file");
        assert!(!can_open, "an unmarked file is not offered for opening");
        assert_eq!(std::fs::read(&file).expect("file"), b"PK");
    }

    #[test]
    fn a_file_windows_security_removed_is_not_reported_as_saved() {
        let scratch = Scratch::new("removed");
        let file = scratch.0.join("invoice.exe");
        let antivirus = |path: &Path| {
            std::fs::remove_file(path)?;
            Err(io::Error::other("blocked"))
        };
        let error = save_downloaded_with(&file, b"MZ", antivirus).expect_err("a removed file is not saved");
        assert_eq!(error.to_string(), REMOVED_BY_WINDOWS_SECURITY);
        assert!(!file.exists());
    }

    #[test]
    fn the_removed_file_message_has_its_italian() {
        let texts = Path::new(env!("CARGO_MANIFEST_DIR")).join("../src/lib/backend-text.ts");
        let texts = std::fs::read_to_string(texts).expect("backend-text.ts");
        assert!(texts.contains(&format!("['{REMOVED_BY_WINDOWS_SECURITY}', ")), "reworded without its EXACT entry");
    }
}
