//! HTTP error mapping for [`GenAiError`].

use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::Json;
use genai_core::GenAiError;
use serde_json::json;

/// Wrapper converting [`GenAiError`] into a structured JSON HTTP response.
pub struct ApiError(pub GenAiError);

impl From<GenAiError> for ApiError {
    fn from(err: GenAiError) -> Self {
        Self(err)
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let status = match &self.0 {
            GenAiError::InvalidInput(_) => StatusCode::BAD_REQUEST,
            GenAiError::Auth(_) => StatusCode::UNAUTHORIZED,
            GenAiError::RateLimited { .. } => StatusCode::TOO_MANY_REQUESTS,
            GenAiError::Provider { .. } | GenAiError::Transport(_) => StatusCode::BAD_GATEWAY,
            GenAiError::Config(_)
            | GenAiError::Serialization(_)
            | GenAiError::ToolExecution { .. }
            | GenAiError::MaxIterationsExceeded(_)
            | GenAiError::Rag(_) => StatusCode::INTERNAL_SERVER_ERROR,
        };

        let body = Json(json!({
            "error": {
                "message": self.0.to_string(),
                "status": status.as_u16(),
            }
        }));
        (status, body).into_response()
    }
}
