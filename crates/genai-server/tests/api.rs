//! Integration tests for the HTTP API routes.

use axum::body::{to_bytes, Body};
use axum::http::{Request, StatusCode};
use genai_core::AppConfig;
use genai_server::{build_router, AppState};
use serde_json::{json, Value};
use tower::ServiceExt;

#[tokio::test]
async fn health_chat_and_rag_endpoints_work() {
    let state = AppState::from_config(AppConfig::default()).expect("default app state");
    let app = build_router(state);

    let health_resp = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/health")
                .body(Body::empty())
                .expect("req"),
        )
        .await
        .expect("health response");
    assert_eq!(health_resp.status(), StatusCode::OK);

    let chat_payload = json!({
        "messages": [{"role": "user", "content": "ping"}]
    });
    let chat_resp = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/v1/chat")
                .header("content-type", "application/json")
                .body(Body::from(chat_payload.to_string()))
                .expect("req"),
        )
        .await
        .expect("chat response");
    assert_eq!(chat_resp.status(), StatusCode::OK);
    let body_bytes = to_bytes(chat_resp.into_body(), usize::MAX)
        .await
        .expect("body");
    let parsed: Value = serde_json::from_slice(&body_bytes).expect("json");
    assert!(parsed["message"]["content"]
        .as_str()
        .is_some_and(|s| s.contains("ping")));

    let ingest_payload = json!({
        "source_id": "notes.txt",
        "text": "Tokio is an asynchronous runtime for the Rust programming language."
    });
    let ingest_resp = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/v1/rag/ingest")
                .header("content-type", "application/json")
                .body(Body::from(ingest_payload.to_string()))
                .expect("req"),
        )
        .await
        .expect("ingest response");
    assert_eq!(ingest_resp.status(), StatusCode::OK);

    let query_payload = json!({ "question": "What is Tokio?" });
    let query_resp = app
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/v1/rag/query")
                .header("content-type", "application/json")
                .body(Body::from(query_payload.to_string()))
                .expect("req"),
        )
        .await
        .expect("query response");
    assert_eq!(query_resp.status(), StatusCode::OK);
    let q_bytes = to_bytes(query_resp.into_body(), usize::MAX)
        .await
        .expect("body");
    let q_json: Value = serde_json::from_slice(&q_bytes).expect("json");
    assert_eq!(q_json["citations"][0]["source_id"], "notes.txt");
}
