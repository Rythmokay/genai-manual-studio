//! Provider-agnostic domain types for chat completions, tool calls, streaming, and embeddings.

use serde::{Deserialize, Serialize};
use serde_json::Value;

/// Conversation participant role.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    /// System instructions guiding model behavior.
    System,
    /// End-user message.
    User,
    /// Assistant response or tool invocation request.
    Assistant,
    /// Output returned from executing a tool.
    Tool,
}

/// A structured tool invocation requested by the model.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ToolCall {
    /// Unique identifier for correlating tool results.
    pub id: String,
    /// Registered tool name.
    pub name: String,
    /// JSON-encoded arguments payload.
    pub arguments: Value,
}

/// A single message in a conversation history.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Message {
    /// Speaker role.
    pub role: Role,
    /// Textual message content.
    pub content: String,
    /// Tool calls emitted by an assistant message.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub tool_calls: Vec<ToolCall>,
    /// Correlated `ToolCall::id` when `role == Role::Tool`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tool_call_id: Option<String>,
    /// Optional tool name when `role == Role::Tool`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
}

impl Message {
    /// Creates a system message.
    pub fn system(content: impl Into<String>) -> Self {
        Self {
            role: Role::System,
            content: content.into(),
            tool_calls: Vec::new(),
            tool_call_id: None,
            name: None,
        }
    }

    /// Creates a user message.
    pub fn user(content: impl Into<String>) -> Self {
        Self {
            role: Role::User,
            content: content.into(),
            tool_calls: Vec::new(),
            tool_call_id: None,
            name: None,
        }
    }

    /// Creates a plain assistant text message.
    pub fn assistant(content: impl Into<String>) -> Self {
        Self {
            role: Role::Assistant,
            content: content.into(),
            tool_calls: Vec::new(),
            tool_call_id: None,
            name: None,
        }
    }

    /// Creates an assistant message requesting one or more tool calls.
    pub fn assistant_tool_calls(content: impl Into<String>, tool_calls: Vec<ToolCall>) -> Self {
        Self {
            role: Role::Assistant,
            content: content.into(),
            tool_calls,
            tool_call_id: None,
            name: None,
        }
    }

    /// Creates a tool result message linked to a [`ToolCall`].
    pub fn tool_result(
        tool_call_id: impl Into<String>,
        tool_name: impl Into<String>,
        content: impl Into<String>,
    ) -> Self {
        Self {
            role: Role::Tool,
            content: content.into(),
            tool_calls: Vec::new(),
            tool_call_id: Some(tool_call_id.into()),
            name: Some(tool_name.into()),
        }
    }
}

/// JSON Schema specification for a tool exposed to the model.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ToolDefinition {
    /// Unique tool identifier.
    pub name: String,
    /// Human-readable description explaining when and how to use the tool.
    pub description: String,
    /// JSON Schema object describing accepted parameters.
    pub parameters: Value,
}

/// Request payload for a chat completion call.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CompletionRequest {
    /// Optional model override; falls back to provider default when `None`.
    pub model: Option<String>,
    /// Ordered conversation messages.
    pub messages: Vec<Message>,
    /// Sampling temperature in `[0.0, 2.0]`.
    pub temperature: Option<f32>,
    /// Maximum output tokens to generate.
    pub max_tokens: Option<u32>,
    /// Tools available for function calling.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub tools: Vec<ToolDefinition>,
}

impl CompletionRequest {
    /// Constructs a request with the given messages and sensible defaults.
    pub fn new(messages: Vec<Message>) -> Self {
        Self {
            model: None,
            messages,
            temperature: None,
            max_tokens: None,
            tools: Vec::new(),
        }
    }

    /// Sets the target model identifier.
    #[must_use]
    pub fn with_model(mut self, model: impl Into<String>) -> Self {
        self.model = Some(model.into());
        self
    }

    /// Sets the sampling temperature.
    #[must_use]
    pub fn with_temperature(mut self, temperature: f32) -> Self {
        self.temperature = Some(temperature);
        self
    }

    /// Sets the maximum token limit.
    #[must_use]
    pub fn with_max_tokens(mut self, max_tokens: u32) -> Self {
        self.max_tokens = Some(max_tokens);
        self
    }

    /// Attaches tool definitions to the request.
    #[must_use]
    pub fn with_tools(mut self, tools: Vec<ToolDefinition>) -> Self {
        self.tools = tools;
        self
    }
}

/// Reason generation terminated.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FinishReason {
    /// Model finished naturally.
    Stop,
    /// Model emitted tool call(s) and awaits tool results.
    ToolCalls,
    /// Output truncated due to `max_tokens` or context limit.
    Length,
    /// Output blocked by safety filters.
    ContentFilter,
    /// Unclassified or provider-specific finish reason.
    Other,
}

/// Token accounting reported by a provider.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Usage {
    /// Prompt/input tokens consumed.
    pub prompt_tokens: u32,
    /// Completion/output tokens generated.
    pub completion_tokens: u32,
    /// Combined token count.
    pub total_tokens: u32,
}

/// Full response from a non-streaming completion request.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CompletionResponse {
    /// Provider-assigned response identifier.
    pub id: String,
    /// Model identifier that served the request.
    pub model: String,
    /// Generated assistant message (may include tool calls).
    pub message: Message,
    /// Termination reason.
    pub finish_reason: FinishReason,
    /// Token usage metrics.
    pub usage: Usage,
}

/// Incremental chunk emitted during streaming completions.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StreamChunk {
    /// Text delta produced in this chunk.
    pub delta: String,
    /// Finish reason present on the final chunk.
    pub finish_reason: Option<FinishReason>,
    /// Optional usage summary (typically on the final chunk).
    pub usage: Option<Usage>,
}

/// Request payload for generating dense vector embeddings.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EmbeddingRequest {
    /// Optional model override.
    pub model: Option<String>,
    /// Input texts to embed.
    pub inputs: Vec<String>,
}

impl EmbeddingRequest {
    /// Creates an embedding request for a batch of texts.
    pub fn new(inputs: Vec<String>) -> Self {
        Self {
            model: None,
            inputs,
        }
    }

    /// Sets the embedding model override.
    #[must_use]
    pub fn with_model(mut self, model: impl Into<String>) -> Self {
        self.model = Some(model.into());
        self
    }
}

/// Dense float vector returned for an input string.
pub type EmbeddingVector = Vec<f32>;

/// Response returned by an embedding provider.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EmbeddingResponse {
    /// Model identifier used to generate embeddings.
    pub model: String,
    /// Embeddings ordered identically to `EmbeddingRequest::inputs`.
    pub embeddings: Vec<EmbeddingVector>,
    /// Total tokens processed.
    pub total_tokens: u32,
}
