#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod commands;
mod memory;
mod native_feel;
mod notices;
mod recovery;
mod reminders;
mod runtime;
mod shell_rules;
mod window_shell;
mod zone;

// phase 3, Task 1: modules
mod background;
mod background_rules;

// phase 3, Task 2: modules
mod placement;

// phase 3, Task 3: modules
#[cfg(any(windows, test))]
mod mail_otp;
mod notifications;
mod notify_rules;
mod taskbar;
mod taskbar_rules;

// phase 3, Task 4: modules
mod launch_args;
mod mail_handler;
mod meeting_media;

// phase 3, Task 5: modules
mod saved_files;

// phase 3, Task 6: modules
mod row_menu;

// phase 3, Task 8: modules
mod updates;

// The registry key of each test that writes the registry.
#[cfg(all(test, windows))]
mod test_registry;

use commands::{accounts::*, activity::*, assistant::*, document_preview::*, drafts::*, mail::*, rules::*, undo::*, workspace::*};
use tauri::{Emitter, Manager};
use commands::meetings::*;
use commands::calendar_mcp::calendar_mcp;
use commands::assistant_installation::*;
use commands::contacts::*;
use commands::server_account::*;
use commands::sync::*;
use commands::legacy_local::*;

fn main() {
    // A start for a mail link has the link first and nothing after it counts: a link passed unquoted
    // (`mailto:x" --worker "`) never picks one of these modes.
    let args = launch_args::effective(std::env::args().collect());
    if args.get(1).is_some_and(|argument| argument == "--gmail-transport") {
        let Ok(command) = qamille::infrastructure::providers::gmail::command::Command::parse(&args[2..]) else {
            eprintln!("Qamille --gmail-transport <account-id> status | (api|imap|suspend) --confirm | probe [--send-to-self]");
            std::process::exit(2);
        };
        match command.in_workspace() {
            Ok(result) => println!("{result}"),
            Err(error) => {
                eprintln!("Gmail transport failed ({})", error.code);
                std::process::exit(1);
            }
        }
        return;
    }
    if args.get(1).is_some_and(|argument| argument == "--provider-report") {
        let Some(id) = args.get(2).and_then(|value| value.parse::<u32>().ok()).filter(|_| args.len() == 3) else {
            eprintln!("Qamille --provider-report <account-id>");
            std::process::exit(2);
        };
        match qamille::infrastructure::providers::report::save(id) {
            Ok(path) => println!("{}", path.display()),
            Err(error) => {
                eprintln!("Provider report failed ({})", error.code);
                std::process::exit(1);
            }
        }
        return;
    }
    if matches!(args.get(1).map(String::as_str), Some("--skill" | "skill")) {
        print!("{}", qamille::infrastructure::assistant_packages::skill_text());
        return;
    }
    if args.iter().any(|a| a == "--mcp") {
        qamille::mcp::serve();
        return;
    }
    if args.iter().any(|a| a == "--worker") {
        qamille::mcp::server::worker();
        return;
    }
    // Started by a restart after WebView2 failed (recovery.rs): the old process
    // must be gone before this one takes the workspace lock.
    recovery::wait_for_previous_instance();
    background::take_restart_state();
    let demo = runtime::demo_requested(std::env::var_os("QAMILLE_DEMO").as_deref());
    // Before the first read of the data folder: an update that renamed the app's folder
    // from Qemille or Sparklone brings its workspace along.
    if let Some(adopted) = qamille::model::Store::adopt_previous_install() {
        eprintln!("Qamille: workspace from the previous folder moved to {}", adopted.display());
    }
    let data_dir = qamille::model::Store::data_dir();
    let webview_dir = data_dir.join("webview");
    if let Err(error) = std::fs::create_dir_all(&webview_dir) {
        rfd::MessageDialog::new()
            .set_title("Qamille")
            .set_description(format!("Qamille cannot write its portable data folder:\n{}\n\n{error}", data_dir.display()))
            .set_level(rfd::MessageLevel::Error)
            .show();
        return;
    }
    // Before any app threads start: WebView2 must use the same portable profile
    // even when the parent process has inherited a system-wide override.
    unsafe { std::env::set_var("WEBVIEW2_USER_DATA_FOLDER", &webview_dir) };
    let mut context = tauri::generate_context!();
    context.config_mut().app.app_directories_override = Some(
        tauri::utils::config::AppDirectoriesOverride::Root(data_dir.clone()),
    );
    // Each portable copy owns its own window, workspace lock and notification identity (rule 28): the
    // identifier ends with the FNV-1a of its data folder, the same in every build, so the identity key
    // a copy registered is the one a later version finds and removes.
    let canonical = data_dir.canonicalize().unwrap_or_else(|_| data_dir.clone());
    context.config_mut().identifier.push_str(&format!(".workspace{}", background_rules::workspace_id(&canonical.to_string_lossy())));
    if demo {
        context.config_mut().identifier.push_str(".preview");
    }
    let mut window_config = context.config().app.windows[0].clone();
    window_config.create = false;
    // Shown by `native_feel::show_main_window` once painted in the system theme.
    window_config.visible = false;
    // The webview is created with the first frame's colour (WebView2 takes it
    // at creation, before any page): the dark --color-paper when Qamille starts dark.
    if window_shell::starts_dark() {
        window_config.background_color = Some(native_feel::DARK_GROUND);
    }
    context.config_mut().app.windows[0].create = false;
    let mut builder = meeting_media::register(tauri::Builder::default())
        // Started again while it runs (also hidden in the tray or minimized): the window comes back.
        .plugin(tauri_plugin_single_instance::init(background::second_instance));
    // Updates: only in an installed Professional built with the updater's key and address (updates.rs).
    if let Some(updater) = updates::plugin(context.config_mut()) {
        builder = builder.plugin(updater);
    }
    let built = builder
        // Tauri 2.12 turns an `Err` returned from `.setup` into a panic, and a panic there ends the
        // process (exit code 101): a release build (no console) would end without a word. Both are
        // said here instead (audit Q2).
        .setup(move |app| {
            let outcome = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                setup_app(app, demo, window_config, webview_dir)
            }));
            let error: Box<dyn std::error::Error> = match outcome {
                Ok(Ok(())) => return Ok(()),
                Ok(Err(error)) => error,
                Err(panic) => format!("unexpected error: {}", shell_rules::panic_message(&*panic)).into(),
            };
            startup_failed(Some(app.handle()), &*error)
        })
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            match event {
                // The chip closes with the main window, so the app can exit and reopen.
                tauri::WindowEvent::Destroyed => reminders::close_with_main(window.app_handle()),
                // X, Alt+F4, «Chiudi»: into the tray while that is on; otherwise, and for «Esci», the
                // page's close guards decide.
                tauri::WindowEvent::CloseRequested { api, .. } => {
                    if background::hides_on_close() {
                        api.prevent_close();
                        background::hide(window.app_handle());
                    } else {
                        recovery::close_requested(window.app_handle());
                    }
                }
                tauri::WindowEvent::Resized(_) => background::window_resized(window),
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            reminders::event_join_record, reminders::reminder_view, reminders::reminder_join, reminders::reminder_dismiss,
            recovery::reload_ready, recovery::close_seen, recovery::close_settled, recovery::frontend_ready, recovery::frontend_failed,
            window_shell::session_end_ready, window_shell::show_system_menu, window_shell::window_snap_button,
            window_shell::window_appearance, window_shell::window_zoom, native_feel::window_idle,
            background::autostart_status, background::autostart_set, background::close_to_tray_get, background::close_to_tray_set,
            background::restore_main_window, undo_send_now, undo_quit_anyway,
            meeting_devices, meeting_list, meeting_list_page, meeting_read, meeting_start, meeting_capture_status, meeting_interrupted_capture,
            meeting_pause, meeting_resume, meeting_stop, meeting_recover, meeting_save_notes,
            meeting_update, meeting_delete, meeting_import, meeting_transcribe,
            meeting_summarize, meeting_cancel_job, meeting_retry_job,
            meeting_toggle_action, meeting_search, meeting_audio_range, meeting_audio, meeting_audio_release,
            meeting_confirm_close, meeting_cancel_all_jobs,
            meeting_readiness, meeting_transcribe_default, meeting_summarize_default, meeting_discard_audio,
            meeting_audio_cleanup_preview, meeting_audio_cleanup,
            workspace_snapshot,
            list_mail,
            count_unread,
            runtime::read_rows,
            search_suggestions,
            search_remote_mail,
            history_fetch_folder,
            set_include_spam_trash,
            mark_old_unread_read,
            app_edition,
            updates::update_status, updates::update_install,
            server_status,
            legacy_local_status,
            legacy_local_free_space,
            legacy_local_dismiss,
            commands::vault::vault_status, commands::vault::vault_set_transfer_passphrase, commands::vault::vault_remove_transfer_passphrase, commands::vault::vault_unlock, commands::vault::vault_start_over, commands::vault::vault_dismiss_set_aside,
            server_probe,
            server_record_consent,
            server_record_llm_consent,
            server_llm_status,
            server_connect,
            server_change_temporary_password,
            server_disable_device_with_password,
            server_devices,
            server_revoke_device,
            server_change_password,
            server_change_server,
            server_sign_out,
            server_delete_account,
            server_startup_check,
            server_finish_onboarding,
            sync_status,
            sync_set_enabled,
            sync_set_mailbox,
            sync_now,
            sync_resolve_removal,
            sync_revoke_mailbox,
            sync_revoke_all,
            account_remove,
            compute_set_mode,
            compute_status,
            search_reindex,
            compute_set_ca_pem,
            compute_forget_pending_ca,
            server_signup_start,
            server_signup_confirm,
            server_reset_start,
            server_reset_confirm,
            server_connect_browser,
            server_cancel_browser_sign_in,
            server_browser_disable_device,
            server_account_info,
            server_start_checkout,
            server_checkout_status,
            server_open_billing_portal,
            server_delete_account_browser,
            cancel_remote_search,
            read_mail,
            prefetch_mail,
            read_mail_thread,
            read_replies,
            prepare_print,
            export_mail,
            open_original,
            read_original,
            find_in_original,
            save_original,
            close_original,
            print_mail,
            mail_action,
            schedule_presets,
            queue_mail_action,
            row_menu::show_row_menu,
            queue_draft_action,
            undo_action,
            dismiss_action,
            activity_available,
            activity_recent,
            activity_page,
            activity_unseen_errors,
            activity_mark_seen,
            sync_mail,
            mail_sync_status,
            read_attachment,
            read_attached_message,
            message_pictures,
            attachment_preview_source,
            attachment_save,
            saved_files::saved_file_open, saved_files::saved_file_reveal,
            list_drafts,
            send_warnings,
            create_draft,
            save_draft,
            discard_draft,
            pick_attachments,
            attach_mail_to_draft,
            attach_files_to_draft,
            release_attachment_imports,
            render_body,
            save_settings,
            list_events,
            save_event,
            delete_event,
            save_signature,
            delete_signature,
            save_search,
            delete_search,
            order_searches,
            list_rules,
            save_rule,
            enable_rule,
            delete_rule,
            order_rules,
            preview_rule,
            preview_rule_rows,
            apply_rule,
            retry_rule,
            stop_rule,
            undo_rule,
            import_sender_aliases,
            save_sender_settings,
            open_link,
            launch_args::take_launch_mailto, notices::take_background_notices, mail_handler::mail_handler_status, mail_handler::mail_handler_register, mail_handler::mail_handler_unregister,
            summarize_mail,
            ask_assistant,
            summaries_status,
            configure_summaries,
            conversation_summary,
            indexing_status,
            notifications::notifications_get, notifications::notifications_set,
            configure_indexing,
            search_model_status,
            connect_google,
            cancel_google_sign_in,
            google_sign_in_page,
            connect_password,
            connect_pec,
            pec_catalog,
            calendar_mcp,
            mcp_configuration,
            save_mcp_configuration,
            start_mcp_worker,
            assistant_installation_status,
            assistant_installation_preview,
            assistant_installation_apply,
            assistant_installation_open,
            get_account_storage,
            update_account_storage,
            contacts_list, contacts_books, contacts_similar, contacts_create,
            contacts_prefill, contacts_update_targets, contacts_update, contacts_delete,
            contacts_hide, contacts_suggest, contacts_duplicates, contacts_same_person,
            contacts_different_people, contacts_merge_preview,
            contacts_merge_apply, contacts_merge_undo, contacts_import_vcf,
            contacts_export_vcf, contacts_save_vcf, contacts_sync, contacts_set_sync,
            contacts_authorize, contacts_resolve_conflict,
            contacts_settings, contacts_save_settings
        ])
        .build(context);
    // Only `Builder::build` fails here (a plugin or the runtime could not start). A failure inside
    // `.setup` (the workspace already open in another Qamille, also after a restart whose old
    // process did not exit in time; a damaged store; no WebView2 Runtime) never returns here:
    // `startup_failed` has already said it and exited. The run's events go to the updates: the
    // checks start when the app is ready, and an update asked for installs at the end.
    match built {
        Ok(app) => app.run(|app, event| updates::run_event(app, &event)),
        Err(error) => startup_failed(None, &error),
    }
}

/// A start that failed: the reason in a Windows message and in `native.log`, then exit code 1,
/// never the silent end of a process without a window (audit Q2, T21). Whatever failed, a
/// missing WebView2 Runtime is said as such: no window can open without it. `app`: when the
/// failure came from `setup_app`, which may already have built and shown the main window.
fn startup_failed(app: Option<&tauri::AppHandle>, error: &dyn std::error::Error) -> ! {
    native_feel::report(&format!("could not start: {error}"));
    // A failure after `build()`: the window is on screen, and its page would stay usable
    // behind a message that has no owner, and could still open a recovery dialog over it.
    recovery::stop_asking();
    if let Some(window) = app.and_then(|app| app.get_webview_window("main")) {
        let _ = window.hide();
    }
    let webview_missing = tauri::webview_version().is_err();
    rfd::MessageDialog::new()
        .set_title("Qamille")
        .set_description(shell_rules::startup_failure_text(&error.to_string(), window_shell::italian(), webview_missing))
        .set_level(rfd::MessageLevel::Error)
        .show();
    // As every exit without the page: what the state may have started (a meeting job) is
    // stopped first. Without the state this does nothing.
    if let Some(app) = app {
        recovery::finish_meetings_before_exit(app);
    }
    std::process::exit(1)
}

/// Everything Qamille starts before its first frame: the state (it takes the workspace lock and
/// opens the store), the main window and the background threads. An `Err` is a start that
/// failed, which the `.setup` closure hands to `startup_failed`.
fn setup_app(
    app: &mut tauri::App,
    demo: bool,
    window_config: tauri::utils::config::WindowConfig,
    webview_dir: std::path::PathBuf,
) -> Result<(), Box<dyn std::error::Error>> {
    // First, before the store is opened and long before `build()`: without the WebView2 Runtime no
    // window can open, and in a release build `build()` would show Tauri's own English message.
    if let Err(error) = tauri::webview_version() {
        return Err(format!("WebView2 Runtime not found: {error}").into());
    }
    // The state owns the real event sink: every writer announces its
    // change as one typed `app-event` after the commit (ADR-0007
    // decision 5). No thread below re-announces what a writer announced.
    let state = runtime::DesktopState::new(app.handle().clone())?;
    app.manage(state.clone());
    memory::watch(state.mail.clone());
    // The old local compute mode: stop a server left running, clean up, work out the notice.
    // After `compute_factory::configure` (in `DesktopState::new`); never in the demo.
    if !demo {
        let _ = state.legacy_local.startup();
        // Start at sign-in is Qamille in the tray now: the old worker's startup file becomes this
        // copy's entry, or goes, and a manual upgrade gets its entry back. Off the main thread (it
        // reads the registry and waits for a file lock) and never a reason not to start; failures
        // go to native.log, since a release build has no console.
        let autostart_handle = app.handle().clone();
        let _ = std::thread::Builder::new()
            .name("qamille-autostart".into())
            .spawn(move || background::migrate_legacy_launcher(&autostart_handle));
    }
    let main_window = tauri::WebviewWindowBuilder::from_config(app, &window_config)?
        .data_directory(webview_dir)
        // The app suggests recipients itself; browser "Suggestions" would cover them.
        .general_autofill_enabled(false)
        .on_navigation(native_feel::navigation_guard(app.handle(), true))
        // A link that asks for a window of its own opens in the system browser; the app never gets one.
        .on_new_window(native_feel::new_window_guard(app.handle()))
        // Every page that starts loading must draw within 15 s, a reload the page starts too.
        .on_page_load(recovery::page_load)
        .build()?;
    native_feel::harden_webview(&main_window, "index.html");
    window_shell::attach_main(&main_window);
    background::install(app)?;
    // Started by Windows at sign-in: ready in the tray, and shown by the first restore. A restart
    // comes back as the window was.
    let args: Vec<String> = launch_args::effective(std::env::args().collect());
    if background_rules::stays_hidden(&args, background::restarted_hidden()) {
        native_feel::prepare_main_window(&main_window);
        native_feel::set_webview_visible(&main_window, false);
        state.mail.pause_preload(qamille::application::mail::PreloadPause::Hidden);
    } else {
        native_feel::show_main_window(&main_window);
    }
    // phase 3, Task 4: launch arguments
    // A mailto: link Windows started Qamille with waits for the page (`take_launch_mailto`). A restart
    // keeps the first start's arguments, whose link was already opened.
    if background::restarted_hidden().is_none() {
        launch_args::route(app.handle(), &args);
    }
    recovery::watch_startup(&main_window);
    reminders::spawn(app.handle().clone(), state.clone())?;
    if demo
        && let Some(window) = app.get_webview_window("main")
    {
        window.set_title("Qamille — Sample workspace")?;
    }
    let handle = app.handle().clone();
    // Move the heavy interrupted-state recovery off the main thread so the
    // window appears immediately regardless of store size or meeting count.
    // What recovery changed announces itself: `recover_interrupted` emits
    // the typed events for the actions it marks, and the UI reloads once
    // on `startup-recovery-done`. An error stays a background notice, so
    // the toast appears without the removed file watcher.
    let startup_state = state.clone();
    let startup_handle = handle.clone();
    std::thread::Builder::new()
        .name("qamille-startup".into())
        .spawn(move || {
            match startup_state.run_startup_recovery() {
                Ok(()) => {
                    let _ = startup_handle.emit("startup-recovery-done", ());
                }
                Err(error) => notices::say(&startup_handle, error.message),
            }
            // Said after recovery, and kept until the page listens (`notices.rs`): a damaged store
            // must never pass silently, and a mailbox still on the slow file says how to get off it.
            // The words are translated in `src/lib/backend-text.ts`.
            let migration = &startup_state.migration;
            let notice = if migration.damaged {
                Some("The mail data file store.json was unreadable; it was preserved as store.damaged.json and the workspace started empty.")
            } else {
                migration.postponed.as_ref().map(|error| match error.code {
                    "workspace_busy" => "Qamille uses less memory after its mail moves to a new database. To let it move, close the assistants connected to Qamille, quit Qamille and open it again.",
                    _ => "The mail could not move to the new database, so Qamille keeps using the old file. Nothing was lost; Qamille tries again at the next start.",
                })
            };
            if let Some(notice) = notice {
                notices::say(&startup_handle, notice);
            }
        })?;
    // Storage maintenance: deadline sleep + one pass, never inside a
    // user write (ADR-0007 decision 2). Errors surface like every other
    // background thread's, via `notices::say`.
    let maintenance = state.maintenance.clone();
    let maintenance_repository = state.repository();
    let maintenance_handle = handle.clone();
    std::thread::Builder::new()
        .name("qamille-maintenance".into())
        .spawn(move || loop {
            maintenance.wait_until_due();
            // As for the index: whatever happens inside one pass, the thread survives.
            match std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| maintenance.run_once())) {
                Ok(Ok(())) => {}
                Ok(Err(error)) => notices::say(&maintenance_handle, error.message),
                Err(_) => notices::say(&maintenance_handle, "Maintenance of the mail archive hit an unexpected error and will continue."),
            }
            if let Err(error) = qamille::mcp::server::prune_managed_files(maintenance_repository.as_ref()) {
                native_feel::report(&format!("MCP file cleanup: {}", error.code));
            }
        })?;
    let indexer = state.indexer.clone();
    let index_handle = handle.clone();
    std::thread::Builder::new().name("qamille-mail-index".into()).spawn(move || {
        // Once at startup; afterwards the maintenance thread keeps storage reconciled.
        if let Err(error) = indexer.reconcile_storage() {
            notices::say(&index_handle, error.message);
        }
        // `indexing-changed` at most once a second while batches follow each other.
        let mut announced: Option<std::time::Instant> = None;
        let mut unannounced = false;
        loop {
            // Last resort: whatever happens inside one pass, the thread survives.
            let worked = match std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| indexer.step())) {
                Ok(Ok(true)) => true,
                Ok(Ok(false)) => false,
                Ok(Err(error)) => { notices::say(&index_handle, error.message); false }
                Err(_) => { notices::say(&index_handle, "Indexing hit an unexpected error and will continue."); false }
            };
            unannounced |= worked;
            if unannounced && (!worked || announced.is_none_or(|at| at.elapsed() >= std::time::Duration::from_secs(1))) {
                let _ = index_handle.emit("indexing-changed", ());
                announced = Some(std::time::Instant::now());
                unannounced = false;
            }
            // After work, only a short pause so user writes go first (INV-5);
            // with nothing to do, the old two seconds.
            std::thread::sleep(if worked { std::time::Duration::from_millis(50) } else { std::time::Duration::from_secs(2) });
        }
    })?;
    if !demo {
        // The summaries of the conversations: nothing is asked for an account whose owner did not agree.
        let summaries = state.summaries.clone();
        let summary_handle = handle.clone();
        std::thread::Builder::new().name("qamille-summaries".into()).spawn(move || {
            loop {
                let worked = match std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| summaries.step())) {
                    Ok(Ok(worked)) => worked,
                    Ok(Err(error)) => {
                        native_feel::report(&format!("Conversation summaries: {}", error.code));
                        false
                    }
                    Err(_) => {
                        native_feel::report("Conversation summaries: unexpected error");
                        false
                    }
                };
                if worked {
                    let _ = summary_handle.emit("summaries-changed", ());
                }
                std::thread::sleep(std::time::Duration::from_secs(if worked { 1 } else { 10 }));
            }
        })?;
        // Recordings stopped with no server wait flagged (`transcription_waiting`): once a
        // server is connected they are transcribed. Only flagged ones, never the old ones.
        let waiting = state.meetings.clone();
        std::thread::Builder::new().name("qamille-waiting-work".into()).spawn(move || {
            loop {
                std::thread::sleep(std::time::Duration::from_secs(30));
                if matches!(qamille::infrastructure::compute_factory::global().route(), qamille::infrastructure::compute_factory::Route::Server(_)) {
                    let _ = waiting.resume_waiting();
                }
            }
        })?;
    }
    let meetings = state.meetings.clone();
    let meeting_handle = handle.clone();
    std::thread::Builder::new().name("qamille-meeting-state".into()).spawn(move || {
        let mut last_error = String::new();
        loop {
            std::thread::sleep(std::time::Duration::from_millis(500));
            match meetings.capture_status() {
                Ok(_) => last_error.clear(),
                Err(error) if error.message != last_error => {
                    last_error = error.message.clone();
                    notices::say(&meeting_handle, error.message);
                }
                Err(_) => {}
            }
        }
    })?;
    let undo = state.undo.clone();
    let workers = state.workers.clone();
    let undo_gate = state.clone();
    let undo_handle = handle.clone();
    std::thread::Builder::new().name("qamille-undo".into()).spawn(move || {
        // Preserve the startup ordering now that recovery is deferred: never
        // auto-commit a queued send until interrupted recovery has marked any
        // surviving `Committing` action `Failed` (INV-008: a send whose server
        // result was lost during shutdown is never retried).
        // The gate sleeps on recovery's Condvar instead of polling the
        // flag every 50 ms (review 3.4 minor 3, absorbed here).
        undo_gate.wait_for_recovery();
        // Deadline-driven, not polling (ADR-0007 decision 4, INV-005): the
        // thread sleeps until the next confirmation's deadline, a queue
        // writer's signal, or a connectivity wake. Due confirmations are
        // dispatched to the per-account workers and settled there, so a
        // slow commit never delays another account's. The queue writers
        // announce every transition themselves (`undo-changed`,
        // `undo-removed`, and the mail or draft events of the confirmed
        // action): the thread only reports errors.
        loop {
            let deadline = match undo.next_deadline() {
                Ok(deadline) => deadline,
                Err(error) => {
                    notices::say(&undo_handle, error.message);
                    std::thread::sleep(std::time::Duration::from_secs(5));
                    continue;
                }
            };
            undo.wait_for_work(deadline);
            if let Err(error) = undo.commit_due(&workers) {
                notices::say(&undo_handle, error.message);
                std::thread::sleep(std::time::Duration::from_secs(5));
            }
        }
    })?;
    // The mailboxes that follow the person: a pass at startup, every five minutes and two
    // seconds after a local change. A failure reaches the main window once, not every
    // five minutes (the person already knows).
    {
        let sync = state.sync.clone();
        let sync_handle = handle.clone();
        std::thread::Builder::new().name("qamille-mailbox-sync".into()).spawn(move || {
            // Let the main window attach its listeners: a notice waits for it (`notices.rs`), an
            // `app-event` does not.
            std::thread::sleep(std::time::Duration::from_secs(8));
            let mut last = String::new();
            loop {
                match sync.tick(std::time::Instant::now()) {
                    // Only a pass that ran says the failure is over: `Ok(None)` (nothing was
                    // due) must not make the same error come back every five minutes.
                    Ok(Some(_)) => last.clear(),
                    Ok(None) => {}
                    Err(error) => {
                        if error.message != last {
                            notices::say(&sync_handle, error.message.clone());
                            last = error.message;
                        }
                    }
                }
                std::thread::sleep(std::time::Duration::from_secs(1));
            }
        })?;
    }
    let contacts = state.contacts.clone();
    let contacts_handle = handle.clone();
    std::thread::Builder::new().name("qamille-contacts-sync".into()).spawn(move || {
        // Every enabled Google book is read at startup and then every 10 minutes;
        // each distinct failure reaches the main window once.
        let mut last = String::new();
        // Let the main window attach its listeners: a notice waits for it (`notices.rs`),
        // `contacts-changed` does not.
        std::thread::sleep(std::time::Duration::from_secs(5));
        loop {
            let message = match contacts.sync_all() {
                Ok(report) => qamille::application::contact_sync::refused_write(&report.writes)
                    .or_else(|| report.books.iter().filter(|b| !b.consent_required).find_map(|b| b.error.clone()))
                    .unwrap_or_default(),
                Err(error) => error.message,
            };
            if message != last {
                if !message.is_empty() {
                    notices::say(&contacts_handle, message.clone());
                }
                last = message;
            }
            let _ = contacts_handle.emit("contacts-changed", ());
            std::thread::sleep(std::time::Duration::from_secs(600));
        }
    })?;
    let sync_state = state.clone();
    let sync_handle = handle.clone();
    std::thread::Builder::new().name("qamille-gmail-sync".into()).spawn(move || {
        let mut sync = sync_state.live_sync();
        loop {
            // A merge announces itself from the writer (`sync-progress`,
            // one `email-changed` per account, `counts-changed`): the
            // thread only surfaces the errors as notices.
            match sync.step(std::time::Duration::from_secs(1)) {
                Ok(report) => {
                    for error in report.errors { notices::say(&sync_handle, error); }
                }
                Err(error) => {
                    notices::say(&sync_handle, error.message);
                    std::thread::sleep(std::time::Duration::from_secs(5));
                }
            }
        }
    })?;
    // The activity history (centro attività) lives in its own file whatever engine the mail
    // store runs on, and the MCP process writes there too: this thread announces the rows
    // the OTHER process wrote or changed (`activity-changed`). Rows of this process are
    // skipped at the source, its services announced them themselves. A demo has no history.
    {
        let repository = state.repository();
        if repository.activity_supported() {
            let activity_handle = handle.clone();
            std::thread::Builder::new()
                .name("qamille-activity-feed".into())
                .spawn(move || {
                    let mut last = repository.activity_feed_head().unwrap_or(0);
                    loop {
                        std::thread::sleep(std::time::Duration::from_secs(2));
                        if let Ok((next, ids)) = repository.poll_activity_feed(last) {
                            last = next;
                            if !ids.is_empty() {
                                let _ = activity_handle.emit_to(
                                    "main",
                                    "app-event",
                                    qamille::application::events::AppEvent::ActivityChanged { ids },
                                );
                            }
                        }
                    }
                })?;
        }
    }
    if state.sqlite_engine {
        // Cross-process reactivity (Task 4.3, EX-005/D-crossproc): the
        // MCP process commits into the shared SQLite store and appends
        // to its change feed; this thread reads the new rows every 2 s
        // (a cheap WAL read, not an mtime watcher), synthesizes the
        // local events and wakes the scheduler for new deadlines.
        // Rows of this process are skipped at the source (pid): its
        // writers already announced them.
        let feed_state = state.clone();
        let feed_handle = handle.clone();
        std::thread::Builder::new()
            .name("qamille-change-feed".into())
            .spawn(move || {
                let repository = feed_state.repository();
                let mut last = repository.change_feed_head().unwrap_or(0);
                loop {
                    std::thread::sleep(std::time::Duration::from_secs(2));
                    let rows = match repository.poll_change_feed(last) {
                        Ok(rows) => rows,
                        Err(_) => continue,
                    };
                    if rows.is_empty() {
                        continue;
                    }
                    last = rows.last().map_or(last, |row| row.seq);
                    qamille::application::scheduler::note_schedule_change();
                    for row in rows {
                        for event in row.events() {
                            let _ = feed_handle.emit_to("main", "app-event", event);
                        }
                    }
                }
            })?;
    }
    std::thread::Builder::new()
        .name("qamille-scheduler".into())
        .spawn(move || {
            // Deadlines, not polling (INV-005): the thread sleeps until
            // the earliest snooze/remind/send/outbox deadline or until
            // a writer notes a schedule change. Wakes announce their
            // messages from the writer, so nothing is re-emitted here
            // and no file date is watched (INV-004).
            // Cross-process bridge (EX-005): on the JSON store the MCP
            // process writes deadlines into the shared file without
            // noting this process's waker, so the wait is capped to
            // keep its queued sends as timely as the old 1 s tick. On
            // the SQLite engine the change-feed poller notes the waker
            // within its own 2 s pass and the deadlines stay exact.
            // In-process writers always note the waker directly.
            const CROSS_PROCESS_CAP_MS: i64 = 2_000;
            loop {
                let deadline = match state.scheduler.next_deadline() {
                    Ok(deadline) => deadline,
                    Err(e) => {
                        notices::say(&handle, e.message);
                        std::thread::sleep(std::time::Duration::from_secs(5));
                        continue;
                    }
                };
                let wait = if state.sqlite_engine {
                    deadline
                } else {
                    let cap = state.scheduler.now_ms() + CROSS_PROCESS_CAP_MS;
                    Some(deadline.map_or(cap, |due| due.min(cap)))
                };
                state.scheduler.wait_for_deadline(wait);
                match state.scheduler.tick() {
                    Ok(notes) => {
                        for note in notes {
                            notices::say(&handle, note);
                        }
                    }
                    Err(e) => {
                        notices::say(&handle, e.message);
                    }
                }
            }
        })?;
    Ok(())
}
