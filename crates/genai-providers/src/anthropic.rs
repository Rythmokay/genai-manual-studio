//! Anthropic Messages API provider adapter.

use std::time::Duration;

use async_trait::async_trait;
use futures::stream;
use genai_core::{
    BoxStream, CompletionRequest, CompletionResponse, FinishReason, GenAiError, LlmProvider,
    Message, Result, Role, StreamChunk, ToolCall, Usage,
};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::retry::RetryPolicy;

const DEFAULT_ANTHROPIC_BASE_URL: &str = "https://api.anthropic.com/v1";
const ANTHROPIC_API_VERSION: &str = "2023-06-01";

/// Client for Anthropic's Messages API.
pub struct AnthropicProvider {
    client: Client,
    api_key: String,
    base_url: String,
    default_model: String,
    retry_policy: RetryPolicy,
}

impl AnthropicProvider {
    /// Creates a new Anthropic Messages API provider.
    pub fn new(
        api_key: impl Into<String>,
        base_url: Option<String>,
        default_model: impl Into<String>,
        timeout_secs: u64,
        retry_policy: RetryPolicy,
    ) -> Result<Self> {
        let api_key = api_key.into();
        if api_key.trim().is_empty() {
            return Err(GenAiError::Auth(
                "ANTHROPIC_API_KEY is missing or empty".to_string(),
            ));
        }
        let client = Client::builder()
            .timeout(Duration::from_secs(timeout_secs))
            .build()
            .map_err(|e| GenAiError::Transport(e.to_string()))?;

        Ok(Self {
            client,
            api_key,
            base_url: base_url
                .unwrap_or_else(|| DEFAULT_ANTHROPIC_BASE_URL.to_string())
                .trim_end_matches('/')
                .to_string(),
            default_model: default_model.into(),
            retry_policy,
        })
    }

    fn build_payload(&self, request: CompletionRequest) -> AnthropicRequest {
        let system_parts: Vec<String> = request
            .messages
            .iter()
            .filter(|m| m.role == Role::System)
            .map(|m| m.content.clone())
            .collect();
        let system = (!system_parts.is_empty()).then(|| system_parts.join("\n\n"));

        let messages: Vec<AnthropicMessage> = request
            .messages
            .iter()
            .filter(|m| m.role != Role::System)
            .map(|m| match m.role {
                Role::Tool => AnthropicMessage {
                    role: "user".to_string(),
                    content: Value::Array(vec![serde_json::json!({
                        "type": "tool_result",
                        "tool_use_id": m.tool_call_id.clone().unwrap_or_default(),
                        "content": m.content,
                    })]),
                },
                Role::Assistant if !m.tool_calls.is_empty() => {
                    let blocks: Vec<Value> = m
                        .tool_calls
                        .iter()
                        .map(|tc| {
                            serde_json::json!({
                                "type": "tool_use",
                                "id": tc.id,
                                "name": tc.name,
                                "input": tc.arguments,
                            })
                        })
                        .collect();
                    AnthropicMessage {
                        role: "assistant".to_string(),
                        content: Value::Array(blocks),
                    }
                }
                Role::Assistant => AnthropicMessage {
                    role: "assistant".to_string(),
                    content: Value::String(m.content.clone()),
                },
                Role::User | Role::System => AnthropicMessage {
                    role: "user".to_string(),
                    content: Value::String(m.content.clone()),
                },
            })
            .collect();

        let tools = if request.tools.is_empty() {
            None
        } else {
            Some(
                request
                    .tools
                    .iter()
                    .map(|t| AnthropicTool {
                        name: t.name.clone(),
                        description: t.description.clone(),
                        input_schema: t.parameters.clone(),
                    })
                    .collect(),
            )
        };

        AnthropicRequest {
            model: request.model.unwrap_or_else(|| self.default_model.clone()),
            max_tokens: request.max_tokens.unwrap_or(1024),
            system,
            messages,
            temperature: request.temperature,
            tools,
        }
    }

    fn parse_response(api_resp: AnthropicResponse) -> CompletionResponse {
        let mut text = String::new();
        let mut tool_calls = Vec::new();
        for block in api_resp.content {
            match block.kind.as_str() {
                "text" => {
                    if let Some(t) = block.text {
                        text.push_str(&t);
                    }
                }
                "tool_use" => {
                    tool_calls.push(ToolCall {
                        id: block.id.unwrap_or_default(),
                        name: block.name.unwrap_or_default(),
                        arguments: block.input.unwrap_or(Value::Null),
                    });
                }
                _ => {}
            }
        }

        let finish_reason = match api_resp.stop_reason.as_deref() {
            Some("end_turn") => FinishReason::Stop,
            Some("tool_use") => FinishReason::ToolCalls,
            Some("max_tokens") => FinishReason::Length,
            _ => FinishReason::Other,
        };

        let message = if tool_calls.is_empty() {
            Message::assistant(text)
        } else {
            Message::assistant_tool_calls(text, tool_calls)
        };

        CompletionResponse {
            id: api_resp.id,
            model: api_resp.model,
            message,
            finish_reason,
            usage: Usage {
                prompt_tokens: api_resp.usage.input_tokens,
                completion_tokens: api_resp.usage.output_tokens,
                total_tokens: api_resp.usage.input_tokens + api_resp.usage.output_tokens,
            },
        }
    }
}

#[async_trait]
impl LlmProvider for AnthropicProvider {
    fn name(&self) -> &'static str {
        "anthropic"
    }

    fn default_model(&self) -> &str {
        &self.default_model
    }

    async fn complete(&self, request: CompletionRequest) -> Result<CompletionResponse> {
        let payload = self.build_payload(request);
        let url = format!("{}/messages", self.base_url);
        let api_resp: AnthropicResponse = self
            .retry_policy
            .execute(|| async {
                let resp = self
                    .client
                    .post(&url)
                    .header("x-api-key", &self.api_key)
                    .header("anthropic-version", ANTHROPIC_API_VERSION)
                    .json(&payload)
                    .send()
                    .await
                    .map_err(|e| GenAiError::Transport(e.to_string()))?;

                if !resp.status().is_success() {
                    let status = resp.status().as_u16();
                    let body = resp.text().await.unwrap_or_default();
                    return Err(if status == 401 || status == 403 {
                        GenAiError::Auth(body)
                    } else if status == 429 {
                        GenAiError::RateLimited {
                            retry_after_secs: None,
                            message: body,
                        }
                    } else {
                        GenAiError::Provider {
                            status: Some(status),
                            message: body,
                        }
                    });
                }
                resp.json::<AnthropicResponse>()
                    .await
                    .map_err(|e| GenAiError::Transport(e.to_string()))
            })
            .await?;

        Ok(Self::parse_response(api_resp))
    }

    async fn stream(
        &self,
        request: CompletionRequest,
    ) -> Result<BoxStream<'static, Result<StreamChunk>>> {
        let response = self.complete(request).await?;
        let chunk = StreamChunk {
            delta: response.message.content,
            finish_reason: Some(response.finish_reason),
            usage: Some(response.usage),
        };
        Ok(Box::pin(stream::once(async move { Ok(chunk) })))
    }
}

#[derive(Serialize)]
struct AnthropicRequest {
    model: String,
    max_tokens: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    system: Option<String>,
    messages: Vec<AnthropicMessage>,
    #[serde(skip_serializing_if = "Option::is_none")]
    temperature: Option<f32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    tools: Option<Vec<AnthropicTool>>,
}

#[derive(Serialize)]
struct AnthropicMessage {
    role: String,
    content: Value,
}

#[derive(Serialize)]
struct AnthropicTool {
    name: String,
    description: String,
    input_schema: Value,
}

#[derive(Deserialize)]
struct AnthropicResponse {
    id: String,
    model: String,
    content: Vec<AnthropicBlock>,
    stop_reason: Option<String>,
    usage: AnthropicUsage,
}

#[derive(Deserialize)]
struct AnthropicBlock {
    #[serde(rename = "type")]
    kind: String,
    text: Option<String>,
    id: Option<String>,
    name: Option<String>,
    input: Option<Value>,
}

#[derive(Deserialize)]
struct AnthropicUsage {
    input_tokens: u32,
    output_tokens: u32,
}
