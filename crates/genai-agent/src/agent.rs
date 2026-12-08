//! Bounded tool-calling agent runtime with memory and execution tracing.

use std::sync::Arc;

use genai_core::{
    AgentConfig, CompletionRequest, ConversationMemory, FinishReason, GenAiError, LlmProvider,
    Message, Result, SlidingWindowMemory, ToolRegistry, Usage,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tracing::{debug, info, warn};

/// Record of a single tool invocation during an agent turn.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolTrace {
    /// Tool name invoked by the model.
    pub tool_name: String,
    /// JSON arguments passed to the tool.
    pub arguments: Value,
    /// Output returned to the model (or error message on failure).
    pub output: String,
    /// Whether the tool succeeded.
    pub success: bool,
}

/// Final outcome of an [`Agent::run`] turn.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentRunResult {
    /// Assistant's final natural-language answer.
    pub answer: String,
    /// Number of LLM round-trips executed.
    pub iterations: usize,
    /// Chronological list of tool calls made during the turn.
    pub tool_traces: Vec<ToolTrace>,
    /// Aggregated token usage across all iterations.
    pub total_usage: Usage,
}

/// Stateful, tool-capable AI agent.
pub struct Agent {
    provider: Arc<dyn LlmProvider>,
    tools: ToolRegistry,
    memory: Box<dyn ConversationMemory>,
    config: AgentConfig,
}

impl Agent {
    /// Creates a new agent with sliding-window memory initialized from [`AgentConfig`].
    pub fn new(provider: Arc<dyn LlmProvider>, tools: ToolRegistry, config: AgentConfig) -> Self {
        let memory = Box::new(SlidingWindowMemory::new(
            24,
            Some(config.system_prompt.clone()),
        ));
        Self {
            provider,
            tools,
            memory,
            config,
        }
    }

    /// Creates an agent with a custom [`ConversationMemory`] implementation.
    pub fn with_memory(
        provider: Arc<dyn LlmProvider>,
        tools: ToolRegistry,
        memory: Box<dyn ConversationMemory>,
        config: AgentConfig,
    ) -> Self {
        Self {
            provider,
            tools,
            memory,
            config,
        }
    }

    /// Clears non-system conversation history.
    pub fn reset(&mut self) {
        self.memory.clear();
    }

    /// Executes a user turn, looping through tool calls until completion or budget exhaustion.
    pub async fn run(&mut self, user_input: &str) -> Result<AgentRunResult> {
        if user_input.trim().is_empty() {
            return Err(GenAiError::InvalidInput(
                "user_input cannot be empty".to_string(),
            ));
        }

        self.memory.push(Message::user(user_input));
        let tool_defs = self.tools.definitions();

        let mut total_usage = Usage::default();
        let mut tool_traces = Vec::new();

        for iteration in 1..=self.config.max_iterations {
            let mut req = CompletionRequest::new(self.memory.messages())
                .with_temperature(self.config.default_temperature)
                .with_max_tokens(self.config.max_tokens);

            if !tool_defs.is_empty() {
                req = req.with_tools(tool_defs.clone());
            }

            debug!(
                iteration,
                provider = self.provider.name(),
                "sending agent completion request"
            );
            let resp = self.provider.complete(req).await?;

            total_usage.prompt_tokens += resp.usage.prompt_tokens;
            total_usage.completion_tokens += resp.usage.completion_tokens;
            total_usage.total_tokens += resp.usage.total_tokens;

            if resp.message.tool_calls.is_empty() && resp.finish_reason != FinishReason::ToolCalls {
                let answer = resp.message.content.clone();
                self.memory.push(resp.message);
                info!(
                    iterations = iteration,
                    total_tokens = total_usage.total_tokens,
                    "agent turn complete"
                );
                return Ok(AgentRunResult {
                    answer,
                    iterations: iteration,
                    tool_traces,
                    total_usage,
                });
            }

            let tool_calls = resp.message.tool_calls.clone();
            self.memory.push(resp.message);

            for call in tool_calls {
                let (output, success) =
                    match self.tools.execute(&call.name, call.arguments.clone()).await {
                        Ok(out) => (out, true),
                        Err(err) => {
                            warn!(tool = %call.name, error = %err, "tool execution failed");
                            (format!("Tool error: {err}"), false)
                        }
                    };

                tool_traces.push(ToolTrace {
                    tool_name: call.name.clone(),
                    arguments: call.arguments,
                    output: output.clone(),
                    success,
                });

                self.memory
                    .push(Message::tool_result(call.id, call.name, output));
            }
        }

        Err(GenAiError::MaxIterationsExceeded(
            self.config.max_iterations,
        ))
    }
}
