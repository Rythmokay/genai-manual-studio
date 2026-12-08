.PHONY: fmt fmt-check lint check test doc run-cli run-server

fmt:
	cargo fmt --all

fmt-check:
	cargo fmt --all -- --check

lint:
	cargo clippy --workspace --all-targets -- -D warnings

check:
	cargo check --workspace --all-targets

test:
	cargo test --workspace

doc:
	cargo doc --workspace --no-deps

run-cli:
	cargo run -p genai-cli -- chat --prompt "Hello from Rust GenAI!"

run-server:
	cargo run -p genai-cli -- serve
