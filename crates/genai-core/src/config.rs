//! Layered configuration loaded from TOML files with environment variable overrides.

use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::error::{GenAiError, Result};

/// Supported LLM provider backends.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum ProviderKind {
    /// Deterministic local mock provider for tests and offline development.
    #[default]
    Mock,
    /// `OpenAI` or OpenAI-compatible APIs (Ollama, vLLM, Groq, `OpenRouter`).
    OpenAi,
    /// Anthropic Messages API.
    Anthropic,
    /// Zhipu GLM / Z.AI OpenAI-compatible API.
    Glm,
    /// Moonshot Kimi OpenAI-compatible API.
    Kimi,
    /// `MiniMax` OpenAI-compatible API.
    Minimax,
}

impl std::str::FromStr for ProviderKind {
    type Err = GenAiError;

    fn from_str(s: &str) -> Result<Self> {
        match s.trim().to_ascii_lowercase().as_str() {
            "mock" => Ok(Self::Mock),
            "openai" => Ok(Self::OpenAi),
            "anthropic" => Ok(Self::Anthropic),
            "glm" | "zhipu" | "zai" => Ok(Self::Glm),
            "kimi" | "moonshot" => Ok(Self::Kimi),
            "minimax" => Ok(Self::Minimax),
            other => Err(GenAiError::Config(format!(
                "unsupported provider kind '{other}'"
            ))),
        }
    }
}

/// Top-level application configuration.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct AppConfig {
    /// LLM & embedding provider settings.
    pub provider: ProviderConfig,
    /// Agent runtime settings.
    pub agent: AgentConfig,
    /// RAG pipeline settings.
    pub rag: RagConfig,
    /// HTTP API server settings.
    pub server: ServerConfig,
}

/// Provider configuration and resilience tuning.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProviderConfig {
    /// Selected provider backend.
    pub kind: ProviderKind,
    /// Default chat completion model identifier.
    pub default_model: String,
    /// Default embedding model identifier.
    pub embedding_model: String,
    /// HTTP request timeout in seconds.
    pub timeout_secs: u64,
    /// Maximum retry attempts for transient failures.
    pub max_retries: u32,
    /// Base delay (milliseconds) for exponential backoff.
    pub retry_base_delay_ms: u64,
    /// Optional API key (populated from environment variables, never committed to TOML).
    #[serde(default)]
    pub api_key: Option<String>,
    /// Optional API base URL override.
    #[serde(default)]
    pub base_url: Option<String>,
}

impl Default for ProviderConfig {
    fn default() -> Self {
        Self {
            kind: ProviderKind::Mock,
            default_model: "gpt-4o-mini".to_string(),
            embedding_model: "text-embedding-3-small".to_string(),
            timeout_secs: 60,
            max_retries: 3,
            retry_base_delay_ms: 250,
            api_key: None,
            base_url: None,
        }
    }
}

/// Agent loop execution parameters.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentConfig {
    /// Upper bound on reasoning/tool-calling iterations per turn.
    pub max_iterations: usize,
    /// Default sampling temperature.
    pub default_temperature: f32,
    /// Default max output tokens per completion.
    pub max_tokens: u32,
    /// Default system prompt injected at conversation start.
    pub system_prompt: String,
}

impl Default for AgentConfig {
    fn default() -> Self {
        Self {
            max_iterations: 8,
            default_temperature: 0.2,
            max_tokens: 2048,
            system_prompt: "You are a precise, helpful AI engineering assistant.".to_string(),
        }
    }
}

/// Retrieval-Augmented Generation chunking and retrieval settings.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RagConfig {
    /// Maximum character length per chunk.
    pub chunk_size: usize,
    /// Character overlap between consecutive chunks.
    pub chunk_overlap: usize,
    /// Number of top matching chunks returned during retrieval.
    pub top_k: usize,
    /// Minimum cosine similarity threshold in `[0.0, 1.0]`.
    pub min_score: f32,
}

impl Default for RagConfig {
    fn default() -> Self {
        Self {
            chunk_size: 512,
            chunk_overlap: 64,
            top_k: 4,
            min_score: 0.25,
        }
    }
}

/// HTTP server bind address and request limits.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ServerConfig {
    /// Bind host address.
    pub host: String,
    /// Bind port.
    pub port: u16,
    /// End-to-end request timeout in seconds.
    pub request_timeout_secs: u64,
}

impl Default for ServerConfig {
    fn default() -> Self {
        Self {
            host: "127.0.0.1".to_string(),
            port: 8080,
            request_timeout_secs: 90,
        }
    }
}

impl AppConfig {
    /// Loads configuration from an optional TOML file and applies environment overrides.
    pub fn load(path: Option<&Path>) -> Result<Self> {
        let mut cfg = match path {
            Some(p) if p.exists() => {
                let raw = std::fs::read_to_string(p).map_err(|e| {
                    GenAiError::Config(format!("failed to read {}: {e}", p.display()))
                })?;
                toml::from_str::<Self>(&raw).map_err(|e| {
                    GenAiError::Config(format!("failed to parse {}: {e}", p.display()))
                })?
            }
            _ => Self::default(),
        };

        cfg.apply_env_overrides()?;
        Ok(cfg)
    }

    fn apply_env_overrides(&mut self) -> Result<()> {
        if let Ok(kind) = std::env::var("GENAI_PROVIDER") {
            if kind.trim().eq_ignore_ascii_case("auto") {
                self.auto_detect_provider();
            } else {
                self.provider.kind = kind.parse()?;
            }
        }
        match self.provider.kind {
            ProviderKind::OpenAi => {
                if let Ok(key) = std::env::var("OPENAI_API_KEY") {
                    self.provider.api_key = Some(key);
                }
                if let Ok(url) = std::env::var("OPENAI_BASE_URL") {
                    self.provider.base_url = Some(url);
                }
                if let Ok(model) = std::env::var("OPENAI_MODEL") {
                    self.provider.default_model = model;
                }
                if let Ok(emb) = std::env::var("OPENAI_EMBEDDING_MODEL") {
                    self.provider.embedding_model = emb;
                }
            }
            ProviderKind::Anthropic => {
                if let Ok(key) = std::env::var("ANTHROPIC_API_KEY") {
                    self.provider.api_key = Some(key);
                }
                if let Ok(url) = std::env::var("ANTHROPIC_BASE_URL") {
                    self.provider.base_url = Some(url);
                }
                if let Ok(model) = std::env::var("ANTHROPIC_MODEL") {
                    self.provider.default_model = model;
                }
            }
            ProviderKind::Glm => {
                if let Ok(key) = std::env::var("GLM_API_KEY") {
                    self.provider.api_key = Some(key);
                }
                self.provider.base_url = Some(
                    std::env::var("GLM_BASE_URL")
                        .unwrap_or_else(|_| "https://api.z.ai/api/paas/v4".to_string()),
                );
                self.provider.default_model =
                    std::env::var("GLM_MODEL").unwrap_or_else(|_| "glm-4-flash".to_string());
            }
            ProviderKind::Kimi => {
                if let Ok(key) = std::env::var("KIMI_API_KEY") {
                    self.provider.api_key = Some(key);
                }
                self.provider.base_url = Some(
                    std::env::var("KIMI_BASE_URL")
                        .unwrap_or_else(|_| "https://api.moonshot.cn/v1".to_string()),
                );
                self.provider.default_model =
                    std::env::var("KIMI_MODEL").unwrap_or_else(|_| "kimi-latest".to_string());
            }
            ProviderKind::Minimax => {
                if let Ok(key) = std::env::var("MINIMAX_API_KEY") {
                    self.provider.api_key = Some(key);
                }
                self.provider.base_url = Some(
                    std::env::var("MINIMAX_BASE_URL")
                        .unwrap_or_else(|_| "https://api.minimaxi.chat/v1".to_string()),
                );
                self.provider.default_model = std::env::var("MINIMAX_MODEL")
                    .unwrap_or_else(|_| "MiniMax-Text-01".to_string());
            }
            ProviderKind::Mock => {}
        }

        if let Ok(host) = std::env::var("GENAI_HOST") {
            self.server.host = host;
        }
        if let Ok(port) = std::env::var("GENAI_PORT").or_else(|_| std::env::var("PORT")) {
            self.server.port = port
                .parse()
                .map_err(|e| GenAiError::Config(format!("invalid port '{port}': {e}")))?;
        }

        Ok(())
    }

    fn auto_detect_provider(&mut self) {
        let non_placeholder = |name: &str| {
            std::env::var(name)
                .ok()
                .map(|v| v.trim().to_string())
                .filter(|v| !v.is_empty() && !v.contains("your-"))
        };

        if non_placeholder("OPENAI_API_KEY").is_some() {
            self.provider.kind = ProviderKind::OpenAi;
        } else if non_placeholder("ANTHROPIC_API_KEY").is_some() {
            self.provider.kind = ProviderKind::Anthropic;
        } else if non_placeholder("GLM_API_KEY").is_some() {
            self.provider.kind = ProviderKind::Glm;
        } else if non_placeholder("KIMI_API_KEY").is_some() {
            self.provider.kind = ProviderKind::Kimi;
        } else if non_placeholder("MINIMAX_API_KEY").is_some() {
            self.provider.kind = ProviderKind::Minimax;
        } else {
            self.provider.kind = ProviderKind::Mock;
        }
    }
}
