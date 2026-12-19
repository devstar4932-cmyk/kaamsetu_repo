# KaamSetu

![KaamSetu — Multilingual Civic AI Paperwork Guide](docs/kaggle/thumbnail-card.jpg)

**Voice-first, multilingual AI paperwork preparation assistant for Indian Central & State Government schemes.**

> **Disclaimer:** KaamSetu is an independent AI preparation tool and **not** an official government portal. It helps citizens organize eligibility details and required documents before applying directly on official `.gov.in` portals or at CSC / e-Seva centers.

---

## Visual Showcase

| Live Multilingual Voice (22 Indian Languages) | Zero-PII Document Inspection |
| :---: | :---: |
| ![KaamSetu Live Voice Assistant](docs/kaggle/gallery-1-live-voice.jpg) | ![KaamSetu Document Confirmation](docs/kaggle/gallery-2-document-ocr.jpg) |

![KaamSetu End-to-End Architecture](docs/kaggle/gallery-3-architecture.jpg)

---

## Key Capabilities

- **Backend-Driven Scheme Catalog (43 Schemes):** Dynamically serves schemes across Central Government, all **28 States**, and all **8 Union Territories** via `/api/schemes` with structured intake questions, document checklists, and official `.gov.in` links.
- **22 Scheduled Indian Languages + English:** Native-script UI translations, multilingual AI guidance, cross-browser voice transcription, and natural read-aloud speech synthesis.
- **Real-Time Bidirectional Voice & Q&A:**
  - **Live Voice:** Browser WebRTC 16kHz PCM audio streamed over `/ws/live` with Spring Session HMAC ephemeral token minting (`POST /api/voice/session-token`) bridged to **Gemini Live**.
  - **Record & Ask:** Cross-browser `MediaRecorder` capture transcribed via Gemini audio transcription and answered with structured JSON follow-ups + Gemini TTS playback.
- **Multimodal Document Inspection (Zero-PII):** Extracts only non-sensitive preparation fields (name, land holding, district/state, income slab, certificate type) for citizen confirmation while automatically redacting Aadhaar, PAN, bank account numbers, and OTPs. Transient uploads staged in Google Cloud Storage are immediately purged after extraction.
- **Live Official Rule Grounding:** Uses Gemini with **Google Search grounding** (`POST /api/verify-official`) to check recent official paperwork updates with clickable `.gov.in` citations.
- **Optional Cloud Sync + Memory Fallback:** Authenticated citizens can save non-sensitive checklist progress to **Cloud Firestore** (`users/{uid}/sessions/{schemeId}` secured by ESLint-verified `firestore.rules`); unauthenticated sessions stay cleanly in session-only memory.

---

## Architecture

```text
Browser (React 19 + TypeScript + Vite + Tailwind CSS + WebRTC Mic)
   │
   ├── HTTP /api/* & WebSocket /ws/live
   ▼
Backend (Java 21 + Spring Boot 3.4 + Maven | Node.js/Express Gateway)
   ├── Google Gen AI Java SDK + Gemini Interactions API (Text, Multimodal OCR, Search Grounding, TTS, Transcribe, Live)
   ├── Scheme Catalog Service (classpath:data/schemes.json — 43 schemes)
   ├── Spring Session Ephemeral Token Minting (/api/voice/session-token)
   ├── Cloud Firestore Persistence + Session-Only Memory Fallback
   └── Google Cloud Storage Transient Document Staging (auto-deleted post-OCR)
```

---

## Project Structure

```text
.
├── src/                        # React 19 + TypeScript + Vite + Tailwind CSS frontend
├── server.ts                   # Node.js / Express gateway & AI Studio preview server
├── backend-data/schemes.json   # Canonical 43-scheme catalog (Node gateway)
├── backend-springboot/         # Java 21 + Spring Boot + Maven production backend
│   ├── pom.xml                 # Google Gen AI Java SDK, Firestore, GCS, WebSocket, Spring Session
│   ├── Dockerfile              # glibc JRE 21 production container
│   └── src/main/               # Controllers, Gemini/Catalog/Voice/Firestore/GCS services & schemes.json
├── mobile-react-native/        # Companion Expo React Native client
├── firestore.rules             # Hardened per-user Firestore security rules
├── firebase-blueprint.json     # Firestore schema blueprint
├── Dockerfile                  # Multi-target production Dockerfile (Unified Cloud Run & Node Frontend)
├── docker-compose.yml          # Local & Cloud Shell full-stack orchestration
├── cloudbuild.yaml             # Google Cloud Build -> Artifact Registry -> Cloud Run pipeline
└── deploy/cloudrun-service.yaml
```

---

## Run Locally or in Google Cloud Shell (Docker Compose)

1. Copy `.env.example` to `.env` and set your `GEMINI_API_KEY`:
   ```bash
   cp .env.example .env
   ```
2. Build and start both the **Node.js frontend (`3000`)** and **Java 21 Spring Boot backend (`8080`)**:
   ```bash
   docker compose up --build
   ```
3. Open `http://localhost:3000` (or **Web Preview → Port 3000** in Google Cloud Shell).

To test the unified single-container Google Cloud Run image locally:
```bash
docker compose --profile cloudrun up --build
```

---

## Deploy to Google Cloud Run with Secret Manager

```bash
export PROJECT_ID="your-gcp-project-id"
export REGION="asia-south1"
export GCS_BUCKET="your-transient-gcs-bucket"
export GEMINI_API_KEY="your-gemini-api-key"

gcloud config set project "$PROJECT_ID"

# Enable APIs & create Artifact Registry repo (one-time)
gcloud services enable cloudbuild.googleapis.com run.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com
gcloud artifacts repositories create kaamsetu-images --repository-format=docker --location="$REGION" || true

# Store secrets in Secret Manager
printf '%s' "$GEMINI_API_KEY" | gcloud secrets create kaamsetu-gemini-api-key --data-file=-
openssl rand -hex 32 | tr -d '\n' | gcloud secrets create kaamsetu-voice-session-secret --data-file=-

# Build and deploy
gcloud builds submit --config=cloudbuild.yaml \
  --substitutions="_REGION=${REGION},_GCS_BUCKET=${GCS_BUCKET}"
```

---

## API Overview

| Endpoint | Method | Purpose |
| :--- | :--- | :--- |
| `/api/health` | `GET` | Service health, Gemini SDK readiness, scheme count, storage modes |
| `/api/schemes` | `GET` | Filterable catalog of all 43 Central, State, and UT schemes (`level`, `state`, `sector`, `q`) |
| `/api/schemes/{id}` | `GET` | Full scheme schema, intake questions, and document rules |
| `/api/voice/session-token` | `POST` | Mints short-lived HMAC-SHA256 Spring Session token for Live Voice |
| `/ws/live?token=...` | `WS` | Bidirectional WebRTC PCM <-> Gemini Live audio bridge |
| `/api/voice-ask` | `POST` | Structured multilingual spoken Q&A + follow-ups |
| `/api/chat` | `POST` | Context-aware preparation workspace chat |
| `/api/extract-document` | `POST` | Multimodal PDF/image extraction with PII redaction & transient GCS cleanup |
| `/api/verify-official` | `POST` | Google Search grounded official `.gov.in` rule check |
| `/api/tts` | `POST` | Multilingual Gemini TTS audio generation |
| `/api/transcribe` | `POST` | Cross-browser recorded audio transcription |
| `/api/sessions/{schemeId}` | `GET/PUT/DELETE` | Firestore session sync with session-only memory fallback |

---

## Privacy & Security

- Zero hardcoded secrets: API keys and session secrets live exclusively in environment variables / **Google Cloud Secret Manager**.
- Automatic client + server PII redaction blocks Aadhaar, bank account numbers, and OTPs before AI calls or persistence.
- Uploaded papers are inspected transiently and immediately deleted from GCS upon completion.
- Per-user Firestore isolation is enforced via `firestore.rules` (always review and tailor security rules to your production environment before broad release).
