use crate::application::{AppError, AppResult, ServiceContext};
use std::sync::Arc;

pub struct Command;
impl Command {
    pub fn parse(_args: &[String]) -> AppResult<Self> {
        Err(AppError::validation("Gmail command unavailable"))
    }

    pub fn run(self, _context: Arc<ServiceContext>) -> AppResult<&'static str> {
        Err(AppError::validation("Gmail command unavailable"))
    }
}
