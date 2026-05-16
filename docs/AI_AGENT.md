# AI Agent — How it works

This document explains the architecture, data flow, important components, and configuration for the AI research agent implemented in this repository.

## Overview

- Purpose: orchestrate research queries, combine local memory, repository audits, and web retrievals, then synthesize a concise answer using a chosen provider (local, Ollama, or OpenRouter).
- Key capabilities: incremental streaming traces, memory persistence, repository/package auditing, and compact UI presentation.

## High-level architecture

ASCII flow:

User UI (search) --> POST /api/search --> research-agent
| |
|<-- NDJSON stream (ResearchStreamEvent) -
v
Dashboard UI (src/components/paper-search-dashboard.tsx)

Inside the agent (src/lib/research-agent.ts):

- Planner: decomposes the query and decides actions.
- Retriever: finds relevant documents from vector memory and web sources.
- Memory: reads/writes to the local SQLite vector memory (data/vector-memory.sqlite) via `src/lib/vector-memory.ts`.
- Auditors/Tools: repository and package inspectors (see `src/lib/research-tools.ts`).
- Verifier: checks facts and source timestamps.
- Synthesizer: calls the provider brain (OpenRouter, Ollama, or local fallback) to produce the final summary.

## Important files and endpoints

- Agent orchestrator: [src/lib/research-agent.ts](src/lib/research-agent.ts)
- Shared types and event shapes: [src/lib/paper-types.ts](src/lib/paper-types.ts)
- Research helper tools (web search, repo audit): [src/lib/research-tools.ts](src/lib/research-tools.ts)
- Vector memory interface: [src/lib/vector-memory.ts](src/lib/research-tools.ts)
- Streaming search API: [src/app/api/search/route.ts](src/app/api/search/route.ts)
- Memory API: [src/app/api/memory/route.ts](src/app/api/memory/route.ts)
- Dashboard UI and consumer of the stream: [src/components/paper-search-dashboard.tsx](src/components/paper-search-dashboard.tsx)

## Streaming model: ResearchStreamEvent

The agent emits events as NDJSON over the `/api/search` route. Each event follows the `ResearchStreamEvent` shape (see `src/lib/paper-types.ts`) and may represent:

- trace steps (planning, retrieval, auditing),
- partial summaries from the model,
- final paper results and metadata.

Example event (simplified):

```json
{
  "type": "trace",
  "phase": "retriever",
  "message": "Found 3 candidates in memory",
  "meta": { "ids": ["mem:123", "mem:456"] }
}
```

Consumers (the dashboard) read the NDJSON stream, append trace entries, and render compact cards. The UI requests the modal details only when the user opens a result.

## Memory and vector store

- Storage: `data/vector-memory.sqlite` (SQLite file). The `src/lib/vector-memory.ts` module contains functions to upsert, query, and snapshot memory records.
- Memory elements: short embeddings + metadata for retrieved items, plus user-saved notes and starred items.
- API: `POST /api/memory` and related routes implement save/load/star operations (see [src/app/api/memory/route.ts](src/app/api/memory/route.ts)).

## Provider/backends (The "brain")

- Supported providers:
  - `local`: fallback when no hosted provider available. In the current implementation it may return null and trigger a fallback synthesizer.
  - `ollama`: local Ollama server. The agent sends chat-like requests to the configured Ollama base URL.
  - `openrouter`: hosted OpenRouter (requires an API key).
- Configuration: provider keys and endpoints are configured in the dashboard settings and environment variables where needed (see UI settings in [src/components/paper-search-dashboard.tsx](src/components/paper-search-dashboard.tsx)).

## Prompting and templates

- The agent builds prompts using helper functions in `src/lib/research-agent.ts` (for example `createSummaryPrompt`). Prompts contain:
  - the original user query,
  - retrieved memory snippets and source attributions,
  - repo/package audit summaries (humanized age labels),
  - instructions about verbosity and required output format.

Example (pseudo) prompt snippet:

```
Using the following evidence, write a concise summary and recommended next steps.
Query: "improve transformer pretraining"
Evidence:
- Paper: ...
- Repo audit: package X last updated 2 years ago
Instructions: Keep answer short; include 3 bullet next steps.
```

## Trace semantics and UI behavior

- Traces are emitted with phases such as `plan`, `retrieve`, `audit`, `synthesize`, and `done`.
- UI behavior: traces are collapsed by default; users expand traces per-item to see model thoughts and evidence. The dashboard only opens the detail modal on explicit user action.

## Extending or modifying the agent

- Add a new provider: implement a branch in `callBrainModel` inside [src/lib/research-agent.ts](src/lib/research-agent.ts) and add a UI option in [src/components/paper-search-dashboard.tsx](src/components/paper-search-dashboard.tsx).
- Add a new retrieval source: extend `src/lib/research-tools.ts` with a function that returns candidates, and wire it into the agent's retriever pipeline.
- Tuning prompts: edit the `createSummaryPrompt` helper and adjust chunking or temperature in provider call code.

## Troubleshooting

- If the UI hangs while streaming: check server logs and ensure `/api/search` returns NDJSON chunks; inspect browser network tab for streaming responses.
- If memory operations fail: confirm `data/vector-memory.sqlite` file exists and the service has write permissions.
- Provider errors: validate keys/URLs in settings. For Ollama, ensure the local Ollama server is reachable from the browser environment.

## Example trace (realistic, abbreviated)

```json
[
  { "type": "trace", "phase": "plan", "message": "Break query into 2 subtasks" },
  { "type": "trace", "phase": "retrieve", "message": "Loaded 4 memory hits", "meta": { "hits": 4 } },
  { "type": "trace", "phase": "audit", "message": "Repository alpha: last commit 18 months ago" },
  { "type": "summary", "content": "Short summary text...", "meta": { "provider": "ollama", "model": "gpt-4o-mini" } }
]
```

## Where to look next in the codebase

- Orchestrator and prompt logic: [src/lib/research-agent.ts](src/lib/research-agent.ts)
- Types and stream contract: [src/lib/paper-types.ts](src/lib/paper-types.ts)
- UI consumer and settings: [src/components/paper-search-dashboard.tsx](src/components/paper-search-dashboard.tsx)
- Vector memory persistence: [src/lib/vector-memory.ts](src/lib/vector-memory.ts)
- Streaming API entry point: [src/app/api/search/route.ts](src/app/api/search/route.ts)

---

If you'd like, I can also:

- add this file to the README as a cross-link,
- produce a quickstart with run commands, or
- implement the Memory tab UI interactions to sync with the `memory` API.
