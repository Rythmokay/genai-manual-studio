//! Axum route handlers for health, chat, streaming, agents, and RAG.

use std::convert::Infallible;

use axum::extract::State;
use axum::response::sse::{Event, KeepAlive, Sse};
use axum::routing::{get, post};
use axum::{Json, Router};
use futures::StreamExt;
use genai_agent::{default_tool_registry, Agent, AgentRunResult};
use genai_core::{CompletionRequest, CompletionResponse, Message};
use genai_rag::RagAnswer;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::error::ApiError;
use crate::AppState;

/// Registers all API routes onto an Axum [`Router`].
pub fn router(state: AppState) -> Router {
    Router::new()
        .route("/health", get(health))
        .route("/v1/chat", post(chat))
        .route("/v1/chat/stream", post(chat_stream))
        .route("/v1/agent/run", post(agent_run))
        .route("/v1/rag/ingest", post(rag_ingest))
        .route("/v1/rag/query", post(rag_query))
        .with_state(state)
}

#[derive(Serialize)]
struct HealthResponse {
    status: &'static str,
    provider: &'static str,
    model: String,
}

async fn health(State(state): State<AppState>) -> Json<HealthResponse> {
    Json(HealthResponse {
        status: "ok",
        provider: state.llm.name(),
        model: state.llm.default_model().to_string(),
    })
}

#[derive(Deserialize)]
struct ChatPayload {
    messages: Vec<Message>,
    model: Option<String>,
    temperature: Option<f32>,
    max_tokens: Option<u32>,
}

async fn chat(
    State(state): State<AppState>,
    Json(payload): Json<ChatPayload>,
) -> Result<Json<CompletionResponse>, ApiError> {
    let mut req = CompletionRequest::new(payload.messages);
    if let Some(model) = payload.model {
        req = req.with_model(model);
    }
    if let Some(temp) = payload.temperature {
        req = req.with_temperature(temp);
    }
    if let Some(max_tokens) = payload.max_tokens {
        req = req.with_max_tokens(max_tokens);
    }

    let resp = state.llm.complete(req).await?;
    Ok(Json(resp))
}

async fn chat_stream(
    State(state): State<AppState>,
    Json(payload): Json<ChatPayload>,
) -> Result<Sse<impl futures::Stream<Item = std::result::Result<Event, Infallible>>>, ApiError> {
    let mut req = CompletionRequest::new(payload.messages);
    if let Some(model) = payload.model {
        req = req.with_model(model);
    }
    if let Some(temp) = payload.temperature {
        req = req.with_temperature(temp);
    }
    if let Some(max_tokens) = payload.max_tokens {
        req = req.with_max_tokens(max_tokens);
    }

    let chunk_stream = state.llm.stream(req).await?;
    let event_stream = chunk_stream.map(|item| {
        let event = match item {
            Ok(chunk) => Event::default()
                .json_data(chunk)
                .unwrap_or_else(|_| Event::default()),
            Err(err) => Event::default().event("error").data(err.to_string()),
        };
        Ok::<_, Infallible>(event)
    });

    Ok(Sse::new(event_stream).keep_alive(KeepAlive::default()))
}

#[derive(Deserialize)]
struct AgentRunPayload {
    prompt: String,
}

async fn agent_run(
    State(state): State<AppState>,
    Json(payload): Json<AgentRunPayload>,
) -> Result<Json<AgentRunResult>, ApiError> {
    let mut agent = Agent::new(
        state.llm.clone(),
        default_tool_registry(),
        state.config.agent.clone(),
    );
    let result = agent.run(&payload.prompt).await?;
    Ok(Json(result))
}

#[derive(Deserialize)]
struct RagIngestPayload {
    source_id: String,
    text: String,
    #[serde(default)]
    metadata: Value,
}

#[derive(Serialize)]
struct RagIngestResponse {
    chunks_indexed: usize,
}

async fn rag_ingest(
    State(state): State<AppState>,
    Json(payload): Json<RagIngestPayload>,
) -> Result<Json<RagIngestResponse>, ApiError> {
    let chunks_indexed = state
        .rag
        .ingest(payload.source_id, &payload.text, payload.metadata)
        .await?;
    Ok(Json(RagIngestResponse { chunks_indexed }))
}

#[derive(Deserialize)]
struct RagQueryPayload {
    question: String,
}

async fn rag_query(
    State(state): State<AppState>,
    Json(payload): Json<RagQueryPayload>,
) -> Result<Json<RagAnswer>, ApiError> {
    let answer = state.rag.query(&payload.question).await?;
    Ok(Json(answer))
}
