AI Research Assistant

AI Research Assistant is a Next.js + TypeScript + Tailwind CSS research cockpit that helps you find, inspect, and remember research papers. It combines local retrieval, optional online sources, repository auditing, and a lightweight vector memory to support iterative literature review.

## What it does

- Prompt or speak a research need and get ranked paper candidates.
  -- Pulls from OpenAlex.
- Audits GitHub repositories for code freshness and npm package age when a repo is available.
  -- Persists searches, starred papers, and notes in a local file-backed vector memory store (SQLite by default).
- Supports OpenRouter or Ollama summaries when configured, with a local fallback when they are not.

## Structure

- [src/app/page.tsx](src/app/page.tsx): home page entry point.
- [src/components/paper-search-dashboard.tsx](src/components/paper-search-dashboard.tsx): the full dashboard UI with sidebar navigation and the step-by-step search flow.
- [src/app/api/search/route.ts](src/app/api/search/route.ts): search API that combines local ranking, OpenAlex, and memory persistence.
- [src/app/api/memory/route.ts](src/app/api/memory/route.ts): memory API for loading snapshots, saving notes, and starring papers.
- [src/lib/paper-search.ts](src/lib/paper-search.ts): retrieval, ranking, code audit, and provider-summary logic.
  -- [src/lib/vector-memory.ts](src/lib/vector-memory.ts): local vector store implementation backed by `data/vector-memory.sqlite`.
- [src/lib/paper-types.ts](src/lib/paper-types.ts): shared types for papers, memory, and API responses.

## Local setup

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to use the app.

## Agent documentation

See a detailed explainer: [AI Agent — How it works](docs/AI_AGENT.md)

## Quickstart

1. Install dependencies and start the dev server:

```bash
npm install
npm run dev
```

2. (Optional) Set an OpenRouter API key for hosted summaries in your environment or use the built-in UI to generate an ephemeral token during a session. To persist a key server-side for your deployment, set `KEY_ADMIN_SECRET` and call the admin `/api/keys` endpoint.

3. Open the app at [http://localhost:3000](http://localhost:3000) and run a search from the dashboard.


## How the system works

The diagram below describes the main runtime components and request flow.

```
User in browser
	|
	v
Next.js dashboard
	|
	+--> /api/search ------------------------------+
	|                                              |
	|                                              v
	|                                   research pipeline
	|                                              |
	|                +-----------------------------+----------------------------+
	|                |                             |                            |
	|                v                             v                            v
	|          local corpus                 OpenAlex (optional)          repo audit + code checks
	|                                                                               |
	|                                                                               v
	|                                                                        GitHub / npm
	|
	+--> /api/memory ------------------------------+
								     |
								     v
							  SQLite vector memory
								     |
								     v
							recent searches / stars / notes
	|
	+--> provider brain (optional)
		   |
		   +--> OpenRouter
		   +--> Ollama
		   +--> local fallback

Results stream back to the dashboard as traces, leads, and ranked papers.
```

## Configuration surfaced in the UI

The search screen shows the active provider (`local`, `openrouter`, or `ollama`), whether online sources are enabled, the selected OpenRouter model (if set), and a masked version of the API key when present. To configure providers, set environment variables in a `.env` file or through your deployment environment.

## Optional provider settings

For hosted summaries, set:

```bash
OPENROUTER_API_KEY=...
OPENROUTER_MODEL=meta-llama/llama-3.1-8b-instruct:free
OPENROUTER_SITE_URL=http://localhost:3000
OPENROUTER_APP_NAME=AI Research Assistant
```

For local summaries through Ollama, set:

```bash
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=llama3.1
```

The Settings screen also includes a local-brain picker with predefined download pages and a machine-aware recommendation. It suggests a smaller or larger Ollama model based on detected CPU and memory, while still letting you choose a different model or paste a custom one.

## Notes

- The vector memory is file-backed for simplicity. For production multi-user durability, swap it to a hosted database or persistent volume.
- `npm run lint` and `npm run build` should both pass before deployment.

