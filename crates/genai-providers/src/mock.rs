//! Deterministic offline mock provider for local development and integration tests.

use std::collections::VecDeque;
use std::sync::Mutex;

use async_trait::async_trait;
use futures::stream;
use genai_core::{
    BoxStream, CompletionRequest, CompletionResponse, EmbeddingProvider, EmbeddingRequest,
    EmbeddingResponse, EmbeddingVector, FinishReason, LlmProvider, Message, Result, StreamChunk,
    Usage,
};
use uuid::Uuid;

/// Offline mock provider supporting both chat completions and deterministic bag-of-words embeddings.
pub struct MockProvider {
    model: String,
    dims: usize,
    scripted_responses: Mutex<VecDeque<CompletionResponse>>,
}

impl Default for MockProvider {
    fn default() -> Self {
        Self::new("mock-gpt-4o-mini")
    }
}

impl MockProvider {
    /// Creates a mock provider with the given default model name.
    pub fn new(model: impl Into<String>) -> Self {
        Self {
            model: model.into(),
            dims: 64,
            scripted_responses: Mutex::new(VecDeque::new()),
        }
    }

    /// Enqueues a scripted response to be returned on the next `complete` call.
    pub fn enqueue_response(&self, response: CompletionResponse) {
        if let Ok(mut queue) = self.scripted_responses.lock() {
            queue.push_back(response);
        }
    }

    fn build_default_response(&self, request: &CompletionRequest) -> CompletionResponse {
        let model = request.model.clone().unwrap_or_else(|| self.model.clone());
        let last_user_msg = request
            .messages
            .iter()
            .rev()
            .find(|m| m.role == genai_core::Role::User)
            .map_or_else(|| "(empty prompt)".to_string(), |m| m.content.clone());

        let reply = format!("[mock:{model}] Received: {last_user_msg}");
        #[allow(clippy::cast_possible_truncation)]
        let prompt_tokens = request
            .messages
            .iter()
            .map(|m| m.content.len() as u32 / 4 + 1)
            .sum();
        #[allow(clippy::cast_possible_truncation)]
        let completion_tokens = (reply.len() as u32) / 4 + 1;

        CompletionResponse {
            id: format!("mock-{}", Uuid::new_v4()),
            model,
            message: Message::assistant(reply),
            finish_reason: FinishReason::Stop,
            usage: Usage {
                prompt_tokens,
                completion_tokens,
                total_tokens: prompt_tokens + completion_tokens,
            },
        }
    }

    fn embed_text(&self, text: &str) -> EmbeddingVector {
        let mut vec = vec![0.0_f32; self.dims];
        for token in text
            .split(|c: char| !c.is_alphanumeric())
            .filter(|t| !t.is_empty())
            .map(str::to_ascii_lowercase)
        {
            let mut hash: usize = 5381;
            for b in token.bytes() {
                hash = hash.wrapping_mul(33).wrapping_add(usize::from(b));
            }
            let idx = hash % self.dims;
            vec[idx] += 1.0;
        }
        let norm = vec.iter().map(|x| x * x).sum::<f32>().sqrt();
        if norm > 0.0 {
            for val in &mut vec {
                *val /= norm;
            }
        }
        vec
    }
}

#[async_trait]
impl LlmProvider for MockProvider {
    fn name(&self) -> &'static str {
        "mock"
    }

    fn default_model(&self) -> &str {
        &self.model
    }

    async fn complete(&self, request: CompletionRequest) -> Result<CompletionResponse> {
        if let Ok(mut queue) = self.scripted_responses.lock() {
            if let Some(next) = queue.pop_front() {
                return Ok(next);
            }
        }
        Ok(self.build_default_response(&request))
    }

    async fn stream(
        &self,
        request: CompletionRequest,
    ) -> Result<BoxStream<'static, Result<StreamChunk>>> {
        let response = self.complete(request).await?;
        let words: Vec<String> = response
            .message
            .content
            .split_inclusive(' ')
            .map(ToString::to_string)
            .collect();
        let total = words.len();
        let usage = response.usage;

        let chunks = words.into_iter().enumerate().map(move |(idx, word)| {
            let is_last = idx + 1 == total;
            Ok(StreamChunk {
                delta: word,
                finish_reason: is_last.then_some(FinishReason::Stop),
                usage: is_last.then_some(usage),
            })
        });

        Ok(Box::pin(stream::iter(chunks)))
    }
}

#[async_trait]
impl EmbeddingProvider for MockProvider {
    fn name(&self) -> &'static str {
        "mock"
    }

    fn dimensions(&self) -> usize {
        self.dims
    }

    async fn embed(&self, request: EmbeddingRequest) -> Result<EmbeddingResponse> {
        let embeddings: Vec<EmbeddingVector> =
            request.inputs.iter().map(|t| self.embed_text(t)).collect();
        #[allow(clippy::cast_possible_truncation)]
        let total_tokens = request.inputs.iter().map(|s| s.len() as u32 / 4 + 1).sum();
        Ok(EmbeddingResponse {
            model: request
                .model
                .unwrap_or_else(|| "mock-embedding-v1".to_string()),
            embeddings,
            total_tokens,
        })
    }
}

#[cfg(test)]
mod tests {
    use futures::StreamExt;
    use genai_core::ToolCall;
    use serde_json::json;

    use super::*;

    #[tokio::test]
    async fn scripted_and_streaming_responses_work() {
        let provider = MockProvider::default();
        provider.enqueue_response(CompletionResponse {
            id: "1".into(),
            model: "mock".into(),
            message: Message::assistant_tool_calls(
                "",
                vec![ToolCall {
                    id: "call_1".into(),
                    name: "calculator".into(),
                    arguments: json!({"expr": "2+2"}),
                }],
            ),
            finish_reason: FinishReason::ToolCalls,
            usage: Usage::default(),
        });

        let first = provider
            .complete(CompletionRequest::new(vec![Message::user("compute 2+2")]))
            .await
            .expect("scripted response");
        assert_eq!(first.finish_reason, FinishReason::ToolCalls);

        let mut stream = provider
            .stream(CompletionRequest::new(vec![Message::user("hello world")]))
            .await
            .expect("stream");
        let mut collected = String::new();
        while let Some(chunk) = stream.next().await {
            collected.push_str(&chunk.expect("chunk").delta);
        }
        assert!(collected.contains("hello world"));
    }
}
