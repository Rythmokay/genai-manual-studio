//! Factory functions to instantiate providers from [`ProviderConfig`].

use std::sync::Arc;

use genai_core::{
    EmbeddingProvider, GenAiError, LlmProvider, ProviderConfig, ProviderKind, Result,
};

use crate::anthropic::AnthropicProvider;
use crate::mock::MockProvider;
use crate::openai::OpenAiProvider;
use crate::retry::RetryPolicy;

/// Constructs a shared [`LlmProvider`] according to [`ProviderConfig`].
pub fn build_llm_provider(cfg: &ProviderConfig) -> Result<Arc<dyn LlmProvider>> {
    let retry = RetryPolicy::new(cfg.max_retries, cfg.retry_base_delay_ms);

    match cfg.kind {
        ProviderKind::Mock => Ok(Arc::new(MockProvider::new(cfg.default_model.clone()))),
        ProviderKind::OpenAi | ProviderKind::Glm | ProviderKind::Kimi | ProviderKind::Minimax => {
            let api_key = cfg.api_key.clone().unwrap_or_default();
            let provider = OpenAiProvider::new(
                api_key,
                cfg.base_url.clone(),
                cfg.default_model.clone(),
                cfg.embedding_model.clone(),
                cfg.timeout_secs,
                retry,
            )?;
            Ok(Arc::new(provider))
        }
        ProviderKind::Anthropic => {
            let api_key = cfg.api_key.clone().unwrap_or_default();
            let provider = AnthropicProvider::new(
                api_key,
                cfg.base_url.clone(),
                cfg.default_model.clone(),
                cfg.timeout_secs,
                retry,
            )?;
            Ok(Arc::new(provider))
        }
    }
}

/// Constructs a shared [`EmbeddingProvider`] according to [`ProviderConfig`].
pub fn build_embedding_provider(cfg: &ProviderConfig) -> Result<Arc<dyn EmbeddingProvider>> {
    let retry = RetryPolicy::new(cfg.max_retries, cfg.retry_base_delay_ms);

    match cfg.kind {
        ProviderKind::Mock => Ok(Arc::new(MockProvider::new(cfg.default_model.clone()))),
        ProviderKind::OpenAi | ProviderKind::Glm | ProviderKind::Kimi | ProviderKind::Minimax => {
            let api_key = cfg.api_key.clone().unwrap_or_default();
            let provider = OpenAiProvider::new(
                api_key,
                cfg.base_url.clone(),
                cfg.default_model.clone(),
                cfg.embedding_model.clone(),
                cfg.timeout_secs,
                retry,
            )?;
            Ok(Arc::new(provider))
        }
        ProviderKind::Anthropic => Err(GenAiError::Config(
            "Anthropic does not expose a native embeddings endpoint; configure OpenAI or Mock for embeddings"
                .to_string(),
        )),
    }
}
