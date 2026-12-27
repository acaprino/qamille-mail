//! Shared stdio host. Business operations are delegated to application services.
use crate::{
    application::{AppError, AppResult, ServiceContext, ports::StoreRepository},
    domain::{
        emails::Withheld,
        outbox::Delivery,
        undo::{UndoAction, UndoOperation},
    },
    infrastructure::{
        gateways::*,
        mcp_config::{self, Profile},
    },
    model::{Access, Account, Draft, Store},
};
use serde_json::{Value, json};
use std::{
    fs::OpenOptions,
    io::{BufRead, Write},
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
};

const VERSIONS: &[&str] = &["2026-07-28", "2025-11-25", "2025-06-18"];
const MAX_INPUT: usize = 1024 * 1024;
const MAX_OUTPUT: usize = 256 * 1024;

pub fn context() -> AppResult<Arc<ServiceContext>> {
    // The engine the window uses too: two processes on two engines would split the mail data.
    let opened = crate::infrastructure::store_migration::open_workspace(&Store::data_dir(), None)?;
    let repository = crate::infrastructure::workspace_guard::hold_reader(opened.repository, opened.guard);
    repository.read_shared()?;
    // The same factory as the window (D9, A11): the session is only read from the vault, and
    // only for the compute routes.
    crate::infrastructure::compute_factory::configure(repository.clone(), Arc::new(KeyringSecrets));
    Ok(Arc::new(ServiceContext { compute: crate::infrastructure::compute_factory::routed(),
        events: Arc::new(crate::application::ports::NullSink),
        repository,
        mail: Arc::new(
            crate::infrastructure::provider_registry::ProviderRegistry::initial(
                Store::data_dir().join("attachments"),
            ),
        ),
        secrets: Arc::new(KeyringSecrets),
        clock: Arc::new(SystemClock),
        attachments: Arc::new(LocalAttachments),
    }))
}

/// Project account data before services see it and merge only visible accounts at commit.
struct ScopedRepository {
    base: Arc<dyn StoreRepository>,
    profile: Profile,
    name: Option<String>,
}
impl ScopedRepository {
    fn verify(&self, store: &Store) -> AppResult<()> {
        if let Some(name) = &self.name {
            let current = mcp_config::profile(name, store.settings.mcp_access)?;
            if serde_json::to_value(current)? != serde_json::to_value(&self.profile)? {
                return Err(AppError::new(
                    "permission_denied",
                    "MCP permissions changed during the operation",
                ));
            }
        }
        Ok(())
    }
    /// `store` as this profile sees it.
    fn visible(&self, mut store: Store) -> AppResult<Store> {
        self.verify(&store)?;
        let accounts = self.visible_accounts(&store);
        store.settings.mcp_access = self.profile.access;
        if let Some(ids) = accounts {
            Hidden::take(&mut store, &ids);
        }
        Ok(store)
    }
    /// The accounts of the profile, `None` for all. Certified mailboxes are never among them.
    fn visible_accounts(&self, store: &Store) -> Option<Vec<u32>> {
        if !store.accounts.iter().any(|a| a.is_pec()) {
            return self.profile.account_ids.clone();
        }
        Some(
            store
                .accounts
                .iter()
                .filter(|a| !a.is_pec() && self.profile.account_ids.as_ref().is_none_or(|ids| ids.contains(&a.id)))
                .map(|a| a.id)
                .collect(),
        )
    }
    /// Runs `operation` on `store` with only what the profile sees in it, then puts the rest back
    /// where it was, also when the operation failed or left something outside the profile.
    fn in_scope(&self, store: &mut Store, operation: &mut dyn FnMut(&mut Store) -> AppResult<()>) -> AppResult<()> {
        self.verify(store)?;
        let accounts = self.visible_accounts(store);
        // The MCP profile never grants permission to elevate assistant access.
        let access = std::mem::replace(&mut store.settings.mcp_access, self.profile.access);
        let hidden = accounts.as_deref().map(|ids| Hidden::take(store, ids));
        let result = operation(store).and_then(|()| {
            let inside = store.settings.mcp_access == self.profile.access
                && accounts.as_deref().is_none_or(|ids| Hidden::nothing_beyond(store, ids));
            if inside {
                return Ok(());
            }
            Err(AppError::new(
                "permission_denied",
                "An operation referenced an account or calendar outside this profile",
            ))
        });
        store.settings.mcp_access = access;
        if let Some(hidden) = hidden {
            hidden.put_back(store);
        }
        result
    }
}

/// One record of a list a profile sees in part.
enum Slot<T> {
    Hidden(T),
    /// The id of a record the profile sees.
    Seen(u64),
}
/// Leaves in `items` those `seen` accepts, and returns what puts the others back in their places.
fn take_hidden<T>(items: &mut Vec<T>, id: impl Fn(&T) -> u64, seen: impl Fn(&T) -> bool) -> Vec<Slot<T>> {
    let mut visible = Vec::new();
    let slots = std::mem::take(items)
        .into_iter()
        .map(|item| {
            if !seen(&item) {
                return Slot::Hidden(item);
            }
            let id = id(&item);
            visible.push(item);
            Slot::Seen(id)
        })
        .collect();
    *items = visible;
    slots
}
/// The reverse of `take_hidden`: removed records leave no gap, new ones come last.
fn put_hidden<T>(items: &mut Vec<T>, slots: Vec<Slot<T>>, id: impl Fn(&T) -> u64) {
    let mut visible = std::mem::take(items).into_iter().peekable();
    for slot in slots {
        match slot {
            Slot::Hidden(item) => items.push(item),
            Slot::Seen(was) => items.extend(visible.next_if(|item| id(item) == was)),
        }
    }
    items.extend(visible);
}

/// The mail of the accounts a profile does not see.
struct Hidden {
    accounts: Vec<Slot<Account>>,
    emails: Withheld,
    drafts: Vec<Slot<Draft>>,
    outbox: Vec<Slot<Delivery>>,
    undo_actions: Vec<Slot<UndoAction>>,
}
impl Hidden {
    fn take(store: &mut Store, ids: &[u32]) -> Self {
        let mut undo_actions = std::mem::take(&mut store.undo_actions);
        let mut hidden = Self {
            accounts: take_hidden(&mut store.accounts, |a| u64::from(a.id), |a| ids.contains(&a.id)),
            emails: store.emails.restrict(ids),
            drafts: take_hidden(&mut store.drafts, |d| d.id, |d| ids.contains(&d.account_id)),
            outbox: take_hidden(&mut store.outbox, |d| d.id, |d| ids.contains(&d.draft.account_id)),
            undo_actions: Vec::new(),
        };
        hidden.undo_actions = take_hidden(&mut undo_actions, |a| a.id, |a| Self::sees_action(store, a));
        store.undo_actions = undo_actions;
        hidden
    }
    /// A queued action is seen with the message or the draft it is about.
    fn sees_action(store: &Store, action: &UndoAction) -> bool {
        match &action.operation {
            UndoOperation::Mail { email_id, .. } => store.email(*email_id).is_some(),
            other => other.draft_id().is_some_and(|id| store.drafts.iter().any(|draft| draft.id == id)),
        }
    }
    fn nothing_beyond(store: &Store, ids: &[u32]) -> bool {
        store.accounts.iter().all(|a| ids.contains(&a.id))
            && !store.emails.reaches_beyond(ids)
            && store.drafts.iter().all(|d| ids.contains(&d.account_id))
            && store.outbox.iter().all(|d| ids.contains(&d.draft.account_id))
            && store.undo_actions.iter().all(|action| Self::sees_action(store, action))
    }
    fn put_back(self, store: &mut Store) {
        put_hidden(&mut store.accounts, self.accounts, |a| u64::from(a.id));
        store.emails.restore(self.emails);
        put_hidden(&mut store.drafts, self.drafts, |d| d.id);
        put_hidden(&mut store.outbox, self.outbox, |d| d.id);
        put_hidden(&mut store.undo_actions, self.undo_actions, |a| a.id);
    }
}
impl StoreRepository for ScopedRepository {
    fn includes_local_contacts(&self) -> bool {
        self.profile.account_ids.is_none() && self.base.includes_local_contacts()
    }
    fn append_activity(&self, entry: &crate::domain::activity::NewActivity, at_ms: i64) -> AppResult<Option<i64>> {
        // The operation has already committed. Keep its audit even when permissions change
        // between commit and logging. The scoped wrapper exposes no unfiltered history.
        self.base.append_activity(entry, at_ms)
    }
    fn read(&self) -> AppResult<Store> {
        self.visible(self.base.read()?)
    }
    fn read_pinned(&self) -> AppResult<Arc<Store>> {
        self.visible(Arc::unwrap_or_clone(self.base.read_pinned()?)).map(Arc::new)
    }
    fn correspondents(&self) -> AppResult<Arc<crate::domain::contact_view::Correspondents>> {
        let store = self.base.read_shared()?;
        self.verify(&store)?;
        let people = self.base.correspondents()?;
        Ok(match self.visible_accounts(&store) {
            Some(ids) => Arc::new(people.of_accounts(&ids)),
            None => people,
        })
    }
    fn transaction(&self, operation: &mut dyn FnMut(&mut Store) -> AppResult<()>) -> AppResult<()> {
        self.base.transaction(&mut |store| self.in_scope(store, operation))
    }
    fn reconcile_storage(&self) -> AppResult<()> {
        self.base.reconcile_storage()
    }
    fn message_storage_bytes(
        &self,
        store: &Store,
    ) -> AppResult<std::collections::HashMap<u64, u64>> {
        self.base.message_storage_bytes(store)
    }
    fn draft_storage_bytes(
        &self,
        store: &Store,
    ) -> AppResult<std::collections::HashMap<u32, crate::domain::storage::DraftStorageBytes>> {
        self.base.draft_storage_bytes(store)
    }
}
fn scoped(context: &Arc<ServiceContext>, profile: &Profile, name: &str) -> Arc<ServiceContext> {
    Arc::new(ServiceContext { compute: context.compute.clone(),
        events: Arc::new(crate::application::ports::NullSink),
        repository: Arc::new(ScopedRepository {
            base: context.repository.clone(),
            profile: profile.clone(),
            name: Some(name.into()),
        }),
        mail: Arc::new(super::grants::GuardedMail {
            inner: context.mail.clone(),
            repository: context.repository.clone(),
            name: name.into(),
            granted: profile.clone(),
        }),
        secrets: context.secrets.clone(),
        clock: context.clock.clone(),
        attachments: context.attachments.clone(),
    })
}

pub fn catalog() -> Vec<Value> {
    let mut tools = super::tools::catalog();
    tools.extend(super::calendar::catalog());
    tools.extend(super::outbox::catalog());
    tools.sort_by(|a, b| a["name"].as_str().cmp(&b["name"].as_str()));
    for tool in &mut tools {
        if tool.get("outputSchema").is_none() {
            tool["outputSchema"] = json!({"type":"object"});
        }
        let name = tool["name"].as_str().unwrap_or("");
        let access = required_access(name);
        let readonly = access == Access::ReadOnly;
        if !tool["annotations"].is_object() {
            tool["annotations"] = json!({});
        }
        let annotations = tool["annotations"].as_object_mut().unwrap();
        annotations.entry("readOnlyHint").or_insert(json!(readonly));
        annotations
            .entry("destructiveHint")
            .or_insert(json!(!readonly));
        annotations
            .entry("idempotentHint")
            .or_insert(json!(readonly));
        annotations.entry("openWorldHint").or_insert(json!(true));
    }
    tools
}
fn required_access(name: &str) -> Access {
    if super::calendar::handles(name) {
        super::calendar::required_access(name)
    } else if super::outbox::handles(name) {
        super::outbox::required_access(name)
    } else {
        super::tools::required_access(name)
    }
}

fn validate(value: &Value, schema: &Value, path: &str) -> AppResult<()> {
    if value.is_null() && schema["nullable"] == true {
        return Ok(());
    }
    let accepts = |kind: &str| match kind {
        "object" => value.is_object(),
        "array" => value.is_array(),
        "string" => value.is_string(),
        "integer" => value.is_i64() || value.is_u64(),
        "number" => value.is_number(),
        "boolean" => value.is_boolean(),
        "null" => value.is_null(),
        _ => true,
    };
    if let Some(kind) = schema["type"].as_str() {
        if !accepts(kind) {
            return Err(AppError::validation(format!("{path}: expected {kind}")));
        }
    }
    if let Some(kinds) = schema["type"].as_array() {
        if !kinds.iter().filter_map(Value::as_str).any(accepts) {
            return Err(AppError::validation(format!("{path}: invalid type")));
        }
    }
    if let Some(variants) = schema["anyOf"].as_array() {
        if !variants.iter().any(|s| validate(value, s, path).is_ok()) {
            return Err(AppError::validation(format!("{path}: invalid type")));
        }
    }
    if let Some(choices) = schema["enum"].as_array() {
        if !choices.contains(value) {
            return Err(AppError::validation(format!(
                "{path}: value is not in enum"
            )));
        }
    }
    if let Some(object) = value.as_object() {
        if let Some(required) = schema["required"].as_array() {
            for key in required.iter().filter_map(Value::as_str) {
                if !object.contains_key(key) {
                    return Err(AppError::validation(format!("{path}.{key} is required")));
                }
            }
        }
        for (key, item) in object {
            if let Some(spec) = schema["properties"].get(key) {
                validate(item, spec, &format!("{path}.{key}"))?;
            } else if schema["additionalProperties"] == false {
                return Err(AppError::validation(format!(
                    "{path}.{key}: unknown argument"
                )));
            }
        }
    }
    if let Some(items) = value.as_array() {
        if items.len() > schema["maxItems"].as_u64().unwrap_or(10000) as usize {
            return Err(AppError::validation(format!("{path}: too many items")));
        }
        if items.len() < schema["minItems"].as_u64().unwrap_or(0) as usize {
            return Err(AppError::validation(format!("{path}: too few items")));
        }
        if let Some(item_schema) = schema.get("items") {
            for item in items {
                validate(item, item_schema, path)?;
            }
        }
    }
    if let Some(number) = value.as_f64() {
        if schema["minimum"].as_f64().is_some_and(|min| number < min)
            || schema["maximum"].as_f64().is_some_and(|max| number > max)
        {
            return Err(AppError::validation(format!("{path}: number out of range")));
        }
    }
    if let Some(s) = value.as_str() {
        if s.len() > schema["maxLength"].as_u64().unwrap_or(MAX_INPUT as u64) as usize
            || s.chars().count() < schema["minLength"].as_u64().unwrap_or(0) as usize
        {
            return Err(AppError::validation(format!(
                "{path}: invalid string length"
            )));
        }
    }
    Ok(())
}

#[derive(Clone)]
pub struct Server {
    context: Arc<ServiceContext>,
    profile: String,
    legacy: Option<String>,
    initialized: bool,
    scoped_context: Arc<std::sync::Mutex<Option<(String, Arc<ServiceContext>)>>>,
}
impl Server {
    pub fn new(context: Arc<ServiceContext>, profile: String) -> Self {
        Self {
            context,
            profile,
            legacy: None,
            initialized: false,
            scoped_context: Arc::new(std::sync::Mutex::new(None)),
        }
    }
    pub fn profile_name(&self) -> &str {
        &self.profile
    }
    pub fn grant_fingerprint(&self) -> AppResult<String> {
        Ok(serde_json::to_string(&mcp_config::profile(
            &self.profile,
            self.context.read()?.settings.mcp_access,
        )?)?)
    }
    pub fn visible_account_ids(&self) -> AppResult<Vec<u32>> {
        let profile = mcp_config::profile(&self.profile, self.context.read()?.settings.mcp_access)?;
        Ok(scoped(&self.context, &profile, &self.profile)
            .read()?
            .accounts
            .iter()
            .map(|a| a.id)
            .collect())
    }
    pub fn call_tool(&self, name: &str, args: &Value) -> AppResult<Value> {
        let result = self.call_tool_inner(name, args);
        self.audit(name, result.is_ok());
        result
    }
    fn call_tool_inner(&self, name: &str, args: &Value) -> AppResult<Value> {
        let tool = catalog()
            .into_iter()
            .find(|tool| tool["name"] == name)
            .ok_or_else(|| AppError::new("unknown_tool", "Unknown MCP tool"))?;
        validate(args, &tool["inputSchema"], "arguments")?;
        let maximum = self.context.read()?.settings.mcp_access;
        let profile = mcp_config::profile(&self.profile, maximum)?;
        let needed = if matches!(
            name,
            "create_event" | "update_event" | "delete_event" | "import_events"
        ) {
            Access::Triage
        } else {
            required_access(name)
        };
        if mcp_config::rank(needed) > mcp_config::rank(profile.access) {
            return Err(AppError::new(
                "permission_denied",
                "Enable the required assistant access in Qamille Settings",
            ));
        }
        if matches!(
            name,
            "classify_email" | "generate_reply" | "transcribe_meeting" | "summarize_meeting"
        ) && !profile.ai_execute
        {
            return Err(AppError::new(
                "permission_denied",
                "Enable AI processing for this MCP profile in Settings",
            ));
        }
        if name == "delete_draft" && !profile.permanent_delete {
            return Err(AppError::new(
                "permission_denied",
                "This profile does not allow permanent draft deletion",
            ));
        }
        if name == "get_operation" && args["id"].as_str().is_some_and(|id| id.starts_with("job:")) {
            return super::jobs::get(
                args["id"].as_str().unwrap(),
                &self.profile,
                &self.grant_fingerprint()?,
                &self.visible_account_ids()?,
            );
        }
        let fingerprint = serde_json::to_string(&profile)?;
        let file_lease = (args.get("handle").is_some() || args.get("attachments").is_some())
            .then(super::files::use_lease).transpose()?;
        if let Some(handle) = args["handle"].as_str() {
            super::files::check_profile(handle, &self.profile, &fingerprint)?;
        }
        let context = {
            let mut cache = self
                .scoped_context
                .lock()
                .map_err(|_| AppError::storage("MCP context lock failed"))?;
            if cache.as_ref().is_none_or(|(key, _)| key != &fingerprint) {
                *cache = Some((fingerprint.clone(), scoped(&self.context, &profile, &self.profile)));
            }
            cache.as_ref().unwrap().1.clone()
        };
        let mut trusted_args = args.clone();
        if name == "send_email" {
            let replay = context
                .read()?
                .outbox
                .iter()
                .any(|o| Some(o.key.as_str()) == args["idempotency_key"].as_str());
            if let Some(handles) = args["attachments"].as_array().filter(|_| !replay) {
                let allowed = self.visible_account_ids()?;
                let paths = handles
                    .iter()
                    .map(|handle| {
                        let handle = handle.as_str().ok_or_else(|| {
                            AppError::validation("Attachments must be file handles")
                        })?;
                        super::files::check_profile(handle, &self.profile, &fingerprint)?;
                        super::files::resolve_scoped(
                            handle,
                            Some(&allowed),
                        )
                        .map(|p| p.to_string_lossy().into_owned())
                    })
                    .collect::<AppResult<Vec<_>>>()?;
                trusted_args["_attachment_paths"] = json!(paths);
            }
        }
        if super::outbox::handles(name)
            || matches!(name, "import_meeting" | "transcribe_meeting" | "summarize_meeting")
        {
            trusted_args["_source_profile"] = json!(self.profile);
        }
        let mut data = if super::calendar::handles(name) {
            super::calendar::call_scoped(context, name, args, profile.calendar_ids.as_deref())?
        } else if super::outbox::handles(name) {
            super::outbox::call(context, name, &trusted_args)?
        } else {
            super::tools::call_with_file_lease(context, name, &trusted_args, file_lease)?
        };
        if !data.is_object() {
            data = json!({"data":data});
        }
        if self.grant_fingerprint()? != serde_json::to_string(&profile)? {
            return Err(AppError::new(
                "permission_denied",
                "Permissions changed before the operation result could be returned",
            ));
        }
        bind_files(&data, &self.profile, &serde_json::to_string(&profile)?)?;
        if serde_json::to_vec(&data)?.len() > MAX_OUTPUT / 2 {
            return Err(AppError::new(
                "response_too_large",
                "Request fewer results or use the paginated content/file tools",
            ));
        }
        Ok(data)
    }
    pub(super) fn audit(&self, name: &str, ok: bool) {
        // Metadata only. Never write arguments, bodies, addresses, credentials or error text.
        let record = json!({"at":chrono::Utc::now().to_rfc3339(),"profile":self.profile,"tool":name,"success":ok});
        if let Ok(mut log) = OpenOptions::new()
            .append(true)
            .create(true)
            .open(Store::data_dir().join("mcp-activity.jsonl"))
        {
            let _ = log.lock();
            let _ = writeln!(log, "{record}");
        }
    }
    pub fn handle(&mut self, request: Value) -> Option<Value> {
        let id = request.get("id").cloned();
        let method = request["method"].as_str().unwrap_or("");
        if request["jsonrpc"] != "2.0"
            || method.is_empty()
            || id
                .as_ref()
                .is_some_and(|id| !id.is_string() && !id.is_i64() && !id.is_u64())
        {
            return Some(error(
                id.unwrap_or(Value::Null),
                -32600,
                "Invalid Request",
                None,
            ));
        }
        if method.starts_with("notifications/") {
            if method == "notifications/initialized" && self.legacy.is_some() {
                self.initialized = true;
            }
            return None;
        }
        let id = id?;
        let params = request.get("params").cloned().unwrap_or_else(|| json!({}));
        if !params.is_object() {
            return Some(error(id, -32602, "params must be an object", None));
        }
        let modern = params["_meta"]["io.modelcontextprotocol/protocolVersion"].as_str();
        if let Some(version) = modern {
            if version != "2026-07-28" {
                return Some(error(
                    id,
                    -32022,
                    "Unsupported protocol version",
                    Some(json!({"supported":VERSIONS,"requested":version})),
                ));
            }
            if params["_meta"]
                .get("io.modelcontextprotocol/clientInfo")
                .is_some_and(|v| !v.is_object())
                || !params["_meta"]["io.modelcontextprotocol/clientCapabilities"].is_object()
            {
                return Some(error(
                    id,
                    -32602,
                    "Modern requests require clientCapabilities; clientInfo must be an object when supplied",
                    None,
                ));
            }
        } else if method != "initialize"
            && method != "ping"
            && (!self.initialized || self.legacy.is_none())
        {
            return Some(error(
                id,
                -32000,
                "Initialize the legacy connection or provide modern request metadata",
                None,
            ));
        }
        let result: Result<Value, Value> = match method {
            "initialize" => {
                let version = params["protocolVersion"].as_str().unwrap_or("");
                let selected = if VERSIONS[1..].contains(&version) {
                    version
                } else {
                    "2025-11-25"
                };
                self.legacy = Some(selected.into());
                self.initialized = false;
                Ok(
                    json!({"protocolVersion":selected,"capabilities":{"tools":{"listChanged":false},"resources":{}},"serverInfo":{"name":"qamille","version":env!("CARGO_PKG_VERSION")},"instructions":"Use account-scoped tools. Drafts never send implicitly. Sending requires Send access, a revision and an idempotency key. Read operation state to distinguish queued, sent and unknown."}),
                )
            }
            "server/discover" => Ok(
                json!({"supportedVersions":VERSIONS,"capabilities":{"tools":{},"resources":{}},"_meta":{"io.modelcontextprotocol/serverInfo":{"name":"qamille","version":env!("CARGO_PKG_VERSION")}},"instructions":"Qamille mail, drafts, outbox, calendars and meetings. Permissions are configured in the desktop app.","ttlMs":0,"cacheScope":"private"}),
            ),
            "ping" => Ok(json!({})),
            "tools/list" => {
                let tools = catalog();
                let offset = params["cursor"]
                    .as_str()
                    .map(|s| {
                        s.strip_prefix("tools:")
                            .and_then(|n| n.parse::<usize>().ok())
                    })
                    .unwrap_or(Some(0));
                match offset {
                    Some(offset) if offset <= tools.len() => {
                        let end = (offset + 40).min(tools.len());
                        let mut result = json!({"tools":&tools[offset..end]});
                        if end < tools.len() {
                            result["nextCursor"] = json!(format!("tools:{end}"));
                        }
                        Ok(result)
                    }
                    _ => Err(error(id.clone(), -32602, "Invalid tools cursor", None)),
                }
            }
            "tools/call" => match params["name"].as_str() {
                Some(name) => {
                    let args = params
                        .get("arguments")
                        .cloned()
                        .unwrap_or_else(|| json!({}));
                    let Some(definition) = catalog().into_iter().find(|tool| tool["name"] == name)
                    else {
                        return Some(error(id, -32602, "Unknown tool", None));
                    };
                    if let Err(validation) =
                        validate(&args, &definition["inputSchema"], "arguments")
                    {
                        return Some(error(id, -32602, &validation.message, None));
                    }
                    match super::jobs::run(self.clone(), name.into(), args) {
                        Ok(data) => Ok(
                            json!({"structuredContent":data,"content":[{"type":"text","text":serde_json::to_string(&data).unwrap_or_default()}],"isError":false}),
                        ),
                        Err(e) => {
                            let data = json!({"data":null,"meta":{},"error":{"code":e.code,"message":e.message,"retryable":matches!(e.code,"rate_limited"|"busy")}});
                            Ok(
                                json!({"structuredContent":data,"content":[{"type":"text","text":serde_json::to_string(&data).unwrap_or_default()}],"isError":true}),
                            )
                        }
                    }
                }
                None => Err(error(id.clone(), -32602, "Tool name is required", None)),
            },
            "resources/list" => Ok(json!({"resources":[]})),
            "resources/templates/list" => Ok(json!({"resourceTemplates":[]})),
            "resources/read" => {
                let uri = params["uri"].as_str().unwrap_or("");
                match uri.strip_prefix("qamille://files/") {
                    Some(handle) => match self
                        .call_tool("read_file", &json!({"handle":handle,"bytes":48*1024}))
                    {
                        Ok(data) => Ok(
                            json!({"contents":[{"uri":uri,"mimeType":"application/json","text":data.to_string()}]}),
                        ),
                        Err(e) => Err(error(id.clone(), -32602, &e.message, None)),
                    },
                    None => Err(error(id.clone(), -32602, "Unknown resource URI", None)),
                }
            }
            _ => Err(error(id.clone(), -32601, "Method not found", None)),
        };
        Some(match result {
            Ok(mut result) => {
                if modern.is_some() {
                    result["resultType"] = json!("complete");
                }
                json!({"jsonrpc":"2.0","id":id,"result":result})
            }
            Err(error) => error,
        })
    }
}
fn bind_files(value: &Value, profile: &str, grants: &str) -> AppResult<()> {
    match value {
        Value::Object(object) => {
            if let Some(handle) = object.get("handle").and_then(Value::as_str) {
                super::files::bind_profile(handle, profile, grants)?;
            }
            for value in object.values() {
                bind_files(value, profile, grants)?;
            }
        }
        Value::Array(values) => {
            for value in values {
                bind_files(value, profile, grants)?;
            }
        }
        _ => {}
    }
    Ok(())
}
fn error(id: Value, code: i64, message: &str, data: Option<Value>) -> Value {
    let mut error = json!({"code":code,"message":message});
    if let Some(data) = data {
        error["data"] = data;
    }
    json!({"jsonrpc":"2.0","id":id,"error":error})
}

pub fn serve_io(
    input: impl BufRead,
    mut output: impl Write,
    mut server: Server,
) -> std::io::Result<()> {
    let mut input = input;
    loop {
        let mut line = Vec::new();
        let mut oversized = false;
        loop {
            let buffer = input.fill_buf()?;
            if buffer.is_empty() {
                break;
            }
            let end = buffer
                .iter()
                .position(|b| *b == b'\n')
                .map(|p| p + 1)
                .unwrap_or(buffer.len());
            if line.len() + end <= MAX_INPUT {
                line.extend_from_slice(&buffer[..end]);
            } else {
                oversized = true;
            }
            let done = buffer[end - 1] == b'\n';
            input.consume(end);
            if done {
                break;
            }
        }
        if line.is_empty() && !oversized {
            break;
        }
        let response = if oversized {
            Some(error(Value::Null, -32600, "Request exceeds 1 MiB", None))
        } else if line.iter().all(u8::is_ascii_whitespace) {
            continue;
        } else {
            match serde_json::from_slice(&line) {
                Ok(request) => server.handle(request),
                Err(_) => Some(error(Value::Null, -32700, "Parse error", None)),
            }
        };
        if let Some(response) = response {
            serde_json::to_writer(&mut output, &response)?;
            output.write_all(b"\n")?;
            output.flush()?;
        }
    }
    Ok(())
}
pub fn serve() {
    let args: Vec<_> = std::env::args().collect();
    let profile = args
        .iter()
        .position(|a| a == "--mcp-profile")
        .and_then(|i| args.get(i + 1))
        .cloned()
        .unwrap_or_else(|| "default".into());
    match context() {
        Ok(context) => {
            let stop = Arc::new(AtomicBool::new(false));
            let worker_stop = stop.clone();
            let worker_context = context.clone();
            let worker = std::thread::spawn(move || worker_loop(worker_context, worker_stop));
            let result = serve_io(
                std::io::stdin().lock(),
                std::io::stdout().lock(),
                Server::new(context, profile),
            );
            stop.store(true, Ordering::Release);
            let _ = worker.join();
            if let Err(e) = result {
                eprintln!("MCP transport: {e}");
            }
        }
        Err(e) => eprintln!("MCP startup: {e}"),
    }
}
/// How long an assistant's process keeps the mailbox in memory after its last use. It stays open
/// for as long as the assistant does, mostly with nothing to do.
const IDLE_MEMORY: std::time::Duration = std::time::Duration::from_secs(60);
/// How often the files the assistants no longer use are looked for: it reads the whole mailbox.
const FILE_CLEANUP: std::time::Duration = std::time::Duration::from_secs(15 * 60);
/// The longest a commit of another process waits for the scheduler.
const MAX_REST: std::time::Duration = std::time::Duration::from_secs(30);

/// When the scheduler has something to do: something was committed since its last pass, by any
/// process, or a deadline it knows has come. A pass reads the whole mailbox: while commits follow
/// one another (the first index of a mailbox) it rests much longer than it works. Without a store
/// version every pass runs.
#[derive(Default)]
struct Watch {
    seen: Option<i64>,
    deadline: Option<i64>,
    rest: Option<std::time::Instant>,
}
impl Watch {
    fn due(&self, version: Option<i64>, now_ms: i64, now: std::time::Instant) -> bool {
        version.is_none()
            || self.deadline.is_some_and(|at| at <= now_ms)
            || (version != self.seen && self.rest.is_none_or(|until| until <= now))
    }
    /// `version` is the one read before the pass, so that a commit made meanwhile gets another one.
    fn done(&mut self, version: Option<i64>, deadline: Option<i64>, started: std::time::Instant, ended: std::time::Instant) {
        (self.seen, self.deadline) = (version, deadline);
        self.rest = Some(ended + ((ended - started) * 20).min(MAX_REST));
    }
    /// The next pass runs at once: the last one failed, or this process itself queued something
    /// (a message the assistant sends leaves now, and the assistant may close soon).
    fn again(&mut self) {
        (self.seen, self.rest) = (None, None);
    }
}

fn worker_loop(context: Arc<ServiceContext>, stop: Arc<AtomicBool>) {
    let root = Store::data_dir();
    let _ = std::fs::create_dir_all(&root);
    let Ok(lock) = OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .open(root.join("mcp-worker.lock"))
    else {
        return;
    };
    loop {
        if stop.load(Ordering::Acquire) {
            return;
        }
        if lock.try_lock().is_ok() {
            break;
        }
        context.repository.release_memory(IDLE_MEMORY);
        std::thread::sleep(std::time::Duration::from_millis(250));
    }
    let _ = std::fs::write(
        root.join("mcp-worker.json"),
        json!({"pid":std::process::id(),"started":chrono::Utc::now().to_rfc3339()}).to_string(),
    );
    let drafts = crate::application::drafts::DraftService::new(context.clone());
    let scheduler = crate::application::scheduler::SchedulerService::new(context.clone(), drafts);
    let mut next_file_cleanup = std::time::Instant::now();
    let mut watch = Watch::default();
    while !stop.load(Ordering::Acquire) {
        let _ = super::jobs::cleanup();
        if std::time::Instant::now() >= next_file_cleanup {
            if let Err(error) = prune_managed_files(context.repository.as_ref()) {
                eprintln!("MCP file cleanup: {}", error.code);
            }
            next_file_cleanup = std::time::Instant::now() + FILE_CLEANUP;
        }
        if crate::application::scheduler::take_schedule_change() {
            watch.again();
        }
        let version = context.repository.version().unwrap_or(None);
        let started = std::time::Instant::now();
        if watch.due(version, scheduler.now_ms(), started) {
            match scheduler.tick().and_then(|_| scheduler.next_deadline()) {
                Ok(deadline) => watch.done(version, deadline, started, std::time::Instant::now()),
                Err(e) => {
                    eprintln!("Scheduler: {}", e.code);
                    watch.again();
                }
            }
        }
        context.repository.release_memory(IDLE_MEMORY);
        for _ in 0..4 {
            if stop.load(Ordering::Acquire) {
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(250));
        }
    }
    let _ = std::fs::remove_file(root.join("mcp-worker.json"));
}
pub fn prune_managed_files(repository: &dyn StoreRepository) -> AppResult<()> {
    super::files::cleanup(repository)
}

pub fn worker() {
    match context() {
        Ok(context) => worker_loop(context, Arc::new(AtomicBool::new(false))),
        Err(e) => eprintln!("Worker startup: {e}"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_worker_looks_at_the_mailbox_only_when_something_changed_or_is_due() {
        let mut watch = Watch::default();
        let now = std::time::Instant::now();
        assert!(watch.due(Some(7), 1_000, now), "the first pass always runs");
        watch.done(Some(7), Some(5_000), now, now);
        assert!(!watch.due(Some(7), 4_999, now));
        assert!(watch.due(Some(7), 5_000, now), "a deadline came");
        assert!(watch.due(Some(8), 1_000, now), "someone committed");
        watch.done(Some(8), None, now, now);
        assert!(!watch.due(Some(8), i64::MAX, now));
        watch.again();
        assert!(watch.due(Some(8), 1_000, now), "a failed pass is tried again");
        watch.done(None, None, now, now);
        assert!(watch.due(None, 1_000, now), "a store without a version is always read");
    }

    #[test]
    fn a_long_pass_is_followed_by_a_longer_rest_unless_something_is_due() {
        let second = std::time::Duration::from_secs(1);
        let (mut watch, started) = (Watch::default(), std::time::Instant::now());
        let ended = started + second;
        watch.done(Some(7), Some(5_000), started, ended);
        assert!(!watch.due(Some(8), 1_000, ended + second * 19), "commits follow one another");
        assert!(watch.due(Some(8), 1_000, ended + second * 20));
        assert!(watch.due(Some(8), 5_000, ended), "a deadline never waits");
        watch.again();
        assert!(watch.due(Some(8), 1_000, ended), "what this process queued never waits");
        watch.done(Some(8), None, started, started + second * 10);
        assert!(watch.due(Some(9), 1_000, started + second * 10 + MAX_REST), "the rest has an end");
    }

    use crate::{
        domain::undo::UndoStatus,
        infrastructure::repository::MemoryRepository,
        model::Email,
    };
    fn fixture() -> Store {
        let mut store = Store::default();
        store.accounts = vec![
            Account {
                id: 1,
                email: "one@example.test".into(),
                ..Default::default()
            },
            Account {
                id: 2,
                email: "two@example.test".into(),
                ..Default::default()
            },
        ];
        store.emails = vec![
            Email {
                id: 10,
                account_id: 1,
                ..Default::default()
            },
            Email {
                id: 20,
                account_id: 2,
                ..Default::default()
            },
        ].into();
        store.drafts = vec![
            Draft {
                id: 11,
                account_id: 1,
                ..Default::default()
            },
            Draft {
                id: 21,
                account_id: 2,
                ..Default::default()
            },
        ];
        for (id, email_id) in [(30, 10), (40, 20)] {
            store.undo_actions.push(UndoAction {
                id,
                operation: UndoOperation::Mail {
                    email_id,
                    action: "archive".into(),
                    value: None,
                },
                subject: "synthetic".into(),
                created_at_ms: 0,
                expires_at_ms: i64::MAX,
                status: UndoStatus::Pending,
                error: None,
                retry_at_ms: None,
                attempts: 0,
            });
        }
        store
    }
    #[test]
    fn assistant_actions_reach_the_workspace_activity_log_through_both_wrappers() {
        use crate::domain::activity::{ActivityFilter, ActivitySource, NewActivity};
        let root = std::env::temp_dir().join(format!("qamille-mcp-audit-{}-{}",
            std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        let base = Arc::new(MemoryRepository::new(fixture()));
        let scope = ScopedRepository {
            base: crate::infrastructure::workspace_guard::hold_reader(
                base.clone(), crate::infrastructure::workspace_guard::reader_lock(&root).unwrap(),
            ),
            name: None,
            profile: Profile { account_ids: Some(vec![1]), ..Default::default() },
        };
        let entry = NewActivity { source: ActivitySource::Assistant, account_id: Some(1), code: "test".into(), ..Default::default() };
        assert!(scope.append_activity(&entry, 50).unwrap().is_some());
        let history = base.activity_page(None, 5, ActivityFilter::All).unwrap();
        assert_eq!(history.len(), 1);
        assert_eq!(history[0].source, ActivitySource::Assistant);
        assert!(scope.activity_page(None, 5, ActivityFilter::All).unwrap().is_empty());
        drop(scope);
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn scoped_commits_preserve_hidden_accounts_and_undo_actions() {
        let base = Arc::new(MemoryRepository::new(fixture()));
        let scope = ScopedRepository {
            base: base.clone(),
            name: None,
            profile: Profile {
                account_ids: Some(vec![1]),
                ..Default::default()
            },
        };
        assert!(!scope.includes_local_contacts());
        let visible = scope.read().unwrap();
        assert_eq!(visible.accounts.len(), 1);
        assert_eq!(visible.undo_actions.len(), 1);
        scope
            .transaction(&mut |store| {
                store.emails[0].subject = "updated".into();
                store.undo_actions.clear();
                Ok(())
            })
            .unwrap();
        let stored = base.read().unwrap();
        assert_eq!(stored.accounts.len(), 2);
        assert_eq!(stored.email(20).unwrap().subject, "");
        assert_eq!(stored.undo_actions.len(), 1);
        assert_eq!(stored.undo_actions[0].id, 40);
    }
    /// The store keeps its order, so a database rewrites only what the operation changed.
    #[test]
    fn scoped_commits_keep_every_record_in_its_place() {
        let mut store = fixture();
        store.emails = [(1, 1), (2, 2), (3, 1), (4, 2), (5, 1)]
            .map(|(id, account_id)| Email { id, account_id, ..Default::default() })
            .into_iter()
            .collect();
        store.undo_actions.clear();
        let base = Arc::new(MemoryRepository::new(store));
        let profile = Profile { account_ids: Some(vec![1]), access: Access::ReadOnly, ..Default::default() };
        let scope = ScopedRepository { base: base.clone(), name: None, profile };
        let access = base.read().unwrap().settings.mcp_access;
        let ids = |store: &Store| store.emails.iter().map(|email| email.id).collect::<Vec<_>>();
        scope
            .transaction(&mut |store| {
                assert_eq!(ids(store), [1, 3, 5]);
                assert!(store.settings.mcp_access == Access::ReadOnly);
                store.emails.retain(|email| email.id != 3);
                store.emails.push(Email { id: 6, account_id: 1, ..Default::default() });
                Ok(())
            })
            .unwrap();
        let stored = base.read().unwrap();
        assert_eq!(ids(&stored), [1, 2, 4, 5, 6]);
        assert!(stored.settings.mcp_access == access, "the profile's access never replaces the user's");
    }
    #[test]
    fn an_operation_cannot_raise_the_access_of_the_assistant() {
        let base = Arc::new(MemoryRepository::new(fixture()));
        let profile = Profile { access: Access::ReadOnly, ..Default::default() };
        let scope = ScopedRepository { base: base.clone(), name: None, profile };
        let raised = scope.transaction(&mut |store| {
            store.settings.mcp_access = Access::Send;
            Ok(())
        });
        assert_eq!(raised.unwrap_err().code, "permission_denied");
    }
    #[test]
    fn scoped_repository_rolls_back_cross_account_writes() {
        let base = Arc::new(MemoryRepository::new(fixture()));
        let scope = ScopedRepository {
            base: base.clone(),
            name: None,
            profile: Profile {
                account_ids: Some(vec![1]),
                ..Default::default()
            },
        };
        let error = scope
            .transaction(&mut |store| {
                store.drafts.push(Draft {
                    id: 99,
                    account_id: 2,
                    ..Default::default()
                });
                Ok(())
            })
            .unwrap_err();
        assert_eq!(error.code, "permission_denied");
        assert_eq!(base.read().unwrap().drafts.len(), 2);
    }
    #[test]
    fn schema_validation_rejects_unknown_and_bad_batch_arguments() {
        let schema = json!({"type":"object","properties":{"ids":{"type":"array","items":{"type":"integer"},"minItems":1,"maxItems":2}},"required":["ids"],"additionalProperties":false});
        assert!(validate(&json!({"ids":[1,2]}), &schema, "args").is_ok());
        for value in [
            json!({"ids":[]}),
            json!({"ids":[1,2,3]}),
            json!({"ids":["1"]}),
            json!({"ids":[1],"secret":"x"}),
        ] {
            assert!(validate(&value, &schema, "args").is_err());
        }
    }
}
