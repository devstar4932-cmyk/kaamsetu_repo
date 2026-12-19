---
name: scheme-delta-sync
description: Token-optimized Gemini discovery and schema normalization rules for KaamSetu's daily midnight IST Indian government scheme catalog sync, layered on top of google-gemini/gemini-skills.
---

# Scheme Delta Sync Skill (Token-Optimized)

Use this skill together with the official Google Gemini skills installed in `.github/skills/`:
- `.github/skills/gemini-api-dev/SKILL.md` (Interactions API, current models, `thinking_level`, structured JSON)
- `.github/skills/gemini-embeddings-rag/SKILL.md` (`gemini-embedding-2` semantic dedup when catalog grows > 250 schemes)
- `.github/skills/firestore-catalog-ops/SKILL.md` (Firestore write guards & schema limits)

## Core Token-Saving Rules

1. **ID-Only Delta Prompting (~99% Input Token Savings)**
   - NEVER pass full scheme JSON objects into Gemini prompts.
   - Pass ONLY a deduplicated, comma-separated list of existing lowercase slugs (e.g., `pm_kisan,ayushman_bharat,ladki_bahin_mh`).
   - 43–200 slugs consume ~250–900 tokens instead of 40,000+ tokens of full JSON.

2. **Two-Tier Thinking Budget (`gemini-helium`)**
   - Always use `gemini-helium` via `ai.interactions.create()` with `store: false` (never legacy `generateContent` or deprecated `gemini-2.0-*` / `gemini-1.5-*` models).
   - **Stage 1 (`scheme-scout-agent`)**: `thinking_level: "low"` + `tools: [{ type: "google_search" }]` for fast grounded search across `.gov.in` / `.nic.in` / `myscheme.gov.in`.
   - **Stage 2 (`scheme-verifier-agent`)**: `thinking_level: "minimal"` + `response_format: { type: "text", mime_type: "application/json", schema }` for near-zero thinking overhead during mechanical JSON normalization.

3. **Bounded Batch Cap & Input Truncation**
   - Cap each nightly discovery run to `maxNew <= 3` schemes.
   - Truncate raw grounded notes to `<= 4500` characters before passing them to Stage 2.
   - Report `usage.total_tokens` from both interactions so nightly GitHub Actions logs verify low token spend.

4. **Zero-PII Enforcement**
   - Never ask for or embed Aadhaar numbers, PAN numbers, bank account numbers, IFSC codes, phone numbers, or OTPs in sample documents or questions.
   - Every scheme must link to an official `.gov.in` / `.nic.in` portal (fallback: `https://www.myscheme.gov.in`).
