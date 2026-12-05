//! L'autorità delle password (`ext::PasswordAuthority`): con una montata il core le chiede ogni
//! password che controllerebbe o scriverebbe, e tiene per sé limiti, dispositivi e codici
//! d'errore. Senza, nulla cambia (lo dicono gli altri test).
mod support;

use std::net::IpAddr;
use std::sync::{Arc, Mutex};

use axum::http::StatusCode;
use qamille_server::ServerError;
use qamille_server::ext::{BoxFut, PasswordAuthority, PasswordVerdict};
use serde_json::json;
use support::{TestResponse, TestServer, bearer, loopback, request, test_config};

/// Un'autorità finta: risponde ciò che il test ha preparato e ricorda le richieste.
#[derive(Default)]
struct Stub {
    next: Mutex<Option<Result<PasswordVerdict, ServerError>>>,
    calls: Mutex<Vec<String>>,
}

impl Stub {
    fn answer(&self, verdict: PasswordVerdict) {
        *self.next.lock().unwrap() = Some(Ok(verdict));
    }

    fn accept(&self, user_id: &str) {
        self.answer(PasswordVerdict::Accepted { user_id: user_id.to_owned() });
    }

    fn fail(&self, error: ServerError) {
        *self.next.lock().unwrap() = Some(Err(error));
    }

    fn calls(&self) -> Vec<String> {
        self.calls.lock().unwrap().clone()
    }

    fn reply(&self, call: String) -> BoxFut<'_, Result<PasswordVerdict, ServerError>> {
        self.calls.lock().unwrap().push(call);
        let next = self.next.lock().unwrap().take().unwrap_or(Ok(PasswordVerdict::Rejected));
        Box::pin(async move { next })
    }
}

impl PasswordAuthority for Stub {
    fn sign_in<'a>(
        &'a self,
        origin: IpAddr,
        identifier: &'a str,
        password: &'a str,
    ) -> BoxFut<'a, Result<PasswordVerdict, ServerError>> {
        self.reply(format!("sign_in {origin} {identifier} {password}"))
    }

    fn replace_temporary<'a>(
        &'a self,
        origin: IpAddr,
        identifier: &'a str,
        temporary_password: &'a str,
        new_password: &'a str,
    ) -> BoxFut<'a, Result<PasswordVerdict, ServerError>> {
        self.reply(format!("replace {origin} {identifier} {temporary_password} {new_password}"))
    }

    fn confirm<'a>(
        &'a self,
        origin: IpAddr,
        user_id: &'a str,
        password: &'a str,
    ) -> BoxFut<'a, Result<PasswordVerdict, ServerError>> {
        self.reply(format!("confirm {origin} {user_id} {password}"))
    }

    fn change<'a>(
        &'a self,
        origin: IpAddr,
        user_id: &'a str,
        current_password: &'a str,
        new_password: &'a str,
    ) -> BoxFut<'a, Result<PasswordVerdict, ServerError>> {
        self.reply(format!("change {origin} {user_id} {current_password} {new_password}"))
    }
}

const PASSWORD: &str = "una password lunga";
const NEW_PASSWORD: &str = "un'altra password lunga";

fn server_with_authority() -> (TestServer, Arc<Stub>) {
    let ts = TestServer::new(test_config());
    let stub = Arc::new(Stub::default());
    ts.accounts().set_password_authority(stub.clone());
    (ts, stub)
}

/// Un utente del core (con la sua provvisoria locale, che l'autorità non conosce).
async fn user(ts: &TestServer, username: &str, max_devices: Option<u32>) -> String {
    ts.accounts().create_user(username, None, max_devices).await.unwrap().id
}

async fn login(ts: &TestServer, identifier: &str, password: &str) -> TestResponse {
    request(
        &ts.public,
        "POST",
        "/v1/login",
        Some(json!({"identifier": identifier, "password": password, "device_name": "PC"})),
        loopback(),
        &[],
    )
    .await
}

async fn has_local_hash(ts: &TestServer, user_id: &str) -> Option<String> {
    let user_id = user_id.to_owned();
    ts.accounts()
        .db()
        .blocking(move |conn| {
            Ok(conn.query_row("SELECT password_hash FROM users WHERE id = ?1", [&user_id], |r| r.get(0))?)
        })
        .await
        .unwrap()
}

#[tokio::test]
async fn the_authority_decides_the_sign_in_and_the_core_issues_the_device_key() {
    let (ts, stub) = server_with_authority();
    let anna = user(&ts, "anna", None).await;

    stub.accept(&anna);
    let r = login(&ts, "anna", PASSWORD).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.text);
    assert_eq!(r.body["user_id"], anna);
    assert_eq!(r.body["username"], "anna");
    let key = r.body["device_key"].as_str().unwrap();
    assert!(key.starts_with("spk_dev_"));
    let me = request(&ts.public, "GET", "/test/whoami", None, loopback(), &[("authorization", &bearer(key))]).await;
    assert_eq!(me.body["user_id"], anna);

    assert_eq!(stub.calls(), vec![format!("sign_in 127.0.0.1 anna {PASSWORD}")]);
    assert_eq!(ts.accounts().argon2_verifications(), 0, "no local verification");
}

#[tokio::test]
async fn the_local_password_no_longer_opens_the_door() {
    let (ts, stub) = server_with_authority();
    let created = ts.accounts().create_user("anna", None, None).await.unwrap();

    // The local temporary password is right, but the authority says no.
    stub.answer(PasswordVerdict::Rejected);
    let r = login(&ts, "anna", &created.temporary_password).await;
    assert_eq!(r.status, StatusCode::UNAUTHORIZED);
    assert_eq!(r.code(), Some("invalid_credentials"));
    assert_eq!(ts.accounts().argon2_verifications(), 0);
}

#[tokio::test]
async fn an_unknown_or_disabled_user_is_refused_like_wrong_credentials() {
    let (ts, stub) = server_with_authority();
    let anna = user(&ts, "anna", None).await;

    stub.accept("no-such-user");
    assert_eq!(login(&ts, "anna", PASSWORD).await.code(), Some("invalid_credentials"));

    ts.accounts().disable_user(&anna).await.unwrap();
    stub.accept(&anna);
    let r = login(&ts, "anna", PASSWORD).await;
    assert_eq!(r.status, StatusCode::UNAUTHORIZED);
    assert_eq!(r.code(), Some("invalid_credentials"));
}

#[tokio::test]
async fn refusals_fill_the_origin_limit_before_the_authority_is_asked_again() {
    let mut config = test_config();
    config.login_max_failures_per_origin = 3;
    let ts = TestServer::new(config);
    let stub = Arc::new(Stub::default());
    ts.accounts().set_password_authority(stub.clone());
    let anna = user(&ts, "anna", None).await;

    // Different names: the wait per account is another limit.
    for name in ["a1", "a2", "a3"] {
        stub.answer(PasswordVerdict::Rejected);
        assert_eq!(login(&ts, name, PASSWORD).await.code(), Some("invalid_credentials"));
    }
    stub.accept(&anna);
    let r = login(&ts, "anna", PASSWORD).await;
    assert_eq!(r.status, StatusCode::TOO_MANY_REQUESTS, "{}", r.text);
    assert_eq!(r.code(), Some("rate_limited"));
    assert_eq!(stub.calls().len(), 3, "over the limit the authority is not asked");
}

#[tokio::test]
async fn an_error_of_the_authority_is_not_a_failed_attempt() {
    let mut config = test_config();
    config.login_max_failures_per_origin = 2;
    let ts = TestServer::new(config);
    let stub = Arc::new(Stub::default());
    ts.accounts().set_password_authority(stub.clone());
    let anna = user(&ts, "anna", None).await;

    for _ in 0..6 {
        stub.fail(ServerError::Extension {
            status: StatusCode::SERVICE_UNAVAILABLE,
            code: "authority_unavailable",
            message: "Riprova tra poco.".to_owned(),
            retry_after_s: None,
            extra: None,
        });
        let r = login(&ts, "anna", PASSWORD).await;
        assert_eq!(r.status, StatusCode::SERVICE_UNAVAILABLE);
        assert_eq!(r.code(), Some("authority_unavailable"));
    }
    stub.accept(&anna);
    assert_eq!(login(&ts, "anna", PASSWORD).await.status, StatusCode::OK);
}

#[tokio::test]
async fn a_temporary_password_goes_through_the_existing_replacement_step() {
    let (ts, stub) = server_with_authority();
    let anna = user(&ts, "anna", None).await;
    let before = has_local_hash(&ts, &anna).await;

    stub.answer(PasswordVerdict::NewPasswordRequired);
    let r = login(&ts, "anna", "provvisoria").await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    assert_eq!(r.code(), Some("password_change_required"));

    let replace = |new_password: &'static str| {
        let ts = &ts;
        async move {
            request(
                &ts.public,
                "POST",
                "/v1/login/password",
                Some(json!({
                    "identifier": "anna", "temporary_password": "provvisoria",
                    "new_password": new_password, "device_name": "PC",
                })),
                loopback(),
                &[],
            )
            .await
        }
    };
    // The core's own rules come first, and the authority is not asked.
    let asked = stub.calls().len();
    assert_eq!(replace("corta").await.code(), Some("invalid_request"));
    assert_eq!(replace("password123").await.code(), Some("password_too_common"));
    assert_eq!(replace("provvisoria").await.code(), Some("invalid_request"));
    assert_eq!(stub.calls().len(), asked);

    // Right password, but not a temporary one: the authority says so with the core's answer.
    stub.fail(qamille_server::ext::password_not_temporary());
    let r = replace(NEW_PASSWORD).await;
    assert_eq!(r.status, StatusCode::BAD_REQUEST);
    assert_eq!(r.code(), Some("invalid_request"));

    stub.accept(&anna);
    let r = replace(NEW_PASSWORD).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.text);
    assert!(r.body["device_key"].as_str().unwrap().starts_with("spk_dev_"));
    assert_eq!(stub.calls().last().unwrap(), &format!("replace 127.0.0.1 anna provvisoria {NEW_PASSWORD}"));
    assert_eq!(has_local_hash(&ts, &anna).await, before, "the core writes no local password");
}

#[tokio::test]
async fn the_device_limit_and_disabling_a_device_with_the_password_stay_with_the_core() {
    let (ts, stub) = server_with_authority();
    let anna = user(&ts, "anna", Some(1)).await;

    stub.accept(&anna);
    let first = login(&ts, "anna", PASSWORD).await;
    assert_eq!(first.status, StatusCode::OK);
    stub.accept(&anna);
    let full = login(&ts, "anna", PASSWORD).await;
    assert_eq!(full.status, StatusCode::CONFLICT);
    assert_eq!(full.code(), Some("device_limit"));
    let device_id = full.body["error"]["devices"][0]["id"].as_str().unwrap().to_owned();
    assert_eq!(device_id, first.body["device_id"]);

    let disable = |password: &'static str| {
        let (ts, device_id) = (&ts, device_id.clone());
        async move {
            request(
                &ts.public,
                "POST",
                "/v1/login/disable-device",
                Some(json!({"identifier": "anna", "password": password, "device_id": device_id})),
                loopback(),
                &[],
            )
            .await
        }
    };
    stub.answer(PasswordVerdict::Rejected);
    assert_eq!(disable("sbagliata").await.code(), Some("invalid_credentials"));
    stub.answer(PasswordVerdict::NewPasswordRequired);
    assert_eq!(disable("provvisoria").await.code(), Some("password_change_required"));
    stub.accept(&anna);
    assert_eq!(disable(PASSWORD).await.status, StatusCode::NO_CONTENT);

    stub.accept(&anna);
    assert_eq!(login(&ts, "anna", PASSWORD).await.status, StatusCode::OK);
}

/// Un utente con un dispositivo, entrato dall'autorità.
async fn signed_in(ts: &TestServer, stub: &Stub, username: &str) -> (String, String) {
    let id = user(ts, username, None).await;
    stub.accept(&id);
    let r = login(ts, username, PASSWORD).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.text);
    (id, bearer(r.body["device_key"].as_str().unwrap()))
}

#[tokio::test]
async fn the_signed_in_change_is_verified_and_made_by_the_authority() {
    let (ts, stub) = server_with_authority();
    let (anna, key) = signed_in(&ts, &stub, "anna").await;
    let (bruno, _) = signed_in(&ts, &stub, "bruno").await;
    stub.accept(&anna);
    let other = login(&ts, "anna", PASSWORD).await;
    let other_key = bearer(other.body["device_key"].as_str().unwrap());
    let before = has_local_hash(&ts, &anna).await;
    let change = |current: &'static str| {
        let (ts, key) = (&ts, key.clone());
        async move {
            request(
                &ts.public,
                "PUT",
                "/v1/account/password",
                Some(json!({"current_password": current, "new_password": NEW_PASSWORD})),
                loopback(),
                &[("authorization", &key)],
            )
            .await
        }
    };

    stub.answer(PasswordVerdict::Rejected);
    let r = change("sbagliata").await;
    assert_eq!(r.status, StatusCode::UNAUTHORIZED);
    assert_eq!(r.code(), Some("invalid_credentials"));
    // The authority names somebody else: as good as a refusal.
    stub.accept(&bruno);
    assert_eq!(change(PASSWORD).await.code(), Some("invalid_credentials"));
    stub.answer(PasswordVerdict::NewPasswordRequired);
    assert_eq!(change(PASSWORD).await.code(), Some("password_change_required"));

    stub.accept(&anna);
    let r = change(PASSWORD).await;
    assert_eq!(r.status, StatusCode::NO_CONTENT, "{}", r.text);
    assert_eq!(stub.calls().last().unwrap(), &format!("change 127.0.0.1 {anna} {PASSWORD} {NEW_PASSWORD}"));
    assert_eq!(has_local_hash(&ts, &anna).await, before, "the core writes no local password");
    // As without an authority: this device stays, the others are signed out.
    let me = request(&ts.public, "GET", "/test/whoami", None, loopback(), &[("authorization", &key)]).await;
    assert_eq!(me.status, StatusCode::OK);
    let gone = request(&ts.public, "GET", "/test/whoami", None, loopback(), &[("authorization", &other_key)]).await;
    assert_eq!(gone.status, StatusCode::UNAUTHORIZED);
    assert_eq!(ts.accounts().argon2_verifications(), 0);
}

#[tokio::test]
async fn ten_refusals_in_a_row_still_revoke_the_key() {
    let (ts, stub) = server_with_authority();
    let (_, key) = signed_in(&ts, &stub, "anna").await;
    for _ in 0..10 {
        stub.answer(PasswordVerdict::Rejected);
        let r = request(
            &ts.public,
            "PUT",
            "/v1/account/password",
            Some(json!({"current_password": "sbagliata", "new_password": NEW_PASSWORD})),
            loopback(),
            &[("authorization", &key)],
        )
        .await;
        assert_eq!(r.code(), Some("invalid_credentials"), "{}", r.text);
    }
    let me = request(&ts.public, "GET", "/test/whoami", None, loopback(), &[("authorization", &key)]).await;
    assert_eq!(me.status, StatusCode::UNAUTHORIZED, "the key is revoked after ten wrong passwords");
}

#[tokio::test]
async fn deleting_the_account_asks_the_authority_to_confirm_the_password() {
    let (ts, stub) = server_with_authority();
    let (anna, key) = signed_in(&ts, &stub, "anna").await;
    let delete = |password: &'static str| {
        let (ts, key) = (&ts, key.clone());
        async move {
            request(&ts.public, "DELETE", "/v1/account", Some(json!({"password": password})), loopback(), &[("authorization", &key)])
                .await
        }
    };

    stub.answer(PasswordVerdict::Rejected);
    assert_eq!(delete("sbagliata").await.code(), Some("invalid_credentials"));
    stub.accept(&anna);
    let r = delete(PASSWORD).await;
    assert_eq!(r.status, StatusCode::NO_CONTENT, "{}", r.text);
    assert_eq!(stub.calls().last().unwrap(), &format!("confirm 127.0.0.1 {anna} {PASSWORD}"));
    assert!(ts.accounts().profile(&anna).await.is_err(), "the user is gone");
}
