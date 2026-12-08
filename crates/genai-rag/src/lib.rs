//! Retrieval-Augmented Generation (RAG) building blocks: chunking, vector stores, and pipelines.

pub mod chunker;
pub mod pipeline;
pub mod store;

pub use chunker::TextChunker;
pub use pipeline::{RagAnswer, RagPipeline};
pub use store::{DocumentChunk, InMemoryVectorStore, SearchHit, VectorStore};
