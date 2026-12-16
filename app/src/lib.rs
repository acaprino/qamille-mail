//! Shared Rust engine. Desktop adapters depend on application services; services
//! depend on ports and domain rules, independently of the desktop framework.
pub mod domain;
pub mod application;
pub mod infrastructure;
pub mod adapters;
pub mod edition;

pub use domain::{actions, model, richdoc, richtext, rules};
pub use infrastructure::{ai, attach, mail, oauth, rag, secret};
pub use adapters::mcp;
