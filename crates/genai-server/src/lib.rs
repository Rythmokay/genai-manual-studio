//! HTTP & Server-Sent Events (SSE) API layer built with Axum and Tower.

pub mod error;
pub mod routes;

use std::net::SocketAddr;
use std::sync::Arc;
use std::time::Duration;

use axum::http::StatusCode;
use axum::Router;
use genai_core::{AppConfig, LlmProvider, Result};
use genai_providers::{build_embedding_provider, build_llm_provider};
use genai_rag::{InMemoryVectorStore, RagPipeline};
use tokio::net::TcpListener;
use tower_http::cors::{Any, CorsLayer};
use tower_http::request_id::{MakeRequestUuid, PropagateRequestIdLayer, SetRequestIdLayer};
use tower_http::timeout::TimeoutLayer;
use tower_http::trace::TraceLayer;
use tracing::info;

/// Shared application state injected into Axum handlers.
#[derive(Clone)]
pub struct AppState {
    /// Application configuration.
    pub config: AppConfig,
    /// Primary LLM provider.
    pub llm: Arc<dyn LlmProvider>,
    /// Grounded RAG pipeline.
    pub rag: Arc<RagPipeline>,
}

impl AppState {
    /// Constructs [`AppState`] from [`AppConfig`].
    pub fn from_config(config: AppConfig) -> Result<Self> {
        let llm = build_llm_provider(&config.provider)?;
        let embedder = build_embedding_provider(&config.provider)?;
        let store = Arc::new(InMemoryVectorStore::new());
        let rag = Arc::new(RagPipeline::new(
            llm.clone(),
            embedder,
            store,
            config.rag.clone(),
        )?);
        Ok(Self { config, llm, rag })
    }
}

/// Builds the Axum [`Router`] with tracing, request IDs, CORS, and timeouts.
pub fn build_router(state: AppState) -> Router {
    let timeout = Duration::from_secs(state.config.server.request_timeout_secs);
    routes::router(state)
        .layer(TimeoutLayer::with_status_code(
            StatusCode::REQUEST_TIMEOUT,
            timeout,
        ))
        .layer(
            CorsLayer::new()
                .allow_origin(Any)
                .allow_methods(Any)
                .allow_headers(Any),
        )
        .layer(TraceLayer::new_for_http())
        .layer(PropagateRequestIdLayer::x_request_id())
        .layer(SetRequestIdLayer::x_request_id(MakeRequestUuid))
}

/// Starts the HTTP server with graceful Ctrl-C shutdown.
pub async fn serve(config: AppConfig) -> std::io::Result<()> {
    let addr: SocketAddr = format!("{}:{}", config.server.host, config.server.port)
        .parse()
        .map_err(|e| std::io::Error::new(std::io::ErrorKind::InvalidInput, e))?;

    let state = AppState::from_config(config).map_err(|e| std::io::Error::other(e.to_string()))?;

    let app = build_router(state);
    let listener = TcpListener::bind(addr).await?;
    info!(%addr, "genai-server listening");

    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await
}

async fn shutdown_signal() {
    let _ = tokio::signal::ctrl_c().await;
    info!("shutdown signal received, draining connections");
}
