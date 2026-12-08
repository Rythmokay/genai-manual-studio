# GenAI Product Manual Studio (Rust + Next.js + Drizzle ORM)

A full-stack Generative AI product manual studio combining a modular **Rust** LLM/RAG/Agent inference backend with a minimalist **Next.js 15** feature-based frontend, **Drizzle ORM** persistence (`libSQL` / SQLite), **Google Fonts** integration, automatic **Sobel line-art** image conversion, **version control**, and vector exports (**PDF**, **Curve PDF**, **Corel `.svg`**, **`.eps`**).

## Repository Structure

```text
.
├── Cargo.toml                  # Rust workspace manifest
├── Dockerfile                  # Multi-stage production build for genai-server
├── render.yaml                 # Render Blueprint for Rust backend
├── config/default.toml         # Backend configuration
├── .env.example                # Backend environment template
├── crates/                     # Rust workspace crates
│   ├── genai-core              # Traits, domain types, config, errors
│   ├── genai-providers         # GLM, OpenAI, Anthropic, Kimi, MiniMax, Mock adapters
│   ├── genai-rag               # Chunking, vector store, RAG pipeline
│   ├── genai-agent             # Tool-calling agent loop
│   ├── genai-server            # Axum HTTP/SSE inference API
│   └── genai-cli               # CLI entrypoint (`serve`, `chat`, `agent`, `rag`)
└── frontend/                   # Next.js 15 App Router frontend
    ├── vercel.json             # Vercel deployment configuration
    ├── drizzle.config.ts       # Drizzle ORM / Turso / SQLite configuration
    ├── .env.example            # Frontend environment template
    └── src/
        ├── db/                 # Drizzle schema (`users`, `login_attempts`, `manuals`, `manual_revisions`, `chat_messages`) & seed
        ├── app/                # App Router pages & authenticated API routes
        ├── features/           # Feature modules (`auth`, `manual`, `studio`)
        └── shared/             # Shared UI primitives (`FontPicker`, `SelectMenu`, helpers)
```

## Run Locally (Zero External DB Required)

1. **Configure Backend (`.env`):**
   ```bash
   cp .env.example .env
   # Add your GLM_API_KEY (or set GENAI_PROVIDER=mock for offline dev)
   cargo run -p genai-cli -- serve
   ```

2. **Initialize Database Schema & Run Frontend (`frontend/`):**
   ```bash
   cd frontend
   cp .env.example .env.local
   npm install
   npm run db:push
   npm run dev
   ```

3. **Open `http://localhost:3000`** and sign in with `rythmjagga@gmail.com` / `kira@511`.

## Quality Assurance & Tests

```bash
# Rust checks & tests
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace

# Frontend checks & tests
cd frontend
npm run typecheck
npm run lint
npm test
npm run build
```

## Free Deployment (Render + Vercel)

### 1. Deploy Rust Backend to Render (Free Tier)
```bash
brew install render
render login
render blueprint launch   # Uses render.yaml + Dockerfile
# Set GLM_API_KEY in the Render dashboard environment settings
```

### 2. Deploy Next.js Frontend to Vercel (Hobby Tier)
```bash
cd frontend
npx vercel login
npx vercel --prod
# Set env vars in Vercel:
#   AUTH_SECRET=<32+ char random secret>
#   GENAI_API_URL=https://<your-render-service>.onrender.com
#   DATABASE_URL=libsql://<your-turso-db>.turso.io   (optional for persistent cloud DB)
#   DATABASE_AUTH_TOKEN=<turso-token>
```
