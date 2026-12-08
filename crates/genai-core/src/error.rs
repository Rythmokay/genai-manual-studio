//! Typed error hierarchy for all `GenAI` workspace crates.

use thiserror::Error;

/// Convenience result alias using [`GenAiError`].
pub type Result<T> = std::result::Result<T, GenAiError>;

/// Unified error type across providers, agents, RAG, configuration, and transport.
#[derive(Debug, Error)]
pub enum GenAiError {
    /// Configuration loading or validation error.
    #[error("configuration error: {0}")]
    Config(String),

    /// Missing or invalid authentication credentials.
    #[error("authentication error: {0}")]
    Auth(String),

    /// Provider rate-limit or quota exceeded.
    #[error("rate limited by provider (retry after {retry_after_secs:?}s): {message}")]
    RateLimited {
        /// Optional server-suggested backoff duration in seconds.
        retry_after_secs: Option<u64>,
        /// Human-readable error detail.
        message: String,
    },

    /// Upstream provider HTTP or API failure.
    #[error("provider error ({status:?}): {message}")]
    Provider {
        /// Optional HTTP status code returned by the provider.
        status: Option<u16>,
        /// Provider-supplied error description.
        message: String,
    },

    /// Network or transport-level error.
    #[error("transport error: {0}")]
    Transport(String),

    /// Request or response serialization failure.
    #[error("serialization error: {0}")]
    Serialization(#[from] serde_json::Error),

    /// Tool lookup or execution error.
    #[error("tool error in '{tool_name}': {message}")]
    ToolExecution {
        /// Name of the tool that failed.
        tool_name: String,
        /// Failure details.
        message: String,
    },

    /// Agent exceeded its configured step or iteration budget.
    #[error("agent exceeded maximum iterations ({0})")]
    MaxIterationsExceeded(usize),

    /// Vector store or retrieval pipeline failure.
    #[error("rag error: {0}")]
    Rag(String),

    /// Invalid caller input or validation failure.
    #[error("invalid input: {0}")]
    InvalidInput(String),
}

impl GenAiError {
    /// Returns `true` if the error is transient and safe to retry with backoff.
    pub fn is_retryable(&self) -> bool {
        match self {
            Self::RateLimited { .. } | Self::Transport(_) => true,
            Self::Provider {
                status: Some(code), ..
            } => *code == 429 || *code >= 500,
            _ => false,
        }
    }
}
