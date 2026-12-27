//! While Windows is short of memory the reader prepares no neighbour and gives back what it prepared
//! (`MailService::pause_preload`). Opening a message works as always.
use qamille::application::mail::MailService;

/// Windows tells it with an event that stays set as long as the shortage lasts.
#[cfg(windows)]
pub fn watch(mail: MailService) {
    use qamille::application::mail::PreloadPause;
    use windows::Win32::System::Memory::{CreateMemoryResourceNotification, LowMemoryResourceNotification};
    use windows::Win32::System::Threading::{INFINITE, WaitForSingleObject};
    /// How often the end of a shortage is looked for.
    const RECHECK: std::time::Duration = std::time::Duration::from_secs(10);
    let watched = std::thread::Builder::new().name("qamille-low-memory".into()).spawn(move || {
        // SAFETY: no pointers. The handle belongs to this thread and closes with the process, which ends the thread.
        let low = match unsafe { CreateMemoryResourceNotification(LowMemoryResourceNotification) } {
            Ok(low) => low,
            Err(error) => return crate::native_feel::report(&format!("memory shortages are not watched: {error}")),
        };
        let signalled = |wait| unsafe { WaitForSingleObject(low, wait) }.0 == 0;
        // SAFETY: `low` is the open handle above. Any other answer than «signalled» is a failed wait: stop watching.
        while signalled(INFINITE) {
            mail.pause_preload(PreloadPause::LowMemory);
            while signalled(0) {
                std::thread::sleep(RECHECK);
            }
            mail.resume_preload(PreloadPause::LowMemory);
        }
    });
    if let Err(error) = watched {
        crate::native_feel::report(&format!("memory shortages are not watched: {error}"));
    }
}

#[cfg(not(windows))]
pub fn watch(_: MailService) {}
