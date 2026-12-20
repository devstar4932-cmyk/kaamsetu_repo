# KaamSetu — High-Level Design (HLD)

**Document Version:** 2.0  
**Scope:** Full-stack KaamSetu platform (Citizen Web, Owner Admin Web, React Native Mobile, Java 21 Spring Boot Backend, Async Notification Microservice, Node.js Preview Host, Cloud Firestore, Redis 7, Optional PostgreSQL + pgvector, and Google Cloud Run Deployment)

---

## 1. Executive Summary

**KaamSetu** is a voice-first, multilingual AI paperwork preparation assistant for Indian Central and State/UT government welfare schemes. It supports **English + 22 Scheduled Indian Languages (23 total)**, covers **all 28 States and 8 Union Territories**, and ships with a canonical catalog of **43 schemes** (6 Central, 37 State) across **6 sectors** (`Agriculture`, `Welfare`, `Health`, `Housing`, `Education`, `Employment`).

> **Core Product Boundary:** KaamSetu is an **independent preparation aid**, not a government portal. It guides citizens through eligibility checks, non-sensitive document inspection, and deterministic readiness checklists before they apply directly on official `.gov.in` / `.nic.in` / `.org.in` portals or at Common Service Centers (CSC) / Jan Seva Kendras.

---

## 2. Goals & Non-Goals

### Goals
- **Voice-First Accessibility:** Enable low-literacy and regional-language citizens to ask questions hands-free via real-time bidirectional streaming voice (`WebRTC 16kHz PCM ↔ /ws/live ↔ Gemini Live`) or cross-browser audio recording (`MediaRecorder` + transcription + TTS).
- **Zero-PII by Design:** Automatically redact Aadhaar-length digits, bank account numbers, PAN, and OTPs on both client and server before invoking AI models or writing persistence records. Never permanently store uploaded citizen document files or base64 blobs.
- **Token & Cost Efficiency:** Resolve routine factual scheme/document queries with **zero LLM tokens** using a compact 256-dim local TF-IDF semantic Vector DB, backed by Redis caching and compact delta-sync payloads.
- **Multi-Client Parity:** Keep Citizen Web (`React 19 + Vite`), Owner Admin Web (`admin-web`), and Companion Mobile (`mobile-react-native` / Expo) synchronized against the same REST APIs, pricing tiers, feature gates, and Firestore schema.
- **Independent Horizontal Scaling:** Package backend, notification microservice, citizen SPA, and admin SPA as stateless containers that scale down to **`min-instances=0`** on Google Cloud Run.
- **Fail-Closed Security:** Verify Firebase ID tokens server-side (no blind trust of client UID headers), enforce single-use verified payment receipts for mobile/unauthenticated post-checkout SMS fallback, require verified secrets/admin auth on sync jobs, and enforce strict Firestore Security Rules.

### Non-Goals
- Submitting official scheme applications on behalf of citizens or collecting Aadhaar/OTP/bank credentials.
- Guaranteeing government approval or replacing official portal verification.
- Storing raw citizen PDFs/photos persistently in Firestore or disk.

---

## 3. System Context & Stakeholders

| Stakeholder | Client Surface | Primary Capabilities |
| :--- | :--- | :--- |
| **Citizens** | Citizen Web (desktop/mobile browser), React Native App (iOS/Android) | Browse/search 43+ schemes, live AI scheme discovery, voice/chat guidance in 23 languages, guided intake Q&A, zero-PII document check, readiness report, printable checklist, optional Google Sign-In cloud sync, Document Vault (paid), plan checkout |
| **CSC / Jan Seva Operators** | Citizen Web / Mobile (`csc_partner` plan) | High-volume multi-citizen document preparation, unlimited scans/voice/official checks, reusable Document Vault |
| **Owner Admin / Ops Team** | Standalone Owner Admin Console (`admin-web`) | Scheme catalog CRUD & live AI discovery, vector rebuilds, nightly delta sync trigger, data-provider mode switching & cache sync, pricing/feature-gate management, user analytics (masked non-PII), billing ledger & refunds, Email/SMS broadcast console, Firestore backup exports |
| **External Systems** | APIs / Grounding | Gemini API & Gemini Live, Google Search Grounding (`.gov.in`), Firebase Auth (Google Sign-In), Cloud Firestore, Google Cloud Storage (transient staging), Razorpay Checkout & Webhooks, Resend / SMTP / Twilio / MSG91 |

---

## 4. High-Level Architecture

### 4.1 Production Split Architecture (Google Cloud Run — `asia-south1`)

```mermaid
flowchart TB
  subgraph Clients["Client Tier"]
    CW["Citizen Web App\nReact 19 + Vite + Nginx\n(kaamsetu-citizen-web)"]
    AW["Owner Admin Console\nReact 19 + Vite + Nginx\n(kaamsetu-admin-web)"]
    RN["Mobile App\nReact Native / Expo\n(iOS & Android)"]
  end

  subgraph Edge["Identity & Edge"]
    FA["Firebase Auth\n(Google Sign-In ID Tokens)"]
    CF["Cloud Scheduler / GitHub Actions\n(Nightly 00:00 IST Delta Sync)"]
  end

  subgraph Backend["Application Tier (Cloud Run)"]
    API["Java 21 Spring Boot 3.4 API\nREST + WebSocket /ws/live\n(kaamsetu-api)"]
    NOTIF["Java 21 Notification Service\nAsync Email & SMS Dispatcher\n(notification-service :8081)"]
    REDIS[("Redis 7 Cache\nSessions, Rate Limits,\nAI/Verify/Scheme TTLs")]
  end

  subgraph Data["Data & Storage Tier"]
    FS[("Cloud Firestore\n12 Collections + Hardened Rules")]
    PG[("PostgreSQL + pgvector\n(Optional Path B)")]
    GCS[("Google Cloud Storage\nTransient OCR Staging\n(Auto-Deleted Post-OCR)")]
  end

  subgraph External["External Providers"]
    GEM["Gemini API & Gemini Live\n(Text, OCR, TTS, Transcribe,\nSearch Grounding)"]
    RZP["Razorpay Gateway\n(Orders, Verify, Webhooks)"]
    MSG["Resend / SMTP / Twilio / MSG91"]
  end

  CW <-->|HTTPS REST & WSS /ws/live| API
  AW <-->|HTTPS REST + Bearer Token| API
  RN <-->|HTTPS REST| API

  CW <-->|Google Sign-In & Client SDK| FA
  AW <-->|Admin Google Sign-In & Client SDK| FA
  CW <-->|Rule-Guarded Reads/Writes| FS
  AW <-->|Admin RBAC Reads/Writes| FS

  CF -->|POST /api/jobs/sync-schemes\nX-Sync-Secret| API

  API <--> REDIS
  API <--> FS
  API <-.-> PG
  API <-->|Stage & Purge| GCS
  API <-->|Internal Secret Header| NOTIF
  API <--> GEM
  API <--> RZP
  NOTIF --> MSG
```

### 4.2 Deployment Topology Modes

| Mode | Runtime Components | Intended Use Case | Config / Entrypoint |
| :--- | :--- | :--- | :--- |
| **Split 3-Service Cloud Run** | `kaamsetu-api` (Spring Boot), `kaamsetu-citizen-web` (Nginx), `kaamsetu-admin-web` (Nginx) | **Production** — independent scaling, isolated admin origin, strict CORS lock-down | `deploy/cloudbuild-split.yaml` |
| **Unified Single-Container Cloud Run** | Spring Boot serving embedded React 19 static bundle on `$PORT` (8080) | **Budget / Trial** (`min=0`, `max=1`, `512Mi`, `--cpu-throttling`, `$0` idle) | `cloudbuild.yaml`, `scripts/deploy-cloudrun-free.sh` |
| **Docker Compose (Local Split)** | `redis`, `notification-service`, `backend`, `citizen-web`, `admin-web` | Local integration testing mirroring production topology | `docker-compose.yml` |
| **Google Cloud Shell Launcher** | Redis 7 + Spring Boot (`:8080`) + Notification Svc (`:8081`) + Vite Citizen (`:3000`) + Vite Admin (`:3001`) | Fast cloud dev/demo directly after `git pull origin main` | `scripts/run-cloudshell.sh` |
| **AI Studio Preview Host** | Node.js/Express (`server.ts`) hosting Vite SPA + API fallback/proxy (`SPRING_BOOT_URL`) | Live preview inside Node-only environments without a JVM | `server.ts`, `npm run dev` |

---

## 5. Multi-Tier Data Provider & Caching Architecture

To prevent excessive Firestore read bills and keep scheme lookups sub-millisecond, the platform routes catalog and vector reads through a **3-Path Data Provider Orchestrator** (`serverDataProvider.ts`, `src/utils/dataProviderRouting.ts`, `SchemeCatalogService.java`, `RedisCacheService.java`):

1. **Path A (`in_memory`) — Highest Priority in `auto` Mode**
   - Hydrates once from static seed (`schemes.json`) or Firestore/Postgres into process memory + **Redis 7** cache.
   - Serves `/api/schemes`, `/api/vectors/search`, and `/api/data-provider/bundle` with **zero Firestore reads per citizen request**.
2. **Path B (`postgres_pgvector`) — Optional Relational Vector Store**
   - Enabled when `DATABASE_URL` / PostgreSQL with `pgvector` is configured. Provides SQL-backed persistence and vector similarity search.
3. **Path C (`firestore`) — Canonical Cloud Source of Truth**
   - Stores published schemes, compact vector embeddings, sync metadata, monetization config, RBAC admins, user analytics, billing ledger, saved vault documents, private contacts, and user sessions.
   - Cache invalidation is driven instantaneously by a monotonic **`dataSyncNonce`** and configurable **`dataCacheTtlMinutes`** inside `/app_config/monetization`.

---

## 6. AI & Retrieval Architecture (Zero-Token-First RAG)

```mermaid
flowchart LR
  Q["Citizen Query\n(Text / Voice / Document)"] --> PII["PrivacyGuard\nClient + Server PII Redaction"]
  PII --> VDB["Local TF-IDF 256-dim Vector DB\n+ State/Gender/Age Filter"]
  VDB -->|"High-confidence factual hit\n(portal / doc list / summary)"| DIRECT["Zero-Token Direct Answer\n(0 LLM input/output tokens)"]
  VDB -->|"Personal demographic query\nor low confidence"| RAG["Compact Top-K RAG Context\n(<= 700 chars per scheme chunk)"]
  RAG --> GEM["Gemini API\n(Text / Search Grounding /\nMultimodal OCR / TTS / Transcribe)"]
  GEM --> OUT["Structured JSON Response\n+ Official .gov.in Citations"]
```

- **Configured Model Aliases (`backend-springboot/src/main/resources/application.yml`):**
  - Text / Reasoning / OCR / Discovery: `gemini-helium`
  - Text-to-Speech (TTS): `gemini-3.8-flash-lite-tts`
  - Audio Transcription: `gemini-3.5-transcribe`
  - Live Bidirectional Voice: `gemini-4-live`
- **Live Official Verification (`/api/verify-official`):** Uses Gemini with **Google Search grounding** to confirm latest `.gov.in` rules and attach clickable verified citations, cached in Redis (`3600s` TTL).
- **Live Scheme Discovery (`/api/schemes/discover`):** Rate-limited endpoint that discovers unlisted Indian schemes via grounded search, normalizes output strictly to the `SchemeCatalogItem` schema, and syncs to the catalog & vector index.
- **Nightly Delta Sync (`00:00 IST`):** `scripts/nightly-sync.mjs` / GitHub Actions / Cloud Scheduler triggers `POST /api/jobs/sync-schemes` sending only compact existing scheme IDs (saving ~99% input tokens compared to sending full JSON) and adding up to `max-new-per-run` (default `3`) new schemes per run.

---

## 7. Security, Privacy & Trust Boundaries

| Boundary | Enforcement Mechanism |
| :--- | :--- |
| **Authentication & RBAC** | Firebase Auth (Google Sign-In with `email_verified == true`). Server-side ID token verification via Google Identity Toolkit (`accounts:lookup`) + `/admins/{uid}` check. Bootstrapped Owner Admin email: `myuniverse1008@gmail.com`. |
| **Zero Raw UID Trust** | Privileged/session endpoints verify Firebase Bearer tokens instead of trusting client-supplied `X-KaamSetu-Uid` headers. Unauthenticated session checks scope strictly to the HTTP session ID (`anon-<sessionId>`). |
| **Fail-Closed Privileged Routes** | `POST /api/vectors/build`, `POST /api/schemes/sync`, `/api/admin/**`, and refund/grant notifications require verified Owner Admin Bearer tokens. `POST /api/jobs/sync-schemes` fails closed unless valid timing-safe `X-Sync-Secret` OR verified Admin Bearer token is provided. |
| **Payment & SMS Anti-Relay** | `POST /api/notifications/plan-sms` rejects anonymous requests unless accompanied by a verified Firebase Bearer token OR a single-use short-lived receipt (`{txId, orderId}`, 15-min TTL) issued exclusively by `POST /api/payments/verify`. |
| **Zero-PII Redaction & Isolation** | Client + server regex scrubbing (`PrivacyGuard.java` & `documentVaultLogic.ts`) strips Aadhaar (12-digit), bank account (11–18 digit), PAN, and OTPs. Private contact info lives in `/users/{uid}/private/contact`, isolated from `/user_analytics/{uid}` (which stores only masked labels/phones). |
| **Domain & Origin Hardening** | Citizen-created Firestore scheme `portalUrl` values are restricted by regex in both client code and `firestore.rules` to HTTPS `*.gov.in`, `*.nic.in`, and `*.org.in`. `CorsConfig.java` and `WebSocketConfig.java` replace broad `https://*.run.app` wildcards with explicit `CORS_ALLOWED_ORIGINS`, `APP_URL`, `https://*.cloudshell.dev`, `https://ais-dev-*.run.app`, and `https://ais-pre-*.run.app`. |
| **Secret Hygiene** | No private API keys or local Firebase JSON configs committed to public Git (`firebase-applet-config.json` & `admin-web/src/firebase-config.json` are gitignored). Public `VITE_FIREBASE_*` build args are resolved from env vars, substitutions, or Firebase Management API via `gcloud`. |
| **XSS & Header Injection Prevention** | `escapeHtml()` neutralizes HTML in broadcast emails; email/phone validators strip CR/LF characters and normalize Indian numbers to E.164 (`+91...`). |

---

## 8. Monetization & Notification Architecture

- **Configurable Tiers (`Free`, `Plus`, `CSC Partner`):** All pricing (`monthly`/`yearly` INR), free monthly quotas (`freeDocScanLimit`, `freeVoiceQueryLimit`), feature gates (`gateDocumentScan`, `gateLiveVoice`, `gateOfficialVerify`, `gatePrintExport`, `gateDocumentVault`), and up to 30 dynamic `planServices` live in `/app_config/monetization`.
- **Payments (`Razorpay` + Safe Sandbox Fallback):** When `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` are configured, the backend executes real order creation, HMAC signature verification, and webhook handling. When omitted, it cleanly operates in sandbox test mode (`test_upi`, `test_card`).
- **Async Notification Microservice (`notification-service`):** Isolated Java 21 service protected by `INTERNAL_SERVICE_SECRET` and per-day global (`500`) + per-recipient (`5`) rate limiters, supporting **Resend HTTPS API**, **SMTP**, **Twilio**, **MSG91**, or safe `log-only` mode.

---

## 9. Scalability, Reliability & Cost Profile

- **Horizontal Statelessness:** Spring Boot API, Notification Service, Citizen Nginx, and Admin Nginx store no durable local state on container disk; all scale cleanly from `0` instances.
- **Cold-Start & Budget Control:** `--min-instances=0` + `--cpu-throttling` delivers **$0 idle cost**. Unified trial script caps `--max-instances=1` and `512Mi` RAM; split production YAML accepts higher tunable caps (`_MAX_API_INSTANCES`, `_MAX_CITIZEN_INSTANCES`, `_MAX_ADMIN_INSTANCES`).
- **Graceful Degradation:**
  - Redis offline → falls back transparently to in-memory bounded maps.
  - GCS bucket unconfigured → inspects uploaded documents transiently in memory and discards immediately.
  - `GEMINI_API_KEY` missing → 43-scheme directory, guided Q&A, local 256-dim vector search, and deterministic checklists continue working cleanly.
  - Razorpay / Email / SMS keys unset → sandbox checkout and `log-only` dispatch allow end-to-end QA without charges.
- **Firestore Quota Efficiency:** Citizen list queries bounded (`limit(150)`), single bundle fetch via `/api/data-provider/bundle`, zero write-on-keystroke, and compact document schemas (no base64 blobs).

---

## 10. Related Documentation

- **Low-Level Design (LLD):** [`docs/LLD.md`](LLD.md)
- **Build, Test & Deployment Commands:** [`docs/BUILD_COMMANDS.md`](BUILD_COMMANDS.md)
- **Deployment Guide:** [`deploy/DEPLOYMENT.md`](../deploy/DEPLOYMENT.md)
- **Security Specification:** [`security_spec.md`](../security_spec.md)
