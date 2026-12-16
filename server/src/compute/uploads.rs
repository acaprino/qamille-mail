use super::{Caller, ComputeError, DEVICE_RETRY_S, Gate, UPLOADS};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::time::Instant;

const WINDOW: Duration = Duration::from_secs(300);
const MAX_FAILURES: u8 = 3;

#[derive(Default)]
struct Account {
    reading: bool,
    held: usize,
    failures: u8,
    first: Option<Instant>,
}

pub(super) struct Budget {
    resident: Arc<tokio::sync::Semaphore>,
    accounts: Mutex<HashMap<String, Account>>,
}

pub(super) struct Upload {
    budget: Arc<Budget>,
    user: Option<String>,
    reading: Option<super::gate::Permit>,
    held: Option<tokio::sync::OwnedSemaphorePermit>,
    finished: bool,
}

impl Default for Budget {
    fn default() -> Self {
        Self {
            resident: Arc::new(tokio::sync::Semaphore::new(UPLOADS * 2)),
            accounts: Mutex::default(),
        }
    }
}

impl Budget {
    pub(super) async fn begin(
        self: &Arc<Self>,
        gate: &Gate,
        caller: Option<&Caller>,
    ) -> Result<Upload, ComputeError> {
        let user = match caller {
            Some(Caller::Device { user_id, .. }) => Some(user_id.clone()),
            _ => None,
        };
        let mut upload = Upload {
            budget: self.clone(),
            user: None,
            reading: None,
            held: None,
            finished: false,
        };
        if let Some(id) = &user {
            let mut accounts = self.accounts.lock().unwrap_or_else(|e| e.into_inner());
            if accounts.len() >= 4096 {
                accounts
                    .retain(|_, a| a.held != 0 || a.first.is_some_and(|t| t.elapsed() < WINDOW));
                if accounts.len() >= 4096 && !accounts.contains_key(id) {
                    return Err(ComputeError::RateLimited {
                        retry_after_s: DEVICE_RETRY_S,
                    });
                }
            }
            let a = accounts.entry(id.clone()).or_default();
            if a.first.is_some_and(|t| t.elapsed() >= WINDOW) {
                a.failures = 0;
                a.first = None;
            }
            if a.failures >= MAX_FAILURES {
                let elapsed = a.first.map_or(Duration::ZERO, |t| t.elapsed());
                return Err(ComputeError::RateLimited {
                    retry_after_s: WINDOW.saturating_sub(elapsed).as_secs() + 1,
                });
            }
            // One slow reader and at most two 25 MiB files per account, even after disconnect.
            if a.reading || a.held >= 2 {
                return Err(ComputeError::RateLimited {
                    retry_after_s: DEVICE_RETRY_S,
                });
            }
            a.held += 1;
            a.reading = true;
            upload.user = user;
        }
        upload.reading = Some(gate.enter_for(upload.user.as_deref().unwrap_or("")).await?);
        let Ok(memory) = self.resident.clone().try_acquire_owned() else {
            upload.finish_read();
            return Err(ComputeError::RateLimited {
                retry_after_s: DEVICE_RETRY_S,
            });
        };
        upload.held = Some(memory);
        Ok(upload)
    }
}

impl Upload {
    pub(super) fn finish_read(&mut self) {
        self.finished = true;
        self.reading.take();
        if let Some(user) = &self.user
            && let Some(a) = self
                .budget
                .accounts
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .get_mut(user)
        {
            a.reading = false;
        }
    }
}

impl Drop for Upload {
    fn drop(&mut self) {
        let Some(id) = &self.user else { return };
        let mut accounts = self
            .budget
            .accounts
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        if let Some(a) = accounts.get_mut(id) {
            a.held -= 1;
            if self.reading.is_some() {
                a.first.get_or_insert_with(Instant::now);
                a.failures += 1;
            }
            if !self.finished {
                a.reading = false;
            }
            if a.held == 0 && a.failures == 0 {
                accounts.remove(id);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test(start_paused = true)]
    async fn separate_read_and_resident_budgets_and_count_aborts() {
        let budget = Arc::new(Budget::default());
        let gate = Gate::with_permits(UPLOADS, 4);
        let caller = Caller::Device {
            user_id: "one".into(),
            key_sha256: String::new(),
        };
        let begin = || budget.begin(&gate, Some(&caller));
        let mut first = begin().await.unwrap();
        assert!(begin().await.is_err());
        first.finish_read();
        assert_eq!(gate.running(), 0);
        let mut second = begin().await.unwrap();
        second.finish_read();
        assert!(begin().await.is_err());
        drop((first, second));
        for _ in 0..MAX_FAILURES {
            drop(begin().await.unwrap());
        }
        assert!(begin().await.is_err());
        tokio::time::advance(WINDOW).await;
        assert!(begin().await.is_ok());
    }
}
