//! `OpenAI` and OpenAI-compatible HTTP client (Chat Completions + Embeddings).

use std::time::Duration;

use async_trait::async_trait;
use futures::{stream, StreamExt};
use genai_core::{
    BoxStream, CompletionRequest, CompletionResponse, EmbeddingProvider, EmbeddingRequest,
    EmbeddingResponse, FinishReason, GenAiError, LlmProvider, Message, Result, Role, StreamChunk,
    ToolCall, ToolDefinition, Usage,
};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::retry::RetryPolicy;

const DEFAULT_OPENAI_BASE_URL: &str = "https://api.openai.com/v1";

/// Client for `OpenAI` and OpenAI-compatible endpoints (Ollama, vLLM, Groq, `OpenRouter`).
pub struct OpenAiProvider {
    client: Client,
    api_key: String,
    base_url: String,
    default_model: String,
    embedding_model: String,
    embedding_dims: usize,
    retry_policy: RetryPolicy,
}

impl OpenAiProvider {
    /// Creates a new OpenAI-compatible provider client.
    pub fn new(
        api_key: impl Into<String>,
        base_url: Option<String>,
        default_model: impl Into<String>,
        embedding_model: impl Into<String>,
        timeout_secs: u64,
        retry_policy: RetryPolicy,
    ) -> Result<Self> {
        let api_key = api_key.into();
        if api_key.trim().is_empty() {
            return Err(GenAiError::Auth(
                "OPENAI_API_KEY is missing or empty".to_string(),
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
                .unwrap_or_else(|| DEFAULT_OPENAI_BASE_URL.to_string())
                .trim_end_matches('/')
                .to_string(),
            default_model: default_model.into(),
            embedding_model: embedding_model.into(),
            embedding_dims: 1536,
            retry_policy,
        })
    }

    fn build_chat_payload(&self, request: &CompletionRequest, stream: bool) -> ApiChatRequest {
        let messages = request
            .messages
            .iter()
            .map(|m| ApiMessage {
                role: match m.role {
                    Role::System => "system",
                    Role::User => "user",
                    Role::Assistant => "assistant",
                    Role::Tool => "tool",
                }
                .to_string(),
                content: (!m.content.is_empty() || m.tool_calls.is_empty())
                    .then(|| m.content.clone()),
                tool_calls: if m.tool_calls.is_empty() {
                    None
                } else {
                    Some(
                        m.tool_calls
                            .iter()
                            .map(|tc| ApiToolCall {
                                id: tc.id.clone(),
                                kind: "function".to_string(),
                                function: ApiFunctionCall {
                                    name: tc.name.clone(),
                                    arguments: tc.arguments.to_string(),
                                },
                            })
                            .collect(),
                    )
                },
                tool_call_id: m.tool_call_id.clone(),
                name: m.name.clone(),
            })
            .collect();

        let tools = if request.tools.is_empty() {
            None
        } else {
            Some(
                request
                    .tools
                    .iter()
                    .map(|t: &ToolDefinition| ApiTool {
                        kind: "function".to_string(),
                        function: ApiToolFunction {
                            name: t.name.clone(),
                            description: t.description.clone(),
                            parameters: t.parameters.clone(),
                        },
                    })
                    .collect(),
            )
        };

        ApiChatRequest {
            model: request
                .model
                .clone()
                .unwrap_or_else(|| self.default_model.clone()),
            messages,
            temperature: request.temperature,
            max_tokens: request.max_tokens,
            tools,
            stream,
        }
    }

    async fn handle_error_response(resp: reqwest::Response) -> GenAiError {
        let status = resp.status().as_u16();
        let retry_after = resp
            .headers()
            .get("retry-after")
            .and_then(|v| v.to_str().ok())
            .and_then(|s| s.parse::<u64>().ok());
        let body = resp.text().await.unwrap_or_default();

        if status == 401 || status == 403 {
            GenAiError::Auth(body)
        } else if status == 429 {
            GenAiError::RateLimited {
                retry_after_secs: retry_after,
                message: body,
            }
        } else {
            GenAiError::Provider {
                status: Some(status),
                message: body,
            }
        }
    }
}

#[async_trait]
impl LlmProvider for OpenAiProvider {
    fn name(&self) -> &'static str {
        "openai"
    }

    fn default_model(&self) -> &str {
        &self.default_model
    }

    async fn complete(&self, request: CompletionRequest) -> Result<CompletionResponse> {
        let payload = self.build_chat_payload(&request, false);
        let url = format!("{}/chat/completions", self.base_url);

        let api_resp: ApiChatResponse = self
            .retry_policy
            .execute(|| async {
                let resp = self
                    .client
                    .post(&url)
                    .bearer_auth(&self.api_key)
                    .json(&payload)
                    .send()
                    .await
                    .map_err(|e| GenAiError::Transport(e.to_string()))?;

                if !resp.status().is_success() {
                    return Err(Self::handle_error_response(resp).await);
                }
                resp.json::<ApiChatResponse>()
                    .await
                    .map_err(|e| GenAiError::Transport(e.to_string()))
            })
            .await?;

        let choice = api_resp
            .choices
            .into_iter()
            .next()
            .ok_or_else(|| GenAiError::Provider {
                status: None,
                message: "OpenAI response contained zero choices".to_string(),
            })?;

        let tool_calls = choice
            .message
            .tool_calls
            .unwrap_or_default()
            .into_iter()
            .map(|tc| {
                let arguments = serde_json::from_str::<Value>(&tc.function.arguments)
                    .unwrap_or(Value::String(tc.function.arguments));
                ToolCall {
                    id: tc.id,
                    name: tc.function.name,
                    arguments,
                }
            })
            .collect::<Vec<_>>();

        let finish_reason = match choice.finish_reason.as_deref() {
            Some("stop") => FinishReason::Stop,
            Some("tool_calls") => FinishReason::ToolCalls,
            Some("length") => FinishReason::Length,
            Some("content_filter") => FinishReason::ContentFilter,
            _ => FinishReason::Other,
        };

        let message = if tool_calls.is_empty() {
            Message::assistant(choice.message.content.unwrap_or_default())
        } else {
            Message::assistant_tool_calls(choice.message.content.unwrap_or_default(), tool_calls)
        };

        let usage = api_resp.usage.map_or_else(Usage::default, |u| Usage {
            prompt_tokens: u.prompt_tokens,
            completion_tokens: u.completion_tokens,
            total_tokens: u.total_tokens,
        });

        Ok(CompletionResponse {
            id: api_resp.id,
            model: api_resp.model,
            message,
            finish_reason,
            usage,
        })
    }

    async fn stream(
        &self,
        request: CompletionRequest,
    ) -> Result<BoxStream<'static, Result<StreamChunk>>> {
        let payload = self.build_chat_payload(&request, true);
        let url = format!("{}/chat/completions", self.base_url);

        let resp = self
            .client
            .post(&url)
            .bearer_auth(&self.api_key)
            .json(&payload)
            .send()
            .await
            .map_err(|e| GenAiError::Transport(e.to_string()))?;

        if !resp.status().is_success() {
            return Err(Self::handle_error_response(resp).await);
        }

        let byte_stream = resp.bytes_stream();
        let parsed = stream::unfold(
            (byte_stream, String::new()),
            |(mut bs, mut buf)| async move {
                loop {
                    if let Some(newline_pos) = buf.find('\n') {
                        let line = buf[..newline_pos].trim().to_string();
                        buf.drain(..=newline_pos);

                        if let Some(data) = line.strip_prefix("data: ") {
                            if data == "[DONE]" {
                                return None;
                            }
                            if let Ok(chunk) = serde_json::from_str::<ApiStreamResponse>(data) {
                                if let Some(choice) = chunk.choices.into_iter().next() {
                                    let delta = choice.delta.content.unwrap_or_default();
                                    let finish_reason =
                                        choice.finish_reason.as_deref().map(|r| match r {
                                            "stop" => FinishReason::Stop,
                                            "tool_calls" => FinishReason::ToolCalls,
                                            "length" => FinishReason::Length,
                                            "content_filter" => FinishReason::ContentFilter,
                                            _ => FinishReason::Other,
                                        });
                                    return Some((
                                        Ok(StreamChunk {
                                            delta,
                                            finish_reason,
                                            usage: None,
                                        }),
                                        (bs, buf),
                                    ));
                                }
                            }
                        }
                        continue;
                    }

                    match bs.next().await {
                        Some(Ok(bytes)) => {
                            buf.push_str(&String::from_utf8_lossy(&bytes));
                        }
                        Some(Err(err)) => {
                            return Some((Err(GenAiError::Transport(err.to_string())), (bs, buf)));
                        }
                        None => return None,
                    }
                }
            },
        );

        Ok(Box::pin(parsed))
    }
}

#[async_trait]
impl EmbeddingProvider for OpenAiProvider {
    fn name(&self) -> &'static str {
        "openai"
    }

    fn dimensions(&self) -> usize {
        self.embedding_dims
    }

    async fn embed(&self, request: EmbeddingRequest) -> Result<EmbeddingResponse> {
        let model = request
            .model
            .unwrap_or_else(|| self.embedding_model.clone());
        let payload = ApiEmbeddingRequest {
            model: model.clone(),
            input: request.inputs,
        };
        let url = format!("{}/embeddings", self.base_url);

        let api_resp: ApiEmbeddingResponse = self
            .retry_policy
            .execute(|| async {
                let resp = self
                    .client
                    .post(&url)
                    .bearer_auth(&self.api_key)
                    .json(&payload)
                    .send()
                    .await
                    .map_err(|e| GenAiError::Transport(e.to_string()))?;

                if !resp.status().is_success() {
                    return Err(Self::handle_error_response(resp).await);
                }
                resp.json::<ApiEmbeddingResponse>()
                    .await
                    .map_err(|e| GenAiError::Transport(e.to_string()))
            })
            .await?;

        Ok(EmbeddingResponse {
            model: api_resp.model.unwrap_or(model),
            embeddings: api_resp.data.into_iter().map(|d| d.embedding).collect(),
            total_tokens: api_resp.usage.map_or(0, |u| u.total_tokens),
        })
    }
}

#[derive(Serialize)]
struct ApiChatRequest {
    model: String,
    messages: Vec<ApiMessage>,
    #[serde(skip_serializing_if = "Option::is_none")]
    temperature: Option<f32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    max_tokens: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    tools: Option<Vec<ApiTool>>,
    stream: bool,
}

#[derive(Serialize, Deserialize)]
struct ApiMessage {
    role: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    content: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    tool_calls: Option<Vec<ApiToolCall>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    tool_call_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    name: Option<String>,
}

#[derive(Serialize, Deserialize)]
struct ApiToolCall {
    id: String,
    #[serde(rename = "type")]
    kind: String,
    function: ApiFunctionCall,
}

#[derive(Serialize, Deserialize)]
struct ApiFunctionCall {
    name: String,
    arguments: String,
}

#[derive(Serialize)]
struct ApiTool {
    #[serde(rename = "type")]
    kind: String,
    function: ApiToolFunction,
}

#[derive(Serialize)]
struct ApiToolFunction {
    name: String,
    description: String,
    parameters: Value,
}

#[derive(Deserialize)]
struct ApiChatResponse {
    id: String,
    model: String,
    choices: Vec<ApiChoice>,
    usage: Option<ApiUsage>,
}

#[derive(Deserialize)]
struct ApiChoice {
    message: ApiResponseMessage,
    finish_reason: Option<String>,
}

#[derive(Deserialize)]
struct ApiResponseMessage {
    content: Option<String>,
    tool_calls: Option<Vec<ApiToolCall>>,
}

#[allow(clippy::struct_field_names)]
#[derive(Deserialize)]
struct ApiUsage {
    prompt_tokens: u32,
    completion_tokens: u32,
    total_tokens: u32,
}

#[derive(Deserialize)]
struct ApiStreamResponse {
    choices: Vec<ApiStreamChoice>,
}

#[derive(Deserialize)]
struct ApiStreamChoice {
    delta: ApiStreamDelta,
    finish_reason: Option<String>,
}

#[derive(Deserialize)]
struct ApiStreamDelta {
    content: Option<String>,
}

#[derive(Serialize)]
struct ApiEmbeddingRequest {
    model: String,
    input: Vec<String>,
}

#[derive(Deserialize)]
struct ApiEmbeddingResponse {
    model: Option<String>,
    data: Vec<ApiEmbeddingItem>,
    usage: Option<ApiEmbeddingUsage>,
}

#[derive(Deserialize)]
struct ApiEmbeddingItem {
    embedding: Vec<f32>,
}

#[derive(Deserialize)]
struct ApiEmbeddingUsage {
    total_tokens: u32,
}
