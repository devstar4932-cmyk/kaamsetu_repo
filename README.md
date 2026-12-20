# KaamSetu

![KaamSetu — Multilingual Civic AI Paperwork Guide](docs/kaggle/thumbnail-card.jpg)

**Voice-first, multilingual AI paperwork preparation assistant for Indian Central & State Government schemes.**

KaamSetu helps citizens understand scheme eligibility, inspect required papers with **automatic Zero-PII redaction**, and generate a deterministic readiness checklist in **English + 22 Scheduled Indian Languages (23 total)** before visiting an official `.gov.in` portal or Common Service Center (CSC).

> **Disclaimer:** KaamSetu is an independent AI preparation assistant and **not** an official government website. It never collects Aadhaar numbers, bank account numbers, or OTPs, and never guarantees government approval.

---

## Documentation Hub

| Document | Purpose |
| :--- | :--- |
| **[High-Level Design (HLD)](docs/HLD.md)** | System context, split/unified Cloud Run architecture, 3-path data routing, AI/RAG pipeline, security boundaries, scalability & cost model |
| **[Low-Level Design (LLD)](docs/LLD.md)** | Full module inventory, backend Java services, complete REST/WS API contracts, 12 Firestore schemas, cache TTLs, algorithms & env matrix |
| **[Build & Deploy Commands](docs/BUILD_COMMANDS.md)** | Every exact install, dev, build, lint, test, Docker, Firebase, Cloud Run, teardown & verification command |
| **[Deployment Guide](deploy/DEPLOYMENT.md)** | Multi-service Cloud Run scaling & budget-safe deployment guide |
| **[Gemini & Cost Guide](docs/COST_AND_GEMINI_GUIDE.md)** | Free vs. Paid Gemini API tiers, built-in cost controls & billing safety checklist |
| **[Full Cost Breakdown](docs/COST_BREAKDOWN.md)** | Complete inventory of Always Free, Free-Tier, and Chargeable services across the entire stack |
| **[Security Specification](security_spec.md)** | RBAC invariants & adversarial payload matrix for `firestore.rules` |

---

## Visual Showcase

| Live Multilingual Voice (22 Scheduled Languages + English) | Zero-PII Document Inspection |
| :---: | :---: |
| ![KaamSetu Live Voice Assistant](docs/kaggle/gallery-1-live-voice.jpg) | ![KaamSetu Document Confirmation](docs/kaggle/gallery-2-document-ocr.jpg) |

![KaamSetu End-to-End Architecture](docs/kaggle/gallery-3-architecture.jpg)

---

## Platform Capabilities

### Citizen Experience (Web + React Native Mobile)
- **43 Built-In Schemes Across India:** **6 Central** + **37 State** schemes covering **all 28 States and 8 Union Territories** across 6 sectors (`Agriculture`, `Welfare`, `Health`, `Housing`, `Education`, `Employment`).
- **Live AI Scheme Discovery:** Search for unlisted government schemes (`POST /api/schemes/discover`) using Gemini + Google Search grounding; results are strictly normalized against `firebase-blueprint.json` so checklists render cleanly without errors.
- **23 Languages (RTL Supported):** English + all 22 Scheduled Indian Languages with native-script UI translations, multilingual AI answers, audio transcription, and TTS read-aloud.
- **Two Voice Modes:**
  - **Live Voice:** Hands-free bidirectional 16kHz PCM streaming over `/ws/live` with HMAC-SHA256 ephemeral tokens (`300s` TTL) bridged to **Gemini Live**.
  - **Record & Ask:** Cross-browser `MediaRecorder` capture transcribed and answered with structured follow-up chips + TTS playback.
- **Zero-PII Document Check & Subscriber Vault:** Extracts only non-sensitive fields (name, land holding, district/state, income slab, certificate type) while redacting Aadhaar, PAN, bank account numbers, and OTPs. Paid subscribers can save **verified metadata** (zero raw files/base64 blobs) to their private Document Vault for reuse across schemes.
- **Official `.gov.in` Grounding:** `POST /api/verify-official` checks recent official scheme updates via Google Search grounding with clickable citations (cached in Redis).
- **Guided Intake & Printable Readiness Report:** Step-by-step Q&A produces a deterministic checklist (`ready`, `needs_confirmation`, `check_official`), official portal link, and printable summary.
- **Zero-Token-First Vector Search:** Compact unit-normalized **256-dim TF-IDF** Vector DB resolves routine document/portal questions with zero LLM tokens and enforces demographic filtering (state, gender, education/age) for personal queries.
- **Optional Cloud Sync:** Google Sign-In saves checklist progress to Cloud Firestore (`users/{uid}/sessions/{schemeId}`); signed-out users stay cleanly in session-only memory.

### Owner Admin Console (`admin-web`)
- **Scheme Catalog & Sync:** Create/edit schemes, run grounded live discovery, trigger **token-optimized midnight delta sync** (`POST /api/jobs/sync-schemes`), and rebuild vectors (`POST /api/vectors/build`).
- **Monetization & Feature Gates:** Live control over `Free`, `Plus`, and `CSC Partner` INR pricing (`monthly`/`yearly`), monthly scan/voice limits, feature gates, and up to **30 customizable service-to-plan entitlements**.
- **Data Provider Controls:** Switch between `auto`, `in_memory`, `postgres_pgvector`, and `firestore` modes with live health status, cache TTL tuning, and instant `dataSyncNonce` invalidation.
- **Analytics & Billing Ledger:** Non-PII citizen usage summaries (masked labels & phones), MRR/revenue dashboard, refund updates, and admin grants.
- **Notification Broadcast Console:** Single, multi-select, or broadcast Email/SMS dispatch with daily rate limits and audit logs (`notification_logs`).
- **Backup & Export:** Client JSON/CSV exports plus ready-to-run `gcloud firestore export` commands.

### Companion Mobile App (`mobile-react-native`)
- Built with **Expo SDK 52 / React Native**, synchronized with the Web app's schemes, i18n, monetization tiers, document inspection, voice Q&A, readiness report, and sandbox/Razorpay plan checkout (including verified single-use receipt SMS confirmation).

---

## High-Level Architecture

```text
┌────────────────────────────┐   ┌────────────────────────────┐   ┌────────────────────────────┐
│ Citizen Web (React 19)     │   │ Owner Admin Web (React 19) │   │ Mobile App (Expo / RN)     │
│ Nginx / Vite (:3000)       │   │ Nginx / Vite (:3001)       │   │ iOS & Android              │
└─────────────┬──────────────┘   └─────────────┬──────────────┘   └─────────────┬──────────────┘
              │ REST / WSS /ws/live            │ REST + Bearer Token            │ REST
              └────────────────────────────────┼────────────────────────────────┘
                                               ▼
                        ┌──────────────────────────────────────────────┐
                        │ Java 21 Spring Boot 3.4 API (:8080)          │
                        │ (Node.js server.ts in AI Studio preview)     │
                        │ • Auth Verification & Fail-Closed RBAC       │
                        │ • 3-Path Data Provider (RAM/pgvector/FS)     │
                        │ • Local 256-dim TF-IDF Vector DB + RAG       │
                        │ • Gemini API + Search Grounding + Live Voice │
                        │ • Razorpay Orders, Verify & Receipt Store    │
                        │ • Zero-PII PrivacyGuard + Transient GCS      │
                        └───┬───────────────┬───────────────┬──────────┘
                            │               │               │
             ┌──────────────▼─┐    ┌────────▼───────┐   ┌───▼───────────────────────────┐
             │ Redis 7 Cache  │    │ Cloud Firestore│   │ Notification Microservice     │
             │ Sessions, TTLs,│    │ 12 Collections │   │ Java 21 (:8081)               │
             │ Rate Limits    │    │ + Hardened     │   │ Resend / SMTP / Twilio / MSG91│
             └────────────────┘    │ Security Rules │   └───────────────────────────────┘
                                   └────────────────┘
```

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Citizen Web** | React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons, WebRTC / PCM AudioWorklet |
| **Owner Admin Web** | React 19, TypeScript, Vite, Tailwind CSS v4, Firebase Client SDK, Nginx 1.27 |
| **Mobile App** | React Native `0.76`, Expo `~52`, `expo-av`, `expo-image-picker`, `expo-speech` |
| **Production Backend** | Java 21, Spring Boot `3.4.2`, Maven, WebSocket, Spring Session, Lettuce Redis, Google Gen AI Java SDK, Firestore & GCS SDKs |
| **Preview Host / Gateway** | Node.js 22, Express 4, `ws`, `esbuild`, `tsx` |
| **Notification Service** | Java 21 Spring Boot (`:8081`), Resend HTTPS / SMTP / Twilio / MSG91 |
| **Data & Vector Layer** | Cloud Firestore (12 collections), Redis 7, Optional PostgreSQL + `pgvector`, Local 256-dim TF-IDF Vector DB |
| **AI Models** | `gemini-helium` (text/OCR/discovery), `gemini-3.8-flash-lite-tts`, `gemini-3.5-transcribe`, `gemini-4-live` |
| **Payments** | Razorpay (live HMAC verification & webhooks) + built-in sandbox test flow |
| **Deployment** | Multi-target Dockerfiles, Docker Compose, Google Cloud Build, Artifact Registry, Secret Manager, Cloud Run |

---

## Project Structure

```text
.
├── src/                        # Citizen Web App (13 components, 23 languages, utils + tests)
├── admin-web/                  # Standalone Owner Admin Console (React + Vite + Nginx Dockerfile)
├── mobile-react-native/        # Companion Expo React Native app (7 screens + API client + tests)
├── backend-springboot/         # Primary Java 21 Spring Boot API & Live Voice WebSocket backend
├── notification-service/       # Standalone Java 21 Async Email & SMS microservice (:8081)
├── backend-data/schemes.json   # Canonical 43-scheme catalog (Node preview host)
├── server.ts                   # Node.js/Express preview server & API fallback/proxy
├── serverDataProvider.ts       # 3-path data provider orchestrator (in_memory/pgvector/firestore)
├── serverNotifications.ts      # Token verification, SMS receipts, sync auth, email/SMS dispatch
├── vectorDb.ts                 # 256-dim TF-IDF embedder & demographic routing filter
├── scripts/
│   ├── run-cloudshell.sh       # Full-stack Google Cloud Shell launcher
│   ├── deploy-cloudrun-free.sh # Budget-safe Cloud Run deployer (min=0, max=1) + --teardown
│   └── nightly-sync.mjs        # Token-optimized 00:00 IST delta scheme sync runner
├── deploy/
│   ├── cloudbuild-split.yaml   # Production 3-service Cloud Run CI/CD pipeline
│   ├── cloudrun-*.yaml         # Cloud Run service manifests
│   ├── nginx-spa.conf.template # SPA routing & /healthz config
│   └── DEPLOYMENT.md           # Deployment reference
├── docs/
│   ├── HLD.md                  # Detailed High-Level Design
│   ├── LLD.md                  # Detailed Low-Level Design
│   └── BUILD_COMMANDS.md       # Complete command reference
├── firestore.rules             # ESLint-verified RBAC & schema validation rules
├── firebase-blueprint.json     # Canonical JSON Schema for all 12 Firestore collections
├── security_spec.md            # Security invariants & adversarial payload checklist
├── Dockerfile                  # Multi-target Dockerfile (citizen-web / api-runtime / unified)
├── docker-compose.yml          # Local split stack + unified cloudrun profile
└── cloudbuild.yaml             # Unified single-container Cloud Build pipeline
```

---

## Quick Start

### 1. Google Cloud Shell (Fastest Full Stack)
Works right after a clean `git pull origin main` (auto-resolves public Firebase Web config via `gcloud` or `.env`):
```bash
export GEMINI_API_KEY="your-gemini-api-key"
bash scripts/run-cloudshell.sh
```
Open **Cloud Shell Web Preview**:
- **Citizen Web App:** Port `3000`
- **Owner Admin Console:** Port `3001`
- **Spring Boot API:** Port `8080` (`GET /api/health`)
- **Email Notification Service:** Port `8081` (`GET /health`)

### 2. Local Docker Compose
```bash
cp .env.example .env
# Add GEMINI_API_KEY and optional VITE_FIREBASE_* values
docker compose up --build
```
For the unified single-container Cloud Run image locally:
```bash
docker compose --profile cloudrun up --build
```

### 3. React Native Mobile App (Expo)
```bash
cd mobile-react-native
npm install
EXPO_PUBLIC_API_BASE_URL=http://localhost:8080 npx expo start
```

---

## Production Deployment (Your Own Google Account)

### Step 1 — Create Firebase & GCP Project
1. Create a project in [Firebase Console](https://console.firebase.google.com), enable **Cloud Firestore** (`(default)` in `asia-south1`), and enable **Authentication → Google Sign-In**.
2. Register a **Web App** to obtain its public `apiKey`, `appId`, `messagingSenderId`, and `projectId`.
3. Enable Cloud Run, Cloud Build, Artifact Registry, and Secret Manager on the project:
   ```bash
   gcloud config set project YOUR_NEW_PROJECT_ID
   gcloud services enable run.googleapis.com artifactregistry.googleapis.com cloudbuild.googleapis.com secretmanager.googleapis.com
   ```
4. Store backend secrets in Secret Manager (automatically attached by Cloud Build if present):
   ```bash
   printf '%s' 'YOUR_GEMINI_API_KEY' | gcloud secrets create kaamsetu-gemini-api-key --data-file=-
   printf '%s' "$(openssl rand -hex 32)" | gcloud secrets create kaamsetu-voice-session-secret --data-file=-
   printf '%s' "$(openssl rand -hex 32)" | gcloud secrets create kaamsetu-sync-job-secret --data-file=-
   ```

### Step 2 — Deploy Firestore Rules
```bash
firebase login
firebase deploy --only firestore:rules --project YOUR_NEW_PROJECT_ID
```

### Step 3 — Deploy Split 3-Service Stack to Cloud Run (Mumbai `asia-south1`)
```bash
gcloud builds submit --config deploy/cloudbuild-split.yaml \
  --substitutions=_REGION=asia-south1,_MAX_API_INSTANCES=10,_MAX_CITIZEN_INSTANCES=20,_MAX_ADMIN_INSTANCES=2,_API_MEMORY=1Gi,_FIREBASE_PROJECT_ID=YOUR_NEW_PROJECT_ID,_FIRESTORE_DB_ID='(default)'
```
After deployment:
1. Add the printed `kaamsetu-citizen-web` and `kaamsetu-admin-web` `.run.app` (or custom) hostnames under **Firebase Console → Authentication → Settings → Authorized domains**.
2. Sign in to the Owner Admin Console with the bootstrapped Owner Admin account (`myuniverse1008@gmail.com`) to sync/verify schemes.
3. Optionally schedule **Cloud Scheduler** daily at `00:00 IST` (`18:30 UTC`) calling `POST https://<kaamsetu-api-url>/api/jobs/sync-schemes` with header `X-Sync-Secret`.

### Budget-Safe Trial Deployment (`$0` Idle / Max 1 Instance)
```bash
export GEMINI_API_KEY="your-gemini-api-key"
export VITE_FIREBASE_API_KEY="your-firebase-web-api-key"
export VITE_FIREBASE_PROJECT_ID="YOUR_NEW_PROJECT_ID"
export VITE_FIREBASE_APP_ID="your-firebase-app-id"
export VITE_FIREBASE_MESSAGING_SENDER_ID="your-sender-id"
export VITE_FIREBASE_FIRESTORE_DATABASE_ID="(default)"
bash scripts/deploy-cloudrun-free.sh

# Delete all Cloud Run & Artifact Registry resources immediately afterward:
bash scripts/deploy-cloudrun-free.sh --teardown
```

---

## API Overview

| Group | Endpoints | Auth Policy |
| :--- | :--- | :--- |
| **Catalog & Vectors** | `GET /api/health`, `GET /api/config/monetization`, `GET /api/schemes`, `GET /api/schemes/{id}`, `GET /api/vectors/{stats,search}`, `GET /api/data-provider/{status,bundle}` | Public (cached) |
| **AI & Grounding** | `POST /api/schemes/discover` (IP rate-limited), `POST /api/voice-ask`, `POST /api/chat`, `POST /api/extract-document`, `POST /api/verify-official`, `POST /api/tts`, `POST /api/transcribe` | Public with PII redaction |
| **Live Voice** | `POST /api/voice/session-token`, `WS /ws/live?token=...` | Spring Session HMAC token (`300s` TTL) + strict Origin allowlist |
| **Sessions** | `GET/PUT/DELETE /api/sessions/{schemeId}` | Verified Firebase Bearer (or `anon-<sessionId>` fallback) |
| **Payments** | `GET /api/payments/config`, `POST /api/payments/{create-order,verify,webhook}` | Razorpay HMAC / verified sandbox receipt |
| **Notifications** | `POST /api/notifications/plan-sms` | Verified Firebase Bearer **or** single-use `{txId, orderId}` receipt |
| **Admin & Jobs** | `POST /api/vectors/build`, `POST /api/schemes/sync`, `POST /api/jobs/sync-schemes`, `/api/admin/**`, `POST /api/notifications/{refund-notice,admin-grant}` | Fail-closed: Admin Bearer Token (or `X-Sync-Secret` for sync job) |

See **[docs/LLD.md](docs/LLD.md)** for full request/response contracts and all 12 Cloud Firestore collections.

---

## Verification & Testing

```bash
# Typecheck Citizen & Owner Admin apps
npm run lint
npx --prefix admin-web tsc --noEmit

# Validate Firestore security rules
npx eslint firestore.rules

# Run all 63 unit tests (Web, Admin, Mobile, Vector DB, Data Provider, Notifications)
npx --yes tsx --test \
  admin-web/src/*.test.ts \
  src/utils/*.test.ts \
  serverDataProvider.test.ts \
  serverNotifications.test.ts \
  mobile-react-native/src/data/mobileSync.test.ts \
  vectorDb.test.ts

# Build both SPAs & validate shell scripts
npm run build
npm --prefix admin-web run build
bash -n scripts/run-cloudshell.sh scripts/deploy-cloudrun-free.sh
```

---

## Privacy & Security Highlights

- **Zero Secrets in Git:** Local Firebase config JSONs are gitignored; private backend keys live strictly in `.env` or **Google Cloud Secret Manager**. Public `VITE_FIREBASE_*` values are injected at build time.
- **Automatic PII Redaction:** Client + server regex guards strip Aadhaar, bank account numbers, PAN, and OTPs before AI calls or persistence.
- **Transient Document Processing:** Uploaded files are never written to Firestore and are purged from GCS immediately post-extraction.
- **Hardened RBAC & Fail-Closed Endpoints:** Verified Firebase ID tokens + `/admins/{uid}` RBAC, fail-closed sync jobs, single-use verified payment receipts preventing SMS open relay, strict HTTPS `.gov.in` / `.nic.in` / `.org.in` scheme portal URL rules, and explicit CORS/WebSocket origin allowlists.
- **Safe Email Rendering:** HTML escaping and E.164 phone/email sanitization prevent XSS and header injection.
- *Always review and tailor `firestore.rules`, authorized domains, and Secret Manager IAM roles to your production environment before broad public launch.*
