//! Integration tests for the agent tool-calling loop.

use std::sync::Arc;

use genai_agent::{default_tool_registry, Agent};
use genai_core::{AgentConfig, CompletionResponse, FinishReason, Message, ToolCall, Usage};
use genai_providers::MockProvider;
use serde_json::json;

#[tokio::test]
async fn executes_multi_step_tool_loop() {
    let mock = Arc::new(MockProvider::default());
    mock.enqueue_response(CompletionResponse {
        id: "step-1".into(),
        model: "mock".into(),
        message: Message::assistant_tool_calls(
            "",
            vec![ToolCall {
                id: "call_calc".into(),
                name: "calculator".into(),
                arguments: json!({ "op": "mul", "a": 7, "b": 6 }),
            }],
        ),
        finish_reason: FinishReason::ToolCalls,
        usage: Usage {
            prompt_tokens: 10,
            completion_tokens: 5,
            total_tokens: 15,
        },
    });
    mock.enqueue_response(CompletionResponse {
        id: "step-2".into(),
        model: "mock".into(),
        message: Message::assistant("7 * 6 equals 42."),
        finish_reason: FinishReason::Stop,
        usage: Usage {
            prompt_tokens: 20,
            completion_tokens: 8,
            total_tokens: 28,
        },
    });

    let mut agent = Agent::new(mock, default_tool_registry(), AgentConfig::default());
    let result = agent
        .run("What is 7 * 6?")
        .await
        .expect("agent should succeed");

    assert_eq!(result.iterations, 2);
    assert_eq!(result.tool_traces.len(), 1);
    assert!(result.tool_traces[0].success);
    assert!(result.tool_traces[0].output.contains("42"));
    assert_eq!(result.answer, "7 * 6 equals 42.");
    assert_eq!(result.total_usage.total_tokens, 43);
}
