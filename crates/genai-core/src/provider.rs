//! Provider traits decoupling application logic from specific LLM vendors.

use std::pin::Pin;

use async_trait::async_trait;
use futures::Stream;

use crate::error::Result;
use crate::types::{
    CompletionRequest, CompletionResponse, EmbeddingRequest, EmbeddingResponse, StreamChunk,
};

/// Boxed asynchronous stream of [`StreamChunk`] items.
pub type BoxStream<'a, T> = Pin<Box<dyn Stream<Item = T> + Send + 'a>>;

/// Unified interface for chat completion providers (`OpenAI`, Anthropic, local models, mocks).
#[async_trait]
pub trait LlmProvider: Send + Sync {
    /// Returns the provider's canonical name (e.g., `"openai"`, `"anthropic"`, `"mock"`).
    fn name(&self) -> &'static str;

    /// Returns the default model configured for this provider.
    fn default_model(&self) -> &str;

    /// Executes a standard (non-streaming) chat completion request.
    async fn complete(&self, request: CompletionRequest) -> Result<CompletionResponse>;

    /// Executes a streaming chat completion request yielding incremental chunks.
    async fn stream(
        &self,
        request: CompletionRequest,
    ) -> Result<BoxStream<'static, Result<StreamChunk>>>;
}

/// Unified interface for dense text embedding providers.
#[async_trait]
pub trait EmbeddingProvider: Send + Sync {
    /// Returns the provider's canonical name.
    fn name(&self) -> &'static str;

    /// Returns the vector dimensionality produced by the configured embedding model.
    fn dimensions(&self) -> usize;

    /// Generates vector embeddings for a batch of input strings.
    async fn embed(&self, request: EmbeddingRequest) -> Result<EmbeddingResponse>;
}
