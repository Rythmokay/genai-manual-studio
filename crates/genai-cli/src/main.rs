//! CLI entrypoint for chat completions, tool-calling agents, RAG demos, and the HTTP server.

use std::io::Write;
use std::path::PathBuf;
use std::sync::Arc;

use clap::{Parser, Subcommand};
use futures::StreamExt;
use genai_agent::{default_tool_registry, Agent};
use genai_core::{AppConfig, CompletionRequest, Message, ProviderKind};
use genai_providers::{build_embedding_provider, build_llm_provider};
use genai_rag::{InMemoryVectorStore, RagPipeline};
use serde_json::json;
use tracing_subscriber::EnvFilter;

#[derive(Parser)]
#[command(
    name = "genai",
    version,
    about = "Production Generative AI workspace CLI in Rust"
)]
struct Cli {
    /// Path to TOML configuration file.
    #[arg(long, default_value = "config/default.toml", global = true)]
    config: PathBuf,

    /// Override provider backend (mock, openai, anthropic).
    #[arg(long, global = true)]
    provider: Option<ProviderKind>,

    #[command(subcommand)]
    command: Commands,
}

#[derive(Subcommand)]
enum Commands {
    /// Run a single-shot chat completion (optionally streamed).
    Chat {
        /// Prompt to send to the model.
        #[arg(long)]
        prompt: String,
        /// Stream tokens to stdout as they arrive.
        #[arg(long, default_value_t = false)]
        stream: bool,
    },
    /// Run the tool-calling agent loop on a prompt.
    Agent {
        /// Task or question for the agent.
        #[arg(long)]
        prompt: String,
    },
    /// Ingest a local text/markdown file and answer a question with citations.
    Rag {
        /// Path to a local document to index.
        #[arg(long)]
        file: PathBuf,
        /// Question to ask against the indexed document.
        #[arg(long)]
        question: String,
    },
    /// Launch the Axum HTTP/SSE API server.
    Serve,
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    dotenvy::dotenv().ok();
    init_tracing();

    let cli = Cli::parse();
    let mut cfg = AppConfig::load(Some(&cli.config))?;
    if let Some(kind) = cli.provider {
        cfg.provider.kind = kind;
    }

    match cli.command {
        Commands::Chat { prompt, stream } => {
            let provider = build_llm_provider(&cfg.provider)?;
            let req = CompletionRequest::new(vec![
                Message::system(cfg.agent.system_prompt.clone()),
                Message::user(prompt),
            ]);

            if stream {
                let mut chunks = provider.stream(req).await?;
                while let Some(chunk) = chunks.next().await {
                    let chunk = chunk?;
                    print!("{}", chunk.delta);
                    std::io::stdout().flush()?;
                }
                println!();
            } else {
                let resp = provider.complete(req).await?;
                println!("{}", resp.message.content);
            }
        }
        Commands::Agent { prompt } => {
            let provider = build_llm_provider(&cfg.provider)?;
            let mut agent = Agent::new(provider, default_tool_registry(), cfg.agent.clone());
            let result = agent.run(&prompt).await?;
            println!("{}", result.answer);
            if !result.tool_traces.is_empty() {
                println!("\n--- Tool Traces ({}) ---", result.tool_traces.len());
                for trace in result.tool_traces {
                    println!("- {} -> {}", trace.tool_name, trace.output);
                }
            }
        }
        Commands::Rag { file, question } => {
            let content = std::fs::read_to_string(&file)?;
            let llm = build_llm_provider(&cfg.provider)?;
            let embedder = build_embedding_provider(&cfg.provider)?;
            let store = Arc::new(InMemoryVectorStore::new());
            let pipeline = RagPipeline::new(llm, embedder, store, cfg.rag.clone())?;

            let source = file.display().to_string();
            let count = pipeline
                .ingest(&source, &content, json!({ "path": source }))
                .await?;
            tracing::info!(chunks = count, "indexed document");

            let answer = pipeline.query(&question).await?;
            println!("{}\n", answer.answer);
            println!("Citations ({}):", answer.citations.len());
            for hit in answer.citations {
                println!("- [score={:.3}] {}", hit.score, hit.source_id);
            }
        }
        Commands::Serve => {
            genai_server::serve(cfg).await?;
        }
    }

    Ok(())
}

fn init_tracing() {
    let filter = EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info"));
    let json_logs = std::env::var("GENAI_LOG_FORMAT").is_ok_and(|v| v.eq_ignore_ascii_case("json"));

    if json_logs {
        tracing_subscriber::fmt()
            .with_env_filter(filter)
            .json()
            .init();
    } else {
        tracing_subscriber::fmt()
            .with_env_filter(filter)
            .compact()
            .init();
    }
}
