//! I punti di estensione del core: tratti e tipi che l'enterprise (o un altro crate)
//! implementa per cambiare il comportamento senza toccare i file del core.

use crate::error::ServerError;

pub type BoxFut<'a, T> = std::pin::Pin<Box<dyn std::future::Future<Output = T> + Send + 'a>>;

/// Una risorsa del server che può richiedere un diritto.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Resource {
    Compute,
    /// La trascrizione (`/v1/audio/transcriptions`): una risorsa a parte, così una quota
    /// finita non blocca anche la ricerca per significato.
    Transcription,
    Llm,
    Sync,
    /// L'invio programmato sul server (un'estensione): solo ciò che fa partire posta, non leggere
    /// la propria coda né fermarla.
    ScheduledSend,
}

/// Il diritto di un utente a una risorsa. Senza diritto: `ServerError::SubscriptionRequired`
/// (o un'altra `ServerError`). Senza `Entitlement` ogni utente attivo può usare il calcolo.
pub trait Entitlement: Send + Sync + 'static {
    fn require<'a>(
        &'a self,
        user_id: &'a str,
        resource: Resource,
    ) -> BoxFut<'a, Result<(), ServerError>>;
}

/// Chi vuole sapere che un utente o un dispositivo non esistono più (per ripulire i suoi
/// dati). Si chiama **dopo il commit**, sullo stesso thread di chi ha fatto l'operazione:
/// non deve bloccare né fallire.
pub trait AccountObserver: Send + Sync + 'static {
    fn user_deleted(&self, user_id: &str);
    fn device_revoked(&self, device_id: &str);
}

/// Un passo in più di `sync rekey` e `sync reset --yes` per i dati che un'estensione cifra con una
/// chiave derivata da `QAMILLE_SYNC_KEY` ([`crate::sync::SyncKey::derive`]). La riga di comando lo
/// chiama nella **stessa transazione** del suo passo, dopo di esso: un errore annulla anche quello,
/// così il database non resta mai cifrato con due chiavi. Ogni metodo restituisce una riga per chi
/// ha lanciato il comando, senza chiavi né contenuti.
pub trait SyncMaintenance: Send + Sync + 'static {
    /// Ricifra con `new` ciò che oggi si apre con `old`.
    fn rekey(
        &self,
        tx: &rusqlite::Transaction<'_>,
        old: &crate::sync::SyncKey,
        new: &crate::sync::SyncKey,
    ) -> Result<String, ServerError>;

    /// Toglie ciò che senza gli elementi di sincronizzazione non può più servire. Non riceve
    /// chiavi: `sync reset --yes` è il rimedio a una chiave persa.
    fn reset(&self, tx: &rusqlite::Transaction<'_>) -> Result<String, ServerError>;

    /// Dopo il commit di `reset`: ciò che sta fuori dal database (file). Non deve fallire né
    /// bloccare a lungo.
    fn after_reset(&self) {}
}

/// Chi può opporsi alla cancellazione di un utente (per esempio perché ha un abbonamento che
/// continua a incassare). Si chiama **prima** della cancellazione, con l'id dell'utente, dopo che
/// la persona ha confermato con la password (o l'amministratore ha chiesto): un `Err` ferma tutto
/// e il suo messaggio arriva a chi ha chiesto. Un `Ok` può aver fatto qualcosa (disdire).
pub type DeletionGuard =
    std::sync::Arc<dyn Fn(String /* user_id */) -> BoxFut<'static, Result<(), ServerError>> + Send + Sync>;

/// Un oggetto JSON da arricchire o da aggiungere a una risposta del core.
pub type JsonMap = serde_json::Map<String, serde_json::Value>;

/// Aggiunge campi a `GET /v1/info`, dopo quelli del core.
pub type InfoExtension = std::sync::Arc<dyn Fn(&mut JsonMap) + Send + Sync>;

/// Campi in più di `GET /v1/account` per un utente (dopo quelli del core).
pub type AccountExtension = std::sync::Arc<
    dyn Fn(String /* user_id */) -> BoxFut<'static, Result<JsonMap, ServerError>> + Send + Sync,
>;

/// Campi in più di `GET /admin/api/users`: `top` nel corpo, `per_user` (o
/// `per_user_default` se l'utente manca) in ogni elemento di `users`.
pub struct AdminUsersExtra {
    pub top: JsonMap,
    pub per_user: std::collections::HashMap<String, JsonMap>,
    pub per_user_default: JsonMap,
}

pub type AdminUsersExtension =
    std::sync::Arc<dyn Fn() -> BoxFut<'static, Result<AdminUsersExtra, ServerError>> + Send + Sync>;

/// Conferma, rifacendo l'accesso con un provider esterno, chi cancella il proprio account:
/// `(origine, codice, verificatore)` → id dell'utente che si è appena autenticato.
pub type ReauthExtension = std::sync::Arc<
    dyn Fn(std::net::IpAddr, &str, &str) -> Result<String, ServerError> + Send + Sync,
>;

/// L'esito di una richiesta a una [`PasswordAuthority`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PasswordVerdict {
    /// Password giusta: l'id dell'utente del core (l'autorità lo ha trovato, o creato con le
    /// funzioni pubbliche di `Accounts`).
    Accepted { user_id: String },
    /// Password giusta ma provvisoria: prima va sostituita (`password_change_required`).
    NewPasswordRequired,
    /// Credenziali sbagliate, o account che non può entrare: un tentativo fallito.
    Rejected,
}

/// Chi verifica e cambia le password al posto dell'hash locale. Con un'autorità il core le chiede
/// ogni volta che controllerebbe o scriverebbe una password, e tiene per sé il resto: validazione,
/// limiti per origine e per account, serie della chiave, dispositivi, codici d'errore.
///
/// Un `Err` non è un esito (autorità non raggiungibile, un passo che il core non conosce):
/// arriva al client com'è e non conta né come successo né come tentativo fallito. Nessun metodo
/// scrive password, token o chiavi nei log.
pub trait PasswordAuthority: Send + Sync + 'static {
    /// `POST /v1/login` e `POST /v1/login/disable-device`: l'identificativo com'è stato scritto
    /// (username o email) e la password.
    fn sign_in<'a>(
        &'a self,
        origin: std::net::IpAddr,
        identifier: &'a str,
        password: &'a str,
    ) -> BoxFut<'a, Result<PasswordVerdict, ServerError>>;

    /// `POST /v1/login/password`: sostituisce la provvisoria con la nuova, che il core ha già
    /// validato. Una password giusta ma non provvisoria non cambia nulla ed è
    /// [`password_not_temporary`].
    fn replace_temporary<'a>(
        &'a self,
        origin: std::net::IpAddr,
        identifier: &'a str,
        temporary_password: &'a str,
        new_password: &'a str,
    ) -> BoxFut<'a, Result<PasswordVerdict, ServerError>>;

    /// La password attuale di un utente già collegato (oggi: la cancellazione dell'account).
    /// Vale solo `Accepted` con lo stesso `user_id`.
    fn confirm<'a>(
        &'a self,
        origin: std::net::IpAddr,
        user_id: &'a str,
        password: &'a str,
    ) -> BoxFut<'a, Result<PasswordVerdict, ServerError>>;

    /// `PUT /v1/account/password`: verifica la password attuale e mette la nuova, in un passo.
    /// Vale solo `Accepted` con lo stesso `user_id`.
    fn change<'a>(
        &'a self,
        origin: std::net::IpAddr,
        user_id: &'a str,
        current_password: &'a str,
        new_password: &'a str,
    ) -> BoxFut<'a, Result<PasswordVerdict, ServerError>>;
}

/// `400 invalid_request`: a `POST /v1/login/password` è arrivata una password giusta ma non
/// provvisoria. La stessa risposta del core e di un'autorità.
pub fn password_not_temporary() -> ServerError {
    ServerError::InvalidRequest(
        "La password non è provvisoria: accedi con la tua password.".to_owned(),
    )
}

/// Chi serve la pagina `/admin`: il core (la sua) o un'estensione (con la sua, montata come
/// rotta). Le rotte `/admin/api/*` del core ci sono sempre.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum AdminPage {
    #[default]
    Core,
    Extension,
}

/// `400 invalid_code`: un codice monouso (di conferma, o di un accesso rifatto) sbagliato,
/// scaduto o già usato. La stessa risposta del core e delle estensioni.
pub fn invalid_code() -> ServerError {
    ServerError::Extension {
        status: axum::http::StatusCode::BAD_REQUEST,
        code: "invalid_code",
        message: "Codice non valido o scaduto.".to_owned(),
        retry_after_s: None,
        extra: None,
    }
}
