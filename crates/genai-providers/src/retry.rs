//! Exponential backoff with jitter for transient provider errors.

use std::future::Future;
use std::time::Duration;

use genai_core::{GenAiError, Result};
use rand::Rng;
use tracing::warn;

/// Configures retry behavior for transient HTTP/rate-limit errors.
#[derive(Debug, Clone, Copy)]
pub struct RetryPolicy {
    /// Maximum number of retry attempts after the initial call.
    pub max_retries: u32,
    /// Initial backoff delay before jitter.
    pub base_delay: Duration,
    /// Upper bound on delay between attempts.
    pub max_delay: Duration,
}

impl Default for RetryPolicy {
    fn default() -> Self {
        Self {
            max_retries: 3,
            base_delay: Duration::from_millis(250),
            max_delay: Duration::from_secs(15),
        }
    }
}

impl RetryPolicy {
    /// Creates a policy from millisecond base delay and retry limit.
    pub fn new(max_retries: u32, base_delay_ms: u64) -> Self {
        Self {
            max_retries,
            base_delay: Duration::from_millis(base_delay_ms),
            max_delay: Duration::from_secs(15),
        }
    }

    /// Executes `op`, retrying on [`GenAiError::is_retryable`] errors up to `max_retries`.
    pub async fn execute<F, Fut, T>(&self, mut op: F) -> Result<T>
    where
        F: FnMut() -> Fut,
        Fut: Future<Output = Result<T>>,
    {
        let mut attempt = 0u32;
        loop {
            match op().await {
                Ok(value) => return Ok(value),
                Err(err) if err.is_retryable() && attempt < self.max_retries => {
                    attempt += 1;
                    let delay = self.compute_delay(attempt, &err);
                    warn!(attempt, delay_ms = delay.as_millis(), error = %err, "retrying transient provider error");
                    tokio::time::sleep(delay).await;
                }
                Err(err) => return Err(err),
            }
        }
    }

    fn compute_delay(&self, attempt: u32, err: &GenAiError) -> Duration {
        if let GenAiError::RateLimited {
            retry_after_secs: Some(secs),
            ..
        } = err
        {
            return Duration::from_secs(*secs).min(self.max_delay);
        }
        let exp = 2u32.saturating_pow(attempt.saturating_sub(1));
        let raw_ms = self.base_delay.as_millis().saturating_mul(u128::from(exp));
        let capped_ms = raw_ms.min(self.max_delay.as_millis());
        let jitter_ms = rand::thread_rng().gen_range(0..=200u128);
        let total_ms = u64::try_from(capped_ms.saturating_add(jitter_ms)).unwrap_or(u64::MAX);
        Duration::from_millis(total_ms)
    }
}
