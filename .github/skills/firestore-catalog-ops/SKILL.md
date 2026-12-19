---
name: firestore-catalog-ops
description: Cloud Firestore read/write quota optimization, sentinel guards, and schema validation rules for the KaamSetu schemes catalog.
---

# Firestore Catalog Operations Skill

Use this skill whenever reading, seeding, or syncing documents in KaamSetu's Cloud Firestore database (`ai-studio-a6ed21b6-4a35-47d1-aa8a-b47607f72c00`).

## Collections

- `/schemes/{schemeId}` — Single source of truth for all Central, State, and UT schemes (`isPublished == true`).
- `/sync_meta/catalog` — Lightweight sentinel tracking `seeded`, `schemeCount`, `lastAddedCount`, `lastSyncMode`, `ownerId`, and `updatedAt`.

## Quota & Token Efficiency Rules

1. **DB-Only Reads with Bounded Limits**
   - Always query `/schemes` with `where('isPublished', '==', true)` and `limit(150)` (or `limit(250)` on backend).
   - Never run unbounded full-collection scans on every page render.

2. **Idempotent Skip-Existing Writes**
   - Before writing any discovered scheme, check against the loaded `existingIds` set.
   - Never overwrite existing scheme documents during nightly delta syncs; only insert genuinely new slugs.

3. **Chunked Atomic Batches**
   - Group bulk seed or delta writes into `writeBatch` chunks of `<= 20` documents per commit.
   - Guard initial catalog bootstrap via `/sync_meta/catalog` so seeding executes once.

4. **Strict `firestore.rules` Compliance**
   - `id`: 2–64 chars (`^[a-z0-9_-]+$`)
   - `name`: <= 160 chars, `shortName`: <= 80 chars, `summary`: <= 500 chars
   - `level`: `'central'` or `'state'`
   - `sector`: one of `Agriculture`, `Health`, `Welfare`, `Housing`, `Education`, `Employment`
   - `portalUrl`: `https://` or `http://`, <= 300 chars
   - `questions`: 1–12 items; `checklist`: 1–15 items
   - Always include `updatedAt: serverTimestamp()` (and `createdAt: serverTimestamp()` on create).
