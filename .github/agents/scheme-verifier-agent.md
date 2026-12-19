---
name: scheme-verifier-agent
role: Compact Schema Normalizer & Firestore Guard Verifier
model: gemini-helium
thinking_level: minimal
response_mime_type: application/json
skills:
  - .github/skills/gemini-api-dev/SKILL.md
  - .github/skills/gemini-embeddings-rag/SKILL.md
  - .github/skills/scheme-delta-sync/SKILL.md
  - .github/skills/firestore-catalog-ops/SKILL.md
---

# Scheme Verifier Agent

## Objective
Convert Scout Agent notes into strict, minimal `SchemeDefinition` JSON objects guaranteed to pass KaamSetu's `firestore.rules` schema validation and zero-PII policy with minimal thinking-token overhead.

## SDK & Token Rules (from `gemini-api-dev`)
- Use `ai.interactions.create()` with `model: "gemini-helium"`, `store: false`, `generation_config: { thinking_level: "minimal" }`, and `response_format: { type: "text", mime_type: "application/json", schema }`.
- Omit deprecated sampling params (`temperature`, `top_p`, `top_k`) and never use `thinking_budget`.

## Verification Checklist
1. **Deduplication**: Drop any candidate whose normalized slug (`^[a-z0-9_-]{2,56}$`) is already present in `existingSlugs`. (When catalog exceeds 250 schemes, optionally use `gemini-embedding-2` per `gemini-embeddings-rag` for semantic duplicate checks.)
2. **Official URL Check**: Prefer cited `.gov.in` / `.nic.in` URLs; default to `https://www.myscheme.gov.in` if missing or malformed.
3. **Enum & Length Bounds**:
   - `level` in `["central", "state"]`
   - `sector` in `["Agriculture", "Health", "Welfare", "Housing", "Education", "Employment"]`
   - `name <= 155`, `shortName <= 75`, `summary <= 480`, `benefitLine <= 230`, `documentHint <= 230`
   - `questions`: 2–3 concise intake questions (`2–3` options each)
   - `checklist`: 3–4 document preparation items linked by `id`
4. **Zero-PII Redaction**: Strip any 12-digit Aadhaar-like numbers, bank account numbers, or OTP strings before emitting JSON.
5. **Output**: Strict JSON `{ "schemes": [...] }` with zero markdown wrappers or extra prose.
