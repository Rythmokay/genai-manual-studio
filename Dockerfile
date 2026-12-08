# Multi-stage production Dockerfile for Rust genai-server (Render / Cloud Run / Fly.io)
FROM rust:1-slim-bookworm AS builder

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends pkg-config libssl-dev \
    && rm -rf /var/lib/apt/lists/*

COPY Cargo.toml ./
COPY crates ./crates
COPY config ./config

RUN cargo build --release -p genai-cli

FROM debian:bookworm-slim AS runtime

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY --from=builder /app/target/release/genai-cli /usr/local/bin/genai-cli
COPY config ./config

ENV GENAI_HOST=0.0.0.0
ENV GENAI_PORT=8080
ENV RUST_LOG=info,genai_server=info

EXPOSE 8080

CMD ["genai-cli", "serve"]
