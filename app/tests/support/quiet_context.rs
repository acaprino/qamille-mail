//! The services on a workspace whose provider is never asked for anything, at a time the test decides.
#![allow(dead_code)]
use qamille::{
    application::{AppResult, ServiceContext, ports::*},
    infrastructure::fake_compute::FakeCompute,
    model::*,
};
use std::sync::{
    Arc,
    atomic::{AtomicI64, Ordering},
};

pub struct TestClock(pub AtomicI64);
impl Clock for TestClock {
    fn now(&self) -> i64 {
        self.0.load(Ordering::SeqCst)
    }
}
struct NoSecrets;
impl SecretStore for NoSecrets {
    fn get(&self, _: &str) -> AppResult<String> {
        Ok(String::new())
    }
    fn set(&self, _: &str, _: &str) -> AppResult<()> {
        Ok(())
    }
}
struct NoFiles;
impl AttachmentGateway for NoFiles {
    fn total_size(&self, _: &[String]) -> AppResult<u64> {
        Ok(0)
    }
    fn read_text(&self, _: &Attachment) -> AppResult<String> {
        Ok(String::new())
    }
}
struct NoNetwork;
impl MailGateway for NoNetwork {
    fn sync(&self, _: &Account) -> AppResult<SyncBatch> {
        panic!("the provider was asked for mail")
    }
    fn apply(&self, _: &Account, _: u32, _: RemoteAction) -> AppResult<()> {
        panic!("the provider's mail was changed")
    }
    fn send(&self, _: &Account, _: &str, _: OutgoingMessage) -> AppResult<()> {
        panic!("a message was sent")
    }
    fn check_login(&self, _: &Account) -> AppResult<()> {
        panic!("somebody signed in")
    }
}

pub fn context(repository: Arc<dyn StoreRepository>, now: i64) -> Arc<ServiceContext> {
    context_with(repository, Arc::new(TestClock(AtomicI64::new(now))))
}
pub fn context_with(repository: Arc<dyn StoreRepository>, clock: Arc<TestClock>) -> Arc<ServiceContext> {
    Arc::new(ServiceContext {
        compute: Arc::new(FakeCompute::default()),
        events: Arc::new(NullSink),
        repository,
        mail: Arc::new(NoNetwork),
        secrets: Arc::new(NoSecrets),
        clock,
        attachments: Arc::new(NoFiles),
    })
}
