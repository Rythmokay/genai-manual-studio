//! End-to-end Retrieval-Augmented Generation (RAG) ingestion and query pipeline.

use std::collections::HashMap;
use std::sync::Arc;

use genai_core::{
    CompletionRequest, EmbeddingProvider, EmbeddingRequest, GenAiError, LlmProvider, Message,
    PromptTemplate, RagConfig, Result,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tracing::debug;
use uuid::Uuid;

use crate::chunker::TextChunker;
use crate::store::{DocumentChunk, SearchHit, VectorStore};

const DEFAULT_RAG_TEMPLATE: &str = "\
Answer the question using ONLY the context below. If the context does not contain the answer, say so clearly.

Context:
{{context}}

Question: {{question}}";

/// Grounded answer returned by [`RagPipeline::query`].
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RagAnswer {
    /// Model-generated answer grounded in retrieved context.
    pub answer: String,
    /// Source chunks retrieved from the vector store.
    pub citations: Vec<SearchHit>,
}

/// Orchestrates document chunking, embedding, indexing, retrieval, and grounded generation.
pub struct RagPipeline {
    llm: Arc<dyn LlmProvider>,
    embedder: Arc<dyn EmbeddingProvider>,
    store: Arc<dyn VectorStore>,
    chunker: TextChunker,
    config: RagConfig,
    prompt_template: PromptTemplate,
}

impl RagPipeline {
    /// Creates a new RAG pipeline with the supplied provider, embedder, and vector store.
    pub fn new(
        llm: Arc<dyn LlmProvider>,
        embedder: Arc<dyn EmbeddingProvider>,
        store: Arc<dyn VectorStore>,
        config: RagConfig,
    ) -> Result<Self> {
        let chunker = TextChunker::new(config.chunk_size, config.chunk_overlap)?;
        Ok(Self {
            llm,
            embedder,
            store,
            chunker,
            config,
            prompt_template: PromptTemplate::new(DEFAULT_RAG_TEMPLATE),
        })
    }

    /// Chunks, embeds, and indexes a document into the vector store.
    ///
    /// Returns the number of chunks indexed.
    pub async fn ingest(
        &self,
        source_id: impl Into<String>,
        text: &str,
        metadata: Value,
    ) -> Result<usize> {
        let source_id = source_id.into();
        let pieces = self.chunker.split(text);
        if pieces.is_empty() {
            return Err(GenAiError::InvalidInput(
                "document produced zero chunks".to_string(),
            ));
        }

        let emb_resp = self
            .embedder
            .embed(EmbeddingRequest::new(pieces.clone()))
            .await?;
        if emb_resp.embeddings.len() != pieces.len() {
            return Err(GenAiError::Rag(
                "embedding count mismatch during document ingestion".to_string(),
            ));
        }

        let chunks: Vec<DocumentChunk> = pieces
            .into_iter()
            .zip(emb_resp.embeddings)
            .map(|(content, embedding)| DocumentChunk {
                id: Uuid::new_v4().to_string(),
                source_id: source_id.clone(),
                content,
                embedding,
                metadata: metadata.clone(),
            })
            .collect();

        let count = chunks.len();
        self.store.upsert(chunks).await?;
        debug!(
            source_id,
            chunks = count,
            "ingested document into RAG store"
        );
        Ok(count)
    }

    /// Retrieves relevant chunks and synthesizes a grounded answer.
    pub async fn query(&self, question: &str) -> Result<RagAnswer> {
        if question.trim().is_empty() {
            return Err(GenAiError::InvalidInput(
                "question cannot be empty".to_string(),
            ));
        }

        let emb_resp = self
            .embedder
            .embed(EmbeddingRequest::new(vec![question.to_string()]))
            .await?;
        let query_vec = emb_resp
            .embeddings
            .into_iter()
            .next()
            .ok_or_else(|| GenAiError::Rag("missing query embedding".to_string()))?;

        let hits = self
            .store
            .search(&query_vec, self.config.top_k, self.config.min_score)
            .await?;
        let context = if hits.is_empty() {
            "(no relevant context found)".to_string()
        } else {
            hits.iter()
                .enumerate()
                .map(|(i, h)| format!("[{}] ({}): {}", i + 1, h.source_id, h.content))
                .collect::<Vec<_>>()
                .join("\n\n")
        };

        let prompt = self.prompt_template.render(&HashMap::from([
            ("context", context.as_str()),
            ("question", question),
        ]))?;

        let resp = self
            .llm
            .complete(
                CompletionRequest::new(vec![
                    Message::system("You are a factual assistant grounded in retrieved documents."),
                    Message::user(prompt),
                ])
                .with_temperature(0.0),
            )
            .await?;

        Ok(RagAnswer {
            answer: resp.message.content,
            citations: hits,
        })
    }
}

#[cfg(test)]
mod tests {
    use genai_providers::MockProvider;
    use serde_json::json;

    use super::*;
    use crate::store::InMemoryVectorStore;

    #[tokio::test]
    async fn ingest_and_query_roundtrip() {
        let mock = Arc::new(MockProvider::default());
        let store = Arc::new(InMemoryVectorStore::new());
        let pipeline = RagPipeline::new(
            mock.clone(),
            mock,
            store,
            RagConfig {
                chunk_size: 200,
                chunk_overlap: 20,
                top_k: 2,
                min_score: 0.1,
            },
        )
        .expect("pipeline");

        let indexed = pipeline
            .ingest(
                "rust-guide.md",
                "Rust achieves memory safety without garbage collection via ownership and borrowing.",
                json!({"topic": "rust"}),
            )
            .await
            .expect("ingest");
        assert_eq!(indexed, 1);

        let result = pipeline
            .query("How does Rust achieve memory safety?")
            .await
            .expect("query");
        assert!(!result.citations.is_empty());
        assert_eq!(result.citations[0].source_id, "rust-guide.md");
    }
}
