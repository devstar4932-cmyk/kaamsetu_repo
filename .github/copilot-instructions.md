# KaamSetu AI Agent & Skill Directory

This repository includes official Google Gemini skills from [`google-gemini/gemini-skills`](https://github.com/google-gemini/gemini-skills) alongside KaamSetu-specific domain skills and agents to maximize result quality while minimizing Gemini API token usage.

## Installed Skills (`.github/skills/`)

### Official `google-gemini/gemini-skills`
- `.github/skills/gemini-api-dev/SKILL.md` — Modern `@google/genai` & Interactions API (`ai.interactions.create`), current model selection (`gemini-helium`, `gemini-4-neon`, `gemini-3.8-flash-lite-tts`, `gemini-decision-2`), `thinking_level`, structured JSON, and grounding.
- `.github/skills/gemini-live-api-dev/SKILL.md` — Real-time bidirectional voice streaming (`gemini-4-live` / Live API), WebSocket bridging, VAD, and transcription.
- `.github/skills/gemini-embeddings-rag/SKILL.md` — `gemini-embedding-2` / `gemini-embedding-001` embeddings, Matryoshka dimensions, and File Search RAG.
- `.github/skills/gemini-api-cli/SKILL.md` — Shell/CLI Gemini invocations for automation and CI scripts.

### KaamSetu Domain Skills
- `.github/skills/vector-db-zero-token/SKILL.md` — Zero-token 256-dim semantic Vector DB in Firestore (`/scheme_vectors`) that answers routine Q&A and semantic search without calling Gemini API, plus ~90-token compact RAG fallback.
- `.github/skills/scheme-delta-sync/SKILL.md` — Token-saving ID-only delta prompting (~99% input token savings), two-tier `low`/`minimal` thinking levels, and zero-PII enforcement for nightly `00:00 IST` scheme sync.
- `.github/skills/firestore-catalog-ops/SKILL.md` — Cloud Firestore DB-only read limits, chunked batch commits (`<= 20`), `sync_meta/catalog` sentinel guard, and `firestore.rules` validation bounds.

## Agents (`.github/agents/`)
- `.github/agents/scheme-scout-agent.md` — Grounded `.gov.in` delta discovery (`gemini-helium`, `thinking_level: low`).
- `.github/agents/scheme-verifier-agent.md` — Compact JSON schema normalizer & PII stripper (`gemini-helium`, `thinking_level: minimal`).
- `.github/agents/live-voice-agent.md` — 22-language real-time voice bridge & audio pipeline guide.

## Refreshing Official Gemini Skills
```bash
npx skills add google-gemini/gemini-skills
```
