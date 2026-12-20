//! Gli appigli del core per l'invio programmato dell'enterprise (specifica «Invio programmato sul
//! server», P6): rotte con limiti propri, elementi di sincronizzazione aperti e riscritti senza un
//! dispositivo, chiave derivata, passi delle estensioni in `sync rekey` e `sync reset --yes`, il nome
//! della migrazione dell'enterprise tollerato.
#![allow(dead_code)]

mod support;

use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use axum::Router;
use axum::body::Bytes;
use axum::routing::{get, put};
use qamille_server::cli::{self, Cli};
use qamille_server::db::{CORE_MIGRATIONS, Db};
use qamille_server::ext::SyncMaintenance;
use qamille_server::http::RouteLimits;
use qamille_server::sync::SyncKey;
use qamille_server::sync::store::{self, Probe, PutOutcome, SERVER_WRITER};
use qamille_server::{Server, ServerError, StartError};
use support::sync_client::{SyncClient, account_item, item_id};
use support::{
    TEST_SYNC_KEY, TempDir, TestServer, loopback, request_raw, sync_config, test_config,
    user_with_device,
};

const NEW_KEY: &str = "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";
const PASSWORD: &str = "una password lunga";
/// L'etichetta della chiave dell'estensione di prova.
const LABEL: &str = "qamille-test-extension-v1";

// --- Rotte con limiti propri ----------------------------------------------------------

/// Il core da solo, su una cartella nuova (la cartella vive quanto il test).
fn core_server() -> (Server, TempDir) {
    let dir = TempDir::new();
    let mut config = test_config();
    config.data_dir = dir.path().to_path_buf();
    (Server::open(config).expect("server core"), dir)
}

fn upload(path: &'static str) -> Router {
    Router::new().route(path, put(|body: Bytes| async move { body.len().to_string() }))
}

const BIG: RouteLimits = RouteLimits {
    max_body_bytes: 256 * 1024,
    timeout: Duration::from_secs(600),
};

#[tokio::test]
async fn a_limited_route_takes_bodies_over_64_kib_up_to_its_own_limit() {
    let (core, _dir) = core_server();
    let router = core
        .with_public_limited(upload("/v1/test/upload"), BIG)
        .with_public(upload("/v1/test/small"))
        .try_public_router()
        .unwrap();
    let r = request_raw(&router, "PUT", "/v1/test/upload", Some(vec![b'x'; 200 * 1024]), loopback(), &[]).await;
    assert_eq!((r.status.as_u16(), r.text.as_str()), (200, "204800"), "{}", r.text);
    assert_eq!(r.headers["cache-control"], "no-store");
    let r = request_raw(&router, "PUT", "/v1/test/upload", Some(vec![b'x'; 300 * 1024]), loopback(), &[]).await;
    assert_eq!((r.status.as_u16(), r.code()), (413, Some("payload_too_large")), "{}", r.text);
    // Le altre rotte delle estensioni restano a 64 KiB, e il fallback è quello del core.
    let r = request_raw(&router, "PUT", "/v1/test/small", Some(vec![b'x'; 100 * 1024]), loopback(), &[]).await;
    assert_eq!((r.status.as_u16(), r.code()), (413, Some("payload_too_large")), "{}", r.text);
    let r = request_raw(&router, "GET", "/v1/test/nothing", None, loopback(), &[]).await;
    assert_eq!((r.status.as_u16(), r.code()), (404, Some("not_found")), "{}", r.text);
}

#[tokio::test(start_paused = true)]
async fn a_limited_route_has_its_own_timeout() {
    let slow = || {
        Router::new().route(
            "/v1/test/slow",
            get(|| async {
                tokio::time::sleep(Duration::from_secs(45)).await;
                "fatto"
            }),
        )
    };
    let (core, _dir) = core_server();
    let router = core.with_public_limited(slow(), BIG).try_public_router().unwrap();
    let r = request_raw(&router, "GET", "/v1/test/slow", None, loopback(), &[]).await;
    assert_eq!((r.status.as_u16(), r.text.as_str()), (200, "fatto"));
    let (core, _dir) = core_server();
    let router = core.with_public(slow()).try_public_router().unwrap();
    let r = request_raw(&router, "GET", "/v1/test/slow", None, loopback(), &[]).await;
    assert_eq!((r.status.as_u16(), r.code()), (408, Some("timeout")), "{}", r.text);
}

#[tokio::test]
async fn a_limited_route_that_the_core_has_is_a_start_error() {
    let (core, _dir) = core_server();
    let extra = Router::new().route("/v1/account", get(|| async { "x" }));
    assert!(matches!(
        core.with_public_limited(extra, BIG).try_public_router(),
        Err(StartError::DuplicateRoute(_))
    ));
}

// --- Elementi di sincronizzazione senza un dispositivo ------------------------------------

#[tokio::test]
async fn an_extension_opens_an_item_of_a_user_without_a_device() {
    let ts = TestServer::new(sync_config());
    let mario = user_with_device(&ts, "mario", PASSWORD).await;
    let anna = user_with_device(&ts, "anna", PASSWORD).await;
    let client = SyncClient::new(&ts.public, &mario.device_key);
    assert_eq!(client.put(&item_id(1), 0, account_item("TOKEN-1")).await.status, 200);
    assert_eq!(client.put(&item_id(2), 0, account_item("TOKEN-2")).await.status, 200);
    assert_eq!(client.delete(&item_id(2), None).await.status, 200);
    let service = ts.server.sync_service().unwrap();
    let item = service.open_for_user(&mario.user_id, &item_id(1)).await.unwrap().expect("elemento");
    assert_eq!(item.version, 1);
    assert!(item.item.as_ref().unwrap().get().contains("TOKEN-1"));
    // Cancellato, mai esistito, di un altro utente: niente.
    assert!(service.open_for_user(&mario.user_id, &item_id(2)).await.unwrap().is_none());
    assert!(service.open_for_user(&mario.user_id, &item_id(3)).await.unwrap().is_none());
    assert!(service.open_for_user(&anna.user_id, &item_id(1)).await.unwrap().is_none());
    // Un id non valido è una richiesta sbagliata; un utente disattivato non si usa.
    assert!(matches!(
        service.open_for_user(&mario.user_id, "abc").await,
        Err(ServerError::InvalidRequest(_))
    ));
    ts.accounts().disable_user(&mario.user_id).await.unwrap();
    assert!(matches!(
        service.open_for_user(&mario.user_id, &item_id(1)).await,
        Err(ServerError::Unauthorized)
    ));
}

#[tokio::test]
async fn an_extension_replaces_an_item_as_the_server_with_the_version_rule() {
    let ts = TestServer::new(sync_config());
    let mario = user_with_device(&ts, "mario", PASSWORD).await;
    let client = SyncClient::new(&ts.public, &mario.device_key);
    assert_eq!(client.put(&item_id(1), 0, account_item("OLD")).await.status, 200);
    let service = ts.server.sync_service().unwrap();
    let raw = |marker: &str| serde_json::value::to_raw_value(&account_item(marker)).unwrap();
    match service.replace_for_user(&mario.user_id, &item_id(1), 1, raw("NEW")).await.unwrap() {
        PutOutcome::Written { version, .. } => assert_eq!(version, 2),
        other => panic!("{other:?}"),
    }
    let listed = client.list(0).await;
    let item = &listed.body["items"][0];
    assert_eq!(item["updated_by_device"], SERVER_WRITER);
    assert_eq!(item["item"]["credential"]["refresh_token"], "NEW");
    // Una versione vecchia è un conflitto con l'elemento attuale; un elemento che non c'è non si crea.
    match service.replace_for_user(&mario.user_id, &item_id(1), 1, raw("STALE")).await.unwrap() {
        PutOutcome::Conflict(Some(current)) => assert_eq!(current.version, 2),
        other => panic!("{other:?}"),
    }
    assert!(matches!(
        service.replace_for_user(&mario.user_id, &item_id(9), 0, raw("NEW")).await.unwrap(),
        PutOutcome::Conflict(None)
    ));
    assert_eq!(client.list(0).await.body["items"].as_array().unwrap().len(), 1);
}

#[tokio::test]
async fn the_derived_key_is_the_hkdf_of_the_server_key() {
    let ts = TestServer::new(sync_config());
    let service = ts.server.sync_service().unwrap();
    let parent = SyncKey::parse(TEST_SYNC_KEY).unwrap();
    assert!(service.derived_key(LABEL).same_as(&parent.derive(LABEL)));
    assert!(!service.derived_key(LABEL).same_as(&parent));
}

// --- Passi delle estensioni in `sync rekey` e `sync reset --yes` -----------------------------

/// Un'estensione di prova: tiene due segreti in una tabella sua, cifrati con la chiave derivata.
struct Secrets {
    fail: bool,
    cleaned: Arc<AtomicBool>,
}

impl SyncMaintenance for Secrets {
    fn rekey(
        &self,
        tx: &rusqlite::Transaction<'_>,
        old: &SyncKey,
        new: &SyncKey,
    ) -> Result<String, ServerError> {
        if self.fail {
            return Err(ServerError::internal("passo dell'estensione non riuscito"));
        }
        let (old, new) = (old.derive(LABEL), new.derive(LABEL));
        let rows: Vec<(i64, Vec<u8>, Vec<u8>)> = {
            let mut stmt = tx.prepare("SELECT id, nonce, ciphertext FROM ext_secrets")?;
            stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
                .collect::<Result<_, _>>()?
        };
        for (id, nonce, ciphertext) in &rows {
            let plain = old
                .open("ext", &id.to_string(), nonce, ciphertext)
                .map_err(|_| ServerError::internal("un segreto non si apre"))?;
            let sealed = new.seal("ext", &id.to_string(), &plain);
            tx.execute(
                "UPDATE ext_secrets SET nonce = ?2, ciphertext = ?3 WHERE id = ?1",
                rusqlite::params![id, &sealed.nonce[..], &sealed.ciphertext],
            )?;
        }
        Ok(format!("{} segreti dell'estensione ricifrati", rows.len()))
    }

    fn reset(&self, tx: &rusqlite::Transaction<'_>) -> Result<String, ServerError> {
        if self.fail {
            return Err(ServerError::internal("passo dell'estensione non riuscito"));
        }
        let removed = tx.execute("DELETE FROM ext_secrets", [])?;
        Ok(format!("{removed} segreti dell'estensione tolti"))
    }

    fn after_reset(&self) {
        self.cleaned.store(true, Ordering::SeqCst);
    }
}

/// Un elemento di sincronizzazione e due segreti dell'estensione, cifrati con la chiave dei test.
async fn seeded() -> TestServer {
    let ts = TestServer::new(sync_config());
    let mario = user_with_device(&ts, "mario", PASSWORD).await;
    let client = SyncClient::new(&ts.public, &mario.device_key);
    assert_eq!(client.put(&item_id(1), 0, account_item("MARKER")).await.status, 200);
    let key = SyncKey::parse(TEST_SYNC_KEY).unwrap().derive(LABEL);
    ts.accounts()
        .db()
        .blocking(move |c| {
            c.execute_batch(
                "CREATE TABLE ext_secrets (id INTEGER PRIMARY KEY, nonce BLOB NOT NULL, ciphertext BLOB NOT NULL)",
            )?;
            for id in 1..=2i64 {
                let sealed = key.seal("ext", &id.to_string(), b"SEGRETO");
                c.execute(
                    "INSERT INTO ext_secrets (id, nonce, ciphertext) VALUES (?1, ?2, ?3)",
                    rusqlite::params![id, &sealed.nonce[..], &sealed.ciphertext],
                )?;
            }
            Ok(())
        })
        .await
        .unwrap();
    ts
}

/// `sync …` con la riga di comando del core, nello stesso processo, sul database di `dir`, con le
/// chiavi date e il passo dell'estensione.
fn run_sync(dir: PathBuf, args: &[&str], key: Option<&str>, old: Option<&str>, step: Secrets) {
    let (key, old) = (key.map(str::to_owned), old.map(str::to_owned));
    let step: Arc<dyn SyncMaintenance> = Arc::new(step);
    let _ = cli::run(
        args.iter().map(|a| (*a).to_owned()).collect(),
        Cli {
            program: "qamille-server",
            version: "0",
            open: Box::new(move |_: Option<&std::path::Path>| {
                let mut config = test_config();
                config.data_dir = dir.clone();
                config.sync.key = key.as_deref().map(|k| SyncKey::parse(k).unwrap());
                config.sync.old_key = old.as_deref().map(|k| SyncKey::parse(k).unwrap());
                Server::open(config)
                    .map(|server| server.with_sync_maintenance(Arc::clone(&step)))
                    .map_err(|e| e.to_string())
            }),
        },
    );
}

async fn probe(ts: &TestServer, key: &str) -> Probe {
    let key = SyncKey::parse(key).unwrap();
    ts.accounts().db().blocking(move |c| Ok(store::probe(c, &key).unwrap())).await.unwrap()
}

/// Quanti segreti dell'estensione si aprono con la chiave derivata da `key`.
async fn secrets_opening_with(ts: &TestServer, key: &str) -> usize {
    let key = SyncKey::parse(key).unwrap().derive(LABEL);
    ts.accounts()
        .db()
        .blocking(move |c| {
            let rows: Vec<(i64, Vec<u8>, Vec<u8>)> = {
                let mut stmt = c.prepare("SELECT id, nonce, ciphertext FROM ext_secrets")?;
                stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
                    .collect::<Result<_, _>>()?
            };
            Ok(rows
                .iter()
                .filter(|(id, nonce, ciphertext)| key.open("ext", &id.to_string(), nonce, ciphertext).is_ok())
                .count())
        })
        .await
        .unwrap()
}

async fn secret_rows(ts: &TestServer) -> i64 {
    ts.accounts()
        .db()
        .blocking(|c| Ok(c.query_row("SELECT COUNT(*) FROM ext_secrets", [], |r| r.get(0))?))
        .await
        .unwrap()
}

fn step(fail: bool) -> (Secrets, Arc<AtomicBool>) {
    let cleaned = Arc::new(AtomicBool::new(false));
    (Secrets { fail, cleaned: Arc::clone(&cleaned) }, cleaned)
}

#[test]
fn rekey_reencrypts_the_extension_data_in_the_same_run() {
    let rt = tokio::runtime::Runtime::new().unwrap();
    let ts = rt.block_on(seeded());
    let (secrets, cleaned) = step(false);
    run_sync(ts.dir.path().to_path_buf(), &["sync", "rekey"], Some(NEW_KEY), Some(TEST_SYNC_KEY), secrets);
    assert_eq!(rt.block_on(probe(&ts, NEW_KEY)), Probe::Opens);
    assert_eq!(rt.block_on(secrets_opening_with(&ts, NEW_KEY)), 2);
    assert_eq!(rt.block_on(secrets_opening_with(&ts, TEST_SYNC_KEY)), 0);
    assert!(!cleaned.load(Ordering::SeqCst), "after_reset è solo di sync reset");
}

#[test]
fn a_failing_extension_step_undoes_the_core_rekey() {
    let rt = tokio::runtime::Runtime::new().unwrap();
    let ts = rt.block_on(seeded());
    let (secrets, _) = step(true);
    run_sync(ts.dir.path().to_path_buf(), &["sync", "rekey"], Some(NEW_KEY), Some(TEST_SYNC_KEY), secrets);
    assert_eq!(rt.block_on(probe(&ts, TEST_SYNC_KEY)), Probe::Opens);
    assert_eq!(rt.block_on(probe(&ts, NEW_KEY)), Probe::DoesNotOpen);
    assert_eq!(rt.block_on(secrets_opening_with(&ts, TEST_SYNC_KEY)), 2);
}

#[test]
fn reset_runs_the_extension_step_and_then_its_cleanup_without_any_key() {
    let rt = tokio::runtime::Runtime::new().unwrap();
    let ts = rt.block_on(seeded());
    let (secrets, cleaned) = step(false);
    run_sync(ts.dir.path().to_path_buf(), &["sync", "reset", "--yes"], None, None, secrets);
    assert!(cleaned.load(Ordering::SeqCst));
    assert_eq!(rt.block_on(probe(&ts, TEST_SYNC_KEY)), Probe::Empty);
    assert_eq!(rt.block_on(secret_rows(&ts)), 0);
}

#[test]
fn a_failing_reset_step_deletes_nothing_and_skips_the_cleanup() {
    let rt = tokio::runtime::Runtime::new().unwrap();
    let ts = rt.block_on(seeded());
    let (secrets, cleaned) = step(true);
    run_sync(ts.dir.path().to_path_buf(), &["sync", "reset", "--yes"], None, None, secrets);
    assert!(!cleaned.load(Ordering::SeqCst));
    assert_eq!(rt.block_on(probe(&ts, TEST_SYNC_KEY)), Probe::Opens);
    assert_eq!(rt.block_on(secret_rows(&ts)), 2);
}

// --- Migrazione dell'enterprise ---------------------------------------------------------

#[test]
fn the_core_opens_a_database_with_the_outbox_migration_of_the_enterprise() {
    let dir = TempDir::new();
    let path = dir.path().join("server.db");
    drop(Db::open(&path, CORE_MIGRATIONS).unwrap());
    rusqlite::Connection::open(&path)
        .unwrap()
        .execute(
            "INSERT INTO schema_migrations (name, applied_at) VALUES ('ent-010-outbox', 'x')",
            [],
        )
        .unwrap();
    assert!(Db::open(&path, CORE_MIGRATIONS).is_ok());
}
