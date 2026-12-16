//! One bounded batch for all usage sinks. The writer serializes the transfer from
//! memory to SQLite with quota reads, so a charge is visible exactly once.
use super::{Connection, Db, ServerError};
use crate::compute::Usage;
use chrono::{DateTime, NaiveDate, Utc};
use std::collections::BTreeMap;
use std::sync::{Mutex, MutexGuard};
use std::time::Duration;
use tokio::runtime::Handle;

const CAPACITY: usize = 4096;
const INTERVAL: Duration = Duration::from_millis(100);
type Write = fn(&Connection, &str, Usage, DateTime<Utc>) -> Result<(), ServerError>;
type Key = (&'static str, String, NaiveDate);

struct Charge {
    at: DateTime<Utc>,
    totals: Usage,
    records: u64,
    write: Write,
}

fn add(total: &mut Usage, delta: Usage) {
    total.requests = total.requests.saturating_add(delta.requests);
    total.audio_seconds += delta.audio_seconds;
    total.embedded_tokens = total.embedded_tokens.saturating_add(delta.embedded_tokens);
    total.llm_prompt_tokens = total
        .llm_prompt_tokens
        .saturating_add(delta.llm_prompt_tokens);
    total.llm_completion_tokens = total
        .llm_completion_tokens
        .saturating_add(delta.llm_completion_tokens);
}

#[derive(Default)]
struct Pending {
    rows: BTreeMap<Key, Charge>,
    scheduled: bool,
    lost: u64,
}

impl Pending {
    fn push(&mut self, key: Key, charge: Charge) {
        if let Some(row) = self.rows.get_mut(&key) {
            add(&mut row.totals, charge.totals);
            row.records = row.records.saturating_add(charge.records);
            row.at = row.at.max(charge.at);
        } else if self.rows.len() < CAPACITY {
            self.rows.insert(key, charge);
        } else {
            self.lost = self.lost.saturating_add(charge.records);
            tracing::error!(
                lost = self.lost,
                "coda dei consumi piena, registrazioni perse"
            );
        }
    }
}

pub(super) struct Buffer {
    runtime: Option<Handle>,
    pending: Mutex<Pending>,
}

impl Default for Buffer {
    fn default() -> Self {
        Self {
            runtime: Handle::try_current().ok(),
            pending: Mutex::default(),
        }
    }
}

impl Buffer {
    fn lock(&self) -> MutexGuard<'_, Pending> {
        self.pending.lock().unwrap_or_else(|e| e.into_inner())
    }
}

impl Db {
    /// Accoda contatori per registro, utente e giorno UTC di consumo.
    pub fn buffer_usage(
        &self,
        ledger: &'static str,
        user: &str,
        totals: Usage,
        at: DateTime<Utc>,
        write: Write,
    ) {
        let mut pending = self.usage.lock();
        pending.push(
            (ledger, user.to_owned(), at.date_naive()),
            Charge {
                at,
                totals,
                records: 1,
                write,
            },
        );
        if pending.scheduled {
            return;
        }
        let Some(runtime) = self
            .usage
            .runtime
            .clone()
            .or_else(|| Handle::try_current().ok())
        else {
            tracing::error!("runtime assente, consumi in attesa del prossimo salvataggio");
            return;
        };
        pending.scheduled = true;
        let db = self.clone();
        runtime.spawn(async move {
            let mut delay = INTERVAL;
            loop {
                tokio::time::sleep(delay).await;
                delay = match db.flush_usage().await {
                    Ok(()) => INTERVAL,
                    Err(error) => {
                        tracing::error!(
                            code = error.code(),
                            "salvataggio dei consumi non riuscito, riprovo"
                        );
                        Duration::from_secs(1)
                    }
                };
                let mut pending = db.usage.lock();
                if pending.rows.is_empty() {
                    pending.scheduled = false;
                    break;
                }
            }
        });
    }

    /// Da chiamare nella stessa Db::blocking che legge la quota persistita.
    pub fn pending_usage(
        &self,
        ledger: &'static str,
        user: &str,
        start: NaiveDate,
        end: NaiveDate,
    ) -> Usage {
        let key = |date| (ledger, user.to_owned(), date);
        let mut total = Usage::default();
        for (_, row) in self.usage.lock().rows.range(key(start)..key(end)) {
            add(&mut total, row.totals);
        }
        total
    }

    /// Numero di registrazioni scartate dal processo.
    pub fn lost_usage(&self) -> u64 {
        self.usage.lock().lost
    }

    /// Un solo commit per tutti i contatori. Su errore le somme tornano in coda.
    pub async fn flush_usage(&self) -> Result<(), ServerError> {
        let buffer = self.usage.clone();
        self.blocking(move |conn| {
            if buffer.lock().rows.is_empty() {
                return Ok(());
            }
            conn.pragma_update(None, "synchronous", "NORMAL")?;
            let batch = std::mem::take(&mut buffer.lock().rows);
            let result = (|| -> Result<(), ServerError> {
                let tx = conn.transaction()?;
                for ((_, user, _), charge) in &batch {
                    (charge.write)(&tx, user, charge.totals, charge.at)?;
                }
                tx.commit()?;
                Ok(())
            })();
            if result.is_err() {
                let mut pending = buffer.lock();
                for (key, charge) in batch {
                    pending.push(key, charge);
                }
            }
            conn.pragma_update(None, "synchronous", "FULL")?;
            result
        })
        .await
    }
}
