//! Vector store trait and thread-safe in-memory cosine similarity index.

use std::collections::HashMap;
use std::sync::RwLock;

use async_trait::async_trait;
use genai_core::{EmbeddingVector, GenAiError, Result};
use serde::{Deserialize, Serialize};
use serde_json::Value;

/// Stored document segment paired with its dense embedding vector and metadata.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DocumentChunk {
    /// Unique chunk identifier.
    pub id: String,
    /// Source document identifier (file path, URL, or doc ID).
    pub source_id: String,
    /// Plain-text content of the chunk.
    pub content: String,
    /// Dense embedding vector.
    pub embedding: EmbeddingVector,
    /// Arbitrary JSON metadata for filtering or attribution.
    #[serde(default)]
    pub metadata: Value,
}

/// Ranked similarity match returned from a vector search.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SearchHit {
    /// Unique chunk identifier.
    pub id: String,
    /// Source document identifier.
    pub source_id: String,
    /// Matched chunk text.
    pub content: String,
    /// Cosine similarity score in `[-1.0, 1.0]`.
    pub score: f32,
    /// Associated metadata.
    pub metadata: Value,
}

/// Storage backend for indexing and querying dense embeddings.
#[async_trait]
pub trait VectorStore: Send + Sync {
    /// Inserts or updates a batch of chunks.
    async fn upsert(&self, chunks: Vec<DocumentChunk>) -> Result<()>;

    /// Searches for the `top_k` closest chunks above `min_score`.
    async fn search(&self, query: &[f32], top_k: usize, min_score: f32) -> Result<Vec<SearchHit>>;

    /// Returns the total number of stored chunks.
    async fn count(&self) -> Result<usize>;
}

/// Thread-safe in-memory vector store suitable for local workflows, prototypes, and tests.
#[derive(Default)]
pub struct InMemoryVectorStore {
    chunks: RwLock<HashMap<String, DocumentChunk>>,
}

impl InMemoryVectorStore {
    /// Creates an empty in-memory vector store.
    pub fn new() -> Self {
        Self::default()
    }
}

#[async_trait]
impl VectorStore for InMemoryVectorStore {
    async fn upsert(&self, chunks: Vec<DocumentChunk>) -> Result<()> {
        let mut guard = self
            .chunks
            .write()
            .map_err(|_| GenAiError::Rag("vector store lock poisoned".into()))?;
        for chunk in chunks {
            guard.insert(chunk.id.clone(), chunk);
        }
        Ok(())
    }

    async fn search(&self, query: &[f32], top_k: usize, min_score: f32) -> Result<Vec<SearchHit>> {
        let guard = self
            .chunks
            .read()
            .map_err(|_| GenAiError::Rag("vector store lock poisoned".into()))?;

        let mut hits: Vec<SearchHit> = guard
            .values()
            .filter_map(|chunk| {
                let score = cosine_similarity(query, &chunk.embedding);
                (score >= min_score).then(|| SearchHit {
                    id: chunk.id.clone(),
                    source_id: chunk.source_id.clone(),
                    content: chunk.content.clone(),
                    score,
                    metadata: chunk.metadata.clone(),
                })
            })
            .collect();

        hits.sort_by(|a, b| b.score.total_cmp(&a.score));
        hits.truncate(top_k);
        Ok(hits)
    }

    async fn count(&self) -> Result<usize> {
        let guard = self
            .chunks
            .read()
            .map_err(|_| GenAiError::Rag("vector store lock poisoned".into()))?;
        Ok(guard.len())
    }
}

fn cosine_similarity(a: &[f32], b: &[f32]) -> f32 {
    if a.len() != b.len() || a.is_empty() {
        return 0.0;
    }
    let mut dot = 0.0_f32;
    let mut norm_a = 0.0_f32;
    let mut norm_b = 0.0_f32;
    for (x, y) in a.iter().zip(b.iter()) {
        dot += x * y;
        norm_a += x * x;
        norm_b += y * y;
    }
    let denom = norm_a.sqrt() * norm_b.sqrt();
    if denom == 0.0 {
        0.0
    } else {
        dot / denom
    }
}
