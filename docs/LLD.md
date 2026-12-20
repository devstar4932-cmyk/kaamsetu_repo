# KaamSetu — Low-Level Design (LLD)

**Document Version:** 2.0  
**Companion HLD:** [`docs/HLD.md`](HLD.md) | **Commands:** [`docs/BUILD_COMMANDS.md`](BUILD_COMMANDS.md)

---

## 1. Repository & Module Inventory

```text
.
├── src/                                  # Citizen Web App (React 19 + TypeScript + Vite + Tailwind v4)
│   ├── App.tsx                           # Main state machine, route views, ErrorBoundary wrapper
│   ├── firebase.ts                       # Env-first Firebase init (optional gitignored local fallback)
│   ├── types.ts                          # Canonical TypeScript interfaces (SchemeDefinition, etc.)
│   ├── components/                       # 13 focused UI views & widgets
│   │   ├── AppHeader.tsx                 # Navigation, language switcher, sign-in/account trigger
│   │   ├── NoticeBar.tsx                 # Admin-configured banner & maintenance notice
│   │   ├── ProgressRail.tsx              # Preparation step indicator
│   │   ├── StatusBadge.tsx               # Ready / Needs Confirmation / Check Official chips
│   │   ├── ErrorBoundary.tsx             # Session-safe React error fallback
│   │   ├── HomeHubView.tsx               # Landing hero, voice launcher, quick search, featured schemes
│   │   ├── SchemeDirectoryView.tsx       # Filterable catalog (level, state, sector) + live AI discovery
│   │   ├── GuidedIntakeView.tsx          # Step-by-step scheme eligibility Q&A
│   │   ├── DocumentConfirmationView.tsx  # Zero-PII OCR extraction review & Document Vault save
│   │   ├── PreparationWorkspaceView.tsx  # Interactive checklist, official verification, workspace chat
│   │   ├── ReadinessReportView.tsx       # Printable/exportable final checklist & official portal link
│   │   ├── VoiceAssistantView.tsx        # Live Voice (WS PCM) + Record & Ask + TTS playback
│   │   └── PricingView.tsx               # Free / Plus / CSC Partner plans & Razorpay/sandbox checkout
│   ├── data/                             # Static canonical seed data & 23-language i18n
│   │   ├── schemes.ts                    # 43 Central & State scheme definitions
│   │   ├── languages.ts                  # 23 languages (en + 22 Scheduled) + 28 States + 8 UTs
│   │   ├── translations.ts               # Core UI strings
│   │   ├── pageTranslations{,1..5}.ts    # Modular page-level translations + RTL detection
│   │   └── pricingTranslations.ts        # Localized plan copy
│   └── utils/                            # Decoupled pure logic, API clients & Firestore stores
│       ├── apiBase.ts                    # Split-origin REST/WS URL resolver
│       ├── monetization.ts               # Tier logic, entitlements, quotas, OWNER_ADMIN_EMAIL
│       ├── payments.ts                   # Order creation, Razorpay loader, verification
│       ├── contactStore.ts / contactValidation.ts  # E.164 Indian mobile & email hygiene
│       ├── dataProviderRouting.ts        # Path A/B/C routing & cache-freshness nonce evaluator
│       ├── catalogOrchestrator.ts        # Bundle fetch & fallback orchestration
│       ├── schemeCatalogStore.ts         # Firestore scheme reader & .gov.in/.nic.in/.org.in sync guard
│       ├── schemeVectorDb.ts             # Browser 256-dim TF-IDF vector builder/matcher
│       ├── documentVaultLogic.ts / documentVaultStore.ts # Redaction & subscriber Vault CRUD
│       ├── sessionStore.ts               # Firestore preparation session persistence
│       ├── adminStore.ts                 # Subscription, analytics & billing ledger writes
│       ├── pcmAudio.ts / audioRecorder.ts / liveVoiceClient.ts / speech.ts # Audio stack
│       └── *.test.ts                     # node:test unit tests
├── admin-web/                            # Standalone Owner Admin Web App (port 3001)
│   ├── Dockerfile                        # Node 22 build -> Nginx 1.27 Alpine
│   └── src/
│       ├── App.tsx                       # Admin dashboard (Schemes, Users, Revenue, Config, Admins)
│       ├── adminStore.ts                 # RBAC check, monetization/config/ledger/notification writes
│       ├── schemeAdminStore.ts           # Admin scheme CRUD, live discovery, delta sync (Bearer token)
│       ├── api.ts                        # Admin API client with Firebase ID token attachment
│       ├── NotificationsPanel.tsx        # Single/multi/broadcast Email & SMS dispatch UI
│       ├── DbExportSection.tsx / dbExport.ts # Client JSON/CSV backup & gcloud export helper
│       ├── authErrors.ts                 # Friendly Firebase auth error mapping
│       ├── vectorIndex.ts                # Admin-side 256-dim vector builder
│       └── *.test.ts                     # Unit tests
├── mobile-react-native/                  # Companion Expo React Native App (SDK 52)
│   └── src/
│       ├── api/client.ts                 # Backend REST client + SMS receipt forwarding
│       ├── theme.ts                      # Shared visual tokens
│       ├── data/                         # schemes.ts, i18n.ts, monetization.ts, storage.ts, mobileSync.test.ts
│       └── screens/                      # Home, Directory, Intake, Document, Voice, Report, Plans
├── backend-springboot/                   # Primary Production Backend (Java 21 + Spring Boot 3.4)
│   ├── Dockerfile                        # Maven 3.9.9 build -> eclipse-temurin:21-jre-jammy (glibc)
│   └── src/main/
│       ├── resources/
│       │   ├── application.yml           # Model aliases, TTLs, ports, CORS, secret placeholders
│       │   └── data/schemes.json         # Classpath canonical 43-scheme catalog
│       └── java/in/kaamsetu/
│           ├── KaamSetuApplication.java
│           ├── config/                   # CorsConfig.java, WebSocketConfig.java
│           ├── controller/               # KaamSetuApiController, PaymentController, SpaForwardController
│           ├── service/                  # 10 domain services (detailed in §2)
│           ├── util/PrivacyGuard.java    # Regex PII scrubbing & warning detector
│           └── websocket/LiveVoiceWebSocketHandler.java
├── notification-service/                 # Standalone Async Email & SMS Microservice (Java 21 :8081)
│   └── src/main/java/in/kaamsetu/notification/
│       ├── NotificationServiceApplication.java
│       ├── NotificationController.java   # /health, /internal/notifications/*, /internal/email/*
│       ├── EmailDispatchService.java     # Resend HTTPS / SMTP / log-only
│       ├── SmsDispatchService.java       # Twilio / MSG91 / log-only
│       ├── NotificationRateLimiter.java  # Global & per-recipient daily caps
│       └── {NotificationRequest,NotificationType,PlanActivatedEmailPayload}.java
├── server.ts                             # Node.js/Express preview host & API fallback/proxy
├── serverDataProvider.ts                 # Node 3-path data orchestrator (in_memory / pgvector / firestore)
├── serverNotifications.ts                # Firebase token verify, SMS receipt store, sync auth, email/SMS
├── vectorDb.ts                           # 256-dim TF-IDF embedder + demographic scorer
├── firestore.rules                       # Hardened RBAC & schema-validated Firestore rules
├── firebase-blueprint.json               # Canonical JSON Schema blueprint (12 collections)
├── scripts/                              # run-cloudshell.sh, deploy-cloudrun-free.sh, nightly-sync.mjs
└── deploy/                               # cloudbuild-split.yaml, cloudrun-*.yaml, nginx-spa.conf.template
```

---

## 2. Backend Service Responsibilities (Spring Boot)

| Class | Responsibility |
| :--- | :--- |
| `KaamSetuApiController` | Health, monetization config, scheme catalog/discovery, vector stats/search/build, delta sync job, voice session token, session CRUD, `voice-ask`, `chat`, `extract-document`, `verify-official`, `tts`, `transcribe`. |
| `PaymentController` | Razorpay config/order/verify/webhook, user/admin notification dispatch routes, admin notification status/send, data-provider status/bundle/sync. |
| `SpaForwardController` | Forwards extensionless SPA paths (`/{path:[^\\.]*}`) to `index.html` in unified container deployments. |
| `GeminiService` | Calls Gemini API (`gemini-helium`, `gemini-3.8-flash-lite-tts`, `gemini-3.5-transcribe`) for structured Q&A, chat, OCR, Google Search grounding, live scheme discovery, and delta discovery. Emits full `IntakeOption` (`{label, hint, effectStatus}`), bounded `ChecklistRuleItem`, and `rulesStatus` (`ready` \| `check_official`). |
| `SchemeCatalogService` | Loads `schemes.json`, overlays Firestore updates, normalizes AI-discovered schemes (`normalizeSchemeForFirestore`, `normalizeQuestions`, `normalizeChecklist`, `normalizeSampleDoc`), verifies Firebase Bearer tokens (`verifyFirebaseBearerToken`), and checks Owner Admin RBAC (`verifyAdminBearerToken`). |
| `SchemeVectorService` | Maintains compact normalized embeddings (`local-tfidf-256` / `gemini-embedding-2-768`), demographic filtering (state/gender/age), zero-token direct answers, and top-K RAG chunks (`<= 700` chars). |
| `SchemeSyncScheduler` | Orchestrates nightly delta sync runs against `GeminiService` (sending only existing IDs, bounded by `max-new-per-run=3`). |
| `RedisCacheService` | Lettuce-pooled Redis 7 wrapper with graceful fallback when `REDIS_HOST` is blank or offline. |
| `SessionPersistenceService` | Persists non-sensitive preparation progress to Firestore (`users/{uid}/sessions/{schemeId}`) or session-scoped memory (`anon-<sessionId>` for signed-out callers). |
| `DocumentStorageService` | Stages transient uploads in Google Cloud Storage (when `GCS_BUCKET_NAME` is configured) and immediately deletes objects in a `finally` block post-extraction. |
| `VoiceSessionTokenService` | Mints and verifies HMAC-SHA256 ephemeral tokens (`ttl=300s`) bound to the Spring `HttpSession` ID for `/ws/live`. |
| `LiveVoiceWebSocketHandler` | Bridges bidirectional WebRTC 16kHz PCM audio chunks between browser and **Gemini Live** (`gemini-4-live`). |
| `PaymentService` | Manages Razorpay order creation, HMAC-SHA256 payment & webhook verification, sandbox test fallback, and bounded `pendingSmsReceipts` tracking (`recordSmsReceipt`, `consumeVerifiedSmsReceipt`). |
| `NotificationClientService` | Proxies verified outbound email/SMS dispatch to `notification-service` using `INTERNAL_SERVICE_SECRET`. |
| `PrivacyGuard` | Regex redaction for Aadhaar (`\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b`), long account numbers (`\b\d{11,18}\b`), and OTP patterns (`otp[:=-]?\d{4,6}`). |

---

## 3. Complete API Contract Reference

### 3.1 Core Scheme, AI & Session API (`/api`)

| Method & Path | Auth Policy | Key Parameters / Payload | Response / Notes |
| :--- | :--- | :--- | :--- |
| `GET /api/health` | Public | — | Status, scheme count (`43`), Gemini readiness, Redis/Firestore/GCS modes |
| `GET /api/config/monetization` | Public | — | Active tier pricing, quotas, feature gates, `planServices`, notices |
| `GET /api/schemes` | Public | `?level=&state=&sector=&q=` | Filtered list of published schemes from Path A/cache |
| `GET /api/schemes/{id}` | Public | Path `id` | Full `SchemeDefinition` schema (`questions`, `checklist`, `sampleDoc`) |
| `POST /api/schemes/discover` | Public (IP rate-limited: 8 / 10 min) | `{ query, stateName? }` | Grounded live discovery; normalized to blueprint schema; optional Firebase Bearer verified |
| `GET /api/vectors/stats` | Public | — | Indexed count, model, dimensions (`256`), cache status |
| `GET /api/vectors/search` | Public | `?q=&limit=` | Cosine-similarity ranked matches + direct zero-token answer candidate |
| `POST /api/vectors/build` | **Admin Bearer Required** | — | Rebuilds vector index across active scheme catalog |
| `POST /api/schemes/sync` | **Admin Bearer Required** | Scheme batch / options | Syncs validated schemes into active store (Spring Boot) |
| `POST /api/jobs/sync-schemes` | **Fail-Closed:** `X-Sync-Secret` **OR** Admin Bearer | `{ maxNewSchemes? }` | Nightly delta sync; returns `401` if unconfigured/unauthorized |
| `POST /api/voice/session-token` | Public (Spring Session bound) | `{ languageName, schemeName, schemePortal }` | `{ token, sessionId, expiresAt, liveModel, wsPath }` (300s TTL) |
| `WS /ws/live?token=...` | Valid HMAC Voice Token + Origin allowlist | Base64 16kHz PCM audio frames (`<= 1MB` buffer) | Bidirectional live voice bridge (`300s` idle timeout) |
| `POST /api/voice-ask` | Public (PII redacted) | `{ question, language, schemeId?, history? }` | Structured answer, follow-up chips, optional zero-token vector hit |
| `POST /api/chat` | Public (PII redacted) | `{ message, schemeId?, checklist?, language }` | Workspace guidance with PII warning flags |
| `POST /api/extract-document` | Public (multipart `<= 12MB`) | `file` (PDF/JPEG/PNG/WEBP), `schemeId` | Non-sensitive extracted fields only; transient GCS purged |
| `POST /api/verify-official` | Public | `{ schemeId, query? }` | Grounded `.gov.in` rule update + citations (Redis cached `3600s`) |
| `POST /api/tts` | Public | `{ text, language, bcp47? }` | Synthesized audio payload (`gemini-3.8-flash-lite-tts`) |
| `POST /api/transcribe` | Public | Audio blob / base64 + `mimeType` | Transcribed text (`gemini-3.5-transcribe`) |
| `GET/PUT/DELETE /api/sessions/{schemeId}` | Verified Firebase Bearer (else `anon-<sessionId>`) | Session JSON on `PUT` | Reads/saves/deletes checklist session safely without trusting raw `X-KaamSetu-Uid` |

### 3.2 Payments, Notifications & Data Provider API (`/api`)

| Method & Path | Auth Policy | Notes |
| :--- | :--- | :--- |
| `GET /api/payments/config` | Public | Live vs. sandbox mode, public Razorpay `keyId`, merchant name, SMS provider status |
| `POST /api/payments/create-order` | Public (optional Bearer) | `{ planTier, billingCycle, channel }` → returns Razorpay or sandbox `orderId` + amount |
| `POST /api/payments/verify` | Public (optional Bearer) | Verifies Razorpay HMAC or sandbox order; records **single-use 15-min `{txId, orderId}` SMS receipt** |
| `POST /api/payments/webhook` | Razorpay Signature Header | Spring Boot webhook endpoint (`X-Razorpay-Signature` HMAC verification) |
| `POST /api/notifications/plan-sms` | **Firebase Bearer OR Verified `{txId, orderId}` Receipt** | Single-use receipt consumed on first call; replay returns `401` |
| `POST /api/notifications/{plan-activated\|readiness-report\|quota-alert}` | **Self Verified Email OR Admin Bearer** (Spring Boot) / **Admin Bearer** (Node) | Prevents arbitrary email relay |
| `POST /api/notifications/{refund-notice\|admin-grant}` | **Admin Bearer Required** | Privileged billing & grant notifications |
| `GET /api/admin/notifications/status` | **Admin Bearer Required** | Provider readiness & daily rate-limit counters |
| `POST /api/admin/notifications/send` | **Admin Bearer Required** | Targeted (`single` / `multi`) or broadcast (`all`) Email/SMS dispatch |
| `GET /api/data-provider/status` | Public / Admin detail | Active path (`in_memory` / `postgres_pgvector` / `firestore`), fallback flag, `syncNonce`, TTL |
| `GET /api/data-provider/bundle` | Public | Single-request catalog + vectors + monetization snapshot (saves Firestore reads) |
| `POST /api/admin/data-provider/sync` | **Admin Bearer Required** | Forces reload & rotates `dataSyncNonce` |

### 3.3 Internal Notification Microservice (`:8081`)

| Method & Path | Auth Policy | Purpose |
| :--- | :--- | :--- |
| `GET /health` | Internal | Readiness probe |
| `GET /internal/notifications/limits` | `INTERNAL_SERVICE_SECRET` | Daily global/per-recipient quota snapshot |
| `POST /internal/notifications/sms` | `INTERNAL_SERVICE_SECRET` | Twilio / MSG91 / `log-only` SMS dispatch |
| `POST /internal/notifications/send` | `INTERNAL_SERVICE_SECRET` | Generic Resend / SMTP / `log-only` email dispatch |
| `POST /internal/email/plan-activated` | `INTERNAL_SERVICE_SECRET` | Formatted plan activation receipt email |

---

## 4. Cloud Firestore Data Model (`firebase-blueprint.json` — 12 Collections)

| Collection Path | Schema Entity | Access Policy (`firestore.rules`) | Key Constraints |
| :--- | :--- | :--- | :--- |
| `/users/{uid}/sessions/{sessionId}` | `PreparationSession` | Owner only (`email_verified == true`) | `answers <= 20`, `readyCount/totalCount 0..50`, `docSummary <= 400`, server `request.time` |
| `/users/{uid}/subscription/{subId}` | `UserSubscription` | Owner + Admin | Doc ID `current`, `planId in [free, plus, csc_partner]`, `usageMonth` `YYYY-MM` |
| `/users/{uid}/saved_documents/{docId}` | `SavedDocument` | Paid subscriber owner only | No raw files/base64, `excerptLines <= 10`, `fields 1..15`, strict MIME allowlist |
| `/users/{uid}/private/{contactId}` | `UserPrivateContact` | Owner + Admin (PII-isolated) | Doc ID `contact`, `email <= 160`, `mobileNumber <= 20`, opt-in flags |
| `/user_analytics/{uid}` | `UserAnalyticsProfile` | Owner reads/writes own; Admin lists all | Masked `displayLabel <= 80` & `mobileMasked <= 24`, no raw PII |
| `/billing_ledger/{txId}` | `BillingLedgerEntry` | Append-only create by owner; update (`refunded`) Admin only; no delete | Immutable `txId`/`ownerId`/`createdAt`, `amountInr >= 0` |
| `/notification_logs/{logId}` | `NotificationLog` | Admin only | Audit trail of broadcasts (`single`, `multi`, `all`) |
| `/app_config/{configId}` | `MonetizationConfig` | Public read; Admin write | Doc ID `monetization`, `planServices <= 30`, `dataProviderMode` enum |
| `/admins/{adminId}` | `AdminUser` | Admin only | RBAC allowlist backing `isAdmin()` alongside `myuniverse1008@gmail.com` |
| `/schemes/{schemeId}` | `SchemeCatalogItem` | Public read (`isPublished == true`); Admin write; verified citizen create allowed for newly discovered schemes | `rulesStatus in [ready, check_official]`, `questions 1..12`, `checklist 1..15`, citizen `portalUrl` restricted to HTTPS `*.gov.in\|nic.in\|org.in` |
| `/scheme_vectors/{schemeId}` | `SchemeVector` | Public read; Admin write (verified create with discovered scheme) | `vectorModel in [local-tfidf-256, gemini-embedding-2-768]`, `compactChunk <= 700` |
| `/sync_meta/{metaId}` | `SyncMetadata` | Admin only | Tracks `seeded`, `schemeCount`, `lastAddedCount`, `lastSyncMode` |

---

## 5. Key Algorithms & State Machines

### 5.1 Single-Use Payment Receipt Flow (Protects SMS Relay While Supporting Mobile)

```mermaid
sequenceDiagram
  participant Client as React Native / Web Client
  participant API as Backend (/api/payments/*)
  participant Store as pendingSmsReceipts (TTL 15m, max 2000)
  participant Notif as /api/notifications/plan-sms

  Client->>API: POST /api/payments/create-order
  API-->>Client: { orderId, amountInr, mode }
  Client->>API: POST /api/payments/verify { orderId, paymentId?, signature? }
  API->>Store: recordVerifiedPaymentReceipt(txId, orderId)
  API-->>Client: { verified: true, txId, orderId }
  Client->>Notif: POST /api/notifications/plan-sms { mobileNumber, message, txId, orderId }
  Notif->>Store: consumeVerifiedPaymentReceipt(txId, orderId) [delete on read]
  alt Valid & matching orderId & unexpired
    Notif-->>Client: 200 OK { queued: true }
  else Missing, expired, mismatched, or replayed
    Notif-->>Client: 401 Unauthorized
  end
```

### 5.2 Redis Cache Keys & TTLs (`application.yml`)

| Cache Domain | Default TTL | Invalidated By |
| :--- | :--- | :--- |
| Scheme catalog (`schemes`) | `300s` (5 min) | Admin sync / `dataSyncNonce` rotation |
| Monetization config (`config`) | `60s` (1 min) | Admin save to `/app_config/monetization` |
| AI query cache (`ai-cache`) | `1800s` (30 min) | TTL expiry |
| Official rule verification (`verify`) | `3600s` (1 hour) | TTL expiry |
| Server session cache (`session`) | `86400s` (24 hours) | Explicit delete / TTL expiry |
| Voice HMAC token | `300s` (5 min) | Expiry |
| Pending SMS receipts | `900s` (15 min) | Single-use consume / capacity cap (`2000`) |

### 5.3 Normalized Vector Embedding & Demographic Routing (`vectorDb.ts`)
- Builds **unit-normalized 256-dim TF-IDF vectors** over scheme title, sector, state, summary, benefit line, and document hints.
- Extracts explicit demographic intents from queries (Indian state names/codes, gender qualifiers, student/graduate/farmer/senior indicators).
- **Guardrail:** Personal demographic queries (e.g., *"I am a BTech graduate from Jharkhand"*) exclude unrelated state schemes and gender/age-mismatched schemes, routing to grounded top-K RAG rather than returning a static generic scheme card. Routine factual document/portal questions resolve directly with **zero LLM tokens**.

### 5.4 Live Voice Streaming Protocol (`/ws/live`)
1. Client requests `POST /api/voice/session-token` bound to Spring Session cookie.
2. Client captures microphone audio via `AudioWorklet`/PCM downsampler → **16kHz 16-bit PCM** base64 chunks (~11 KB each).
3. Browser connects to `wss://<host>/ws/live?token=<hmac>` (Tomcat container buffer explicitly raised from default `8 KB` to **`1 MB`** to prevent `CloseStatus 1009`).
4. Server validates HMAC token signature, expiry (`300s`), and WebSocket `Origin` against explicit allowlist before bridging frames to `gemini-4-live`.
5. Client converts incoming 16-bit PCM base64 audio back to `Float32Array` for gapless playback (`src/utils/pcmAudio.ts`).

### 5.5 CORS & WebSocket Allowed Origins (`CorsConfig.java`, `WebSocketConfig.java`)
- Configured `CORS_ALLOWED_ORIGINS` (comma-separated, defaults to `http://localhost:3000,http://localhost:3001,http://localhost:5173`; wildcard `*` rejected)
- Optional `APP_URL`
- `https://*.cloudshell.dev`
- `https://ais-dev-*.run.app` and `https://ais-pre-*.run.app`

---

## 6. Environment Variables Matrix

| Variable | Scope | Purpose |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | Backend (Secret) | Gemini API & Gemini Live authentication |
| `VOICE_SESSION_SECRET` | Backend (Secret) | HMAC-SHA256 signing key for `/ws/live` tokens |
| `SYNC_JOB_SECRET` | Backend / Scheduler (Secret) | Timing-safe `X-Sync-Secret` for `POST /api/jobs/sync-schemes` |
| `INTERNAL_SERVICE_SECRET` | Backend ↔ Notification Svc (Secret) | Protects `/internal/*` microservice routes |
| `GCP_PROJECT_ID` / `FIRESTORE_DATABASE_ID` | Backend | Target Firebase/Firestore project and database (`(default)` for new prod) |
| `FIREBASE_WEB_API_KEY` | Backend | Server-side ID token verification (`identitytoolkit accounts:lookup`) |
| `VITE_FIREBASE_*` (7 keys) | Build args (Citizen & Admin SPAs) | Public Firebase Web SDK configuration embedded at `vite build` |
| `VITE_API_BASE_URL` / `VITE_CITIZEN_APP_URL` | Build args | Cross-service API & navigation URLs in split deployments |
| `EXPO_PUBLIC_API_BASE_URL` | Mobile build/runtime | Spring Boot API URL for React Native Expo client |
| `GCS_BUCKET_NAME` | Backend (Optional) | Transient OCR file staging bucket |
| `REDIS_HOST` / `REDIS_PORT` / `REDIS_PASSWORD` / `REDIS_SSL` | Backend (Optional) | Redis 7 caching & rate-limit connection |
| `DATABASE_URL` | Backend / Node (Optional) | Enables Path B (`postgres_pgvector`) |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` / `RAZORPAY_WEBHOOK_SECRET` | Backend (Optional) | Enables live Razorpay billing (else sandbox mode) |
| `RESEND_API_KEY` / `SMTP_*` / `EMAIL_FROM` / `EMAIL_OWNER_CC` | Notification Svc (Optional) | Email provider config (else `log-only`) |
| `TWILIO_*` / `MSG91_*` | Notification Svc (Optional) | SMS provider config (else `log-only`) |
| `CORS_ALLOWED_ORIGINS` / `APP_URL` | Backend | Strict origin allowlist locked to deployed Citizen & Admin URLs |

---

## 7. Failure Modes & Graceful Degradation Matrix

| Failure / Unconfigured Dependency | Observed System Behavior | Impact |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` unset | Catalog, guided intake, local 256-dim vector search, and deterministic checklists continue working; live AI routes return clear configuration errors. | Core non-AI prep stays usable |
| Redis offline | `RedisCacheService` logs warning and falls back to bounded in-memory caches. | Slightly higher latency; no outage |
| PostgreSQL (`pgvector`) unavailable | `dataProviderRouting` routes cleanly to `in_memory` or `firestore`. | Zero downtime |
| GCS bucket unset | Uploaded files processed strictly in RAM and discarded after extraction. | Zero disk/storage leaks |
| Razorpay keys unset | Checkout automatically uses sandbox (`test_upi`, `test_card`) with full receipt verification flow. | Safe QA/demo mode |
| Email / SMS keys unset | `log-only` provider records masked telemetry (`+91****3210`) without external calls. | Zero billing risk |
| Unverified / forged admin token | Fails closed (`401 Unauthorized` on API; `PERMISSION_DENIED` on Firestore). | Admin routes stay protected |
| Newly discovered scheme schema variance | `normalizeSchemeForFirestore()` enforces valid `rulesStatus`, `stateCode`, `.gov.in` HTTPS URL, full `IntakeOption` objects, and bounded checklists. | Prevents frontend `ErrorBoundary` crashes |

---

## 8. Test Suite Coverage (`node:test` via `tsx`)

All 63 unit tests verify decoupled pure logic across Web, Admin, Mobile, and Backend utilities:
- `src/utils/apiBase.test.ts` — Split-origin REST/WS URL resolution
- `src/utils/contactValidation.test.ts` — Indian E.164 mobile normalization, masking, email injection rejection
- `src/utils/dataProviderRouting.test.ts` — Path A/B/C priority, fallback, `syncNonce` invalidation
- `src/utils/documentVault.test.ts` — Aadhaar/bank/PAN/OTP redaction, doc categorization, payload bounds
- `src/utils/monetization.test.ts` — Quotas, gates, month rollover, MRR analytics, `planServices` mutability
- `src/utils/payments.test.ts` — Live vs. sandbox Razorpay config normalization
- `src/utils/pcmAudio.test.ts` — 48kHz→16kHz downsampling, PCM16/Float32 roundtrip, WS close diagnostics
- `vectorDb.test.ts` — State/gender/age filtering, Jharkhand graduate RAG routing, zero-token factual hits
- `serverDataProvider.test.ts` — Orchestrator hydration and fallback behavior
- `serverNotifications.test.ts` — HTML escaping, log-only dispatch, fail-closed sync auth, single-use SMS receipt consumption
- `admin-web/src/{api,authErrors,dbExport}.test.ts` — Admin API helpers, error messages, backup formatting
- `mobile-react-native/src/data/mobileSync.test.ts` — Mobile/web parity verification
