---
name: vector-db-zero-token
description: Zero-token local 256-dim semantic Vector DB persisted in Cloud Firestore (/scheme_vectors) to answer routine scheme queries without calling Gemini API, plus minimal-context RAG fallback.
---

# Zero-Token Vector DB Skill

Use this skill to minimize Gemini API token consumption across KaamSetu's search, Q&A, chat, and midnight sync workflows.

## Architecture

1. **Zero-Token Indexing (`local-tfidf-256`)**
   - Compute deterministic 256-dimensional L2-normalized semantic vectors locally using FNV-1a signed feature hashing over word unigrams, Indian welfare domain synonyms (`farmer↔kisan`, `house↔awas`, `women↔mahila/ladki`, `health↔ayushman`, etc.), word bigrams, and 3-grams.
   - **0 Gemini API tokens** are required to build or refresh the entire Vector DB.
   - Persist compact vectors and `<= 680`-char `compactChunk` summaries in Cloud Firestore `/scheme_vectors/{schemeId}` guarded by `contentHash` so unchanged schemes are never rewritten.

2. **Vector-DB-First Q&A & Search (Bypass Gemini API)**
   - `/api/vectors/search` and client-side `searchSchemesByVector()` run instant cosine similarity (`< 1ms`, **0 tokens**).
   - `/api/voice-ask` and `/api/chat` query `KaamSetuVectorDb.resolveQuestion()` FIRST.
   - Routine factual questions (required documents, eligibility checks, benefits, official `.gov.in` portals, scheme matching) return directly from the Vector DB with **0 Gemini API calls** (`source: "vector-db"`, `tokensUsed: 0`).

3. **Minimal-Context RAG Fallback**
   - Only when Gemini IS required (regional Indian language replies like Hindi/Marathi/Tamil or complex personal disputes), inject ONLY the top-1/top-2 `compactChunk` (~90 tokens) into `gemini-helium` with `thinking_level: "minimal"`.

4. **Semantic Duplicate Filtering & Optional `gemini-embedding-2`**
   - Nightly sync checks `findNearDuplicate(candidate, 0.86)` against the Vector DB before writing new schemes (0 extra tokens).
   - Optional `POST /api/vectors/build` with `{ mode: "gemini" }` uses `gemini-embedding-2` (`outputDimensionality: 768`, per `.github/skills/gemini-embeddings-rag/SKILL.md`) strictly for uncached schemes.
