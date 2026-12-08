//! Core abstractions, domain types, configuration, and traits for the `GenAI` platform.

pub mod config;
pub mod error;
pub mod memory;
pub mod prompt;
pub mod provider;
pub mod tool;
pub mod types;

pub use config::{AgentConfig, AppConfig, ProviderConfig, ProviderKind, RagConfig, ServerConfig};
pub use error::{GenAiError, Result};
pub use memory::{ConversationMemory, SlidingWindowMemory};
pub use prompt::PromptTemplate;
pub use provider::{BoxStream, EmbeddingProvider, LlmProvider};
pub use tool::{Tool, ToolRegistry};
pub use types::{
    CompletionRequest, CompletionResponse, EmbeddingRequest, EmbeddingResponse, EmbeddingVector,
    FinishReason, Message, Role, StreamChunk, ToolCall, ToolDefinition, Usage,
};
