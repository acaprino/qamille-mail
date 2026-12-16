use super::{ComputeError, QUEUE_RETRY_S};
use std::collections::VecDeque;
use std::sync::{Arc, Mutex, MutexGuard};
use tokio::sync::Notify;

/// Bounded round robin by account, FIFO within each account.
pub struct Gate {
    permits: usize,
    queue: usize,
    inner: Arc<Inner>,
}

#[derive(Default)]
struct Inner {
    state: Mutex<State>,
    changed: Notify,
}

#[derive(Default)]
struct State {
    next: u64,
    running: usize,
    last: String,
    waiting: VecDeque<(u64, String)>,
}

pub struct Permit(Arc<Inner>);
struct Waiting<'a>(&'a Inner, u64);

impl Inner {
    fn lock(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(|e| e.into_inner())
    }
}

impl Drop for Permit {
    fn drop(&mut self) {
        self.0.lock().running -= 1;
        self.0.changed.notify_waiters();
    }
}

impl Drop for Waiting<'_> {
    fn drop(&mut self) {
        self.0.lock().waiting.retain(|(id, _)| *id != self.1);
        self.0.changed.notify_waiters();
    }
}

impl Gate {
    pub fn new(queue: usize) -> Self {
        Self::with_permits(1, queue)
    }

    pub fn with_permits(permits: usize, queue: usize) -> Self {
        Self {
            permits: permits.max(1),
            queue,
            inner: Arc::default(),
        }
    }

    pub fn permits(&self) -> usize {
        self.permits
    }
    pub fn running(&self) -> usize {
        self.inner.lock().running
    }
    pub fn waiting(&self) -> usize {
        self.inner.lock().waiting.len()
    }

    pub async fn enter(&self) -> Result<Permit, ComputeError> {
        self.enter_for("").await
    }

    pub(super) async fn enter_for(&self, user: &str) -> Result<Permit, ComputeError> {
        let ticket = {
            let mut state = self.inner.lock();
            if state.waiting.is_empty() && state.running < self.permits {
                state.running += 1;
                user.clone_into(&mut state.last);
                return Ok(Permit(self.inner.clone()));
            }
            if state.waiting.len() >= self.queue {
                return Err(ComputeError::RateLimited {
                    retry_after_s: QUEUE_RETRY_S,
                });
            }
            state.next = state.next.wrapping_add(1);
            let id = state.next;
            state.waiting.push_back((id, user.to_owned()));
            Waiting(&self.inner, id)
        };
        loop {
            let changed = self.inner.changed.notified();
            {
                let mut state = self.inner.lock();
                let next = state
                    .waiting
                    .iter()
                    .position(|(_, u)| u != &state.last)
                    .unwrap_or(0);
                if state.running < self.permits && state.waiting[next].0 == ticket.1 {
                    state.waiting.remove(next);
                    // Move this account's remaining requests behind all other waiters.
                    state
                        .waiting
                        .make_contiguous()
                        .sort_by_key(|(_, u)| u == user);
                    user.clone_into(&mut state.last);
                    state.running += 1;
                    return Ok(Permit(self.inner.clone()));
                }
            }
            changed.await;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn yields_to_other_accounts_and_cancellation_returns_capacity() {
        let gate = Gate::new(3);
        let first = gate.enter_for("a").await.unwrap();
        let mut a = Box::pin(gate.enter_for("a"));
        let mut b = Box::pin(gate.enter_for("b"));
        for waiter in [&mut a, &mut b] {
            tokio::select! { biased; _ = waiter => panic!("busy"), _ = std::future::ready(()) => {} }
        }
        drop(first);
        let second = tokio::select! { biased; _ = &mut a => panic!("unfair"), permit = &mut b => permit.unwrap() };
        drop(a);
        assert_eq!(gate.waiting(), 0);
        drop(second);
        assert_eq!(gate.running(), 0);
    }
}
