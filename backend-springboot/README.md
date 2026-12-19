# KaamSetu Spring Boot Backend (Java 21 + Maven + Cloud Run)

Production Java 21 Spring Boot backend implementing KaamSetu's full architecture:

- **Backend-driven Scheme Catalog**: All **43 Central, State, and UT government schemes** served dynamically from `classpath:data/schemes.json` (`GET /api/schemes`, `GET /api/schemes/{id}`).
- **Google Gen AI Java SDK + Gemini APIs**: Official `com.google.genai:google-genai` SDK + Gemini Interactions API for voice Q&A, chat, multimodal document OCR, Google Search grounding, Gemini TTS, and audio transcription.
- **Real-Time Voice**: Browser WebRTC + Spring Session HMAC ephemeral token minting (`POST /api/voice/session-token`) + `/ws/live` WebSocket bridge to Gemini Live (`gemini-4-live`).
- **Persistence**: Google Cloud Firestore (`users/{uid}/sessions/{schemeId}`) with automatic session-only in-memory fallback when unauthenticated or when GCP credentials are not set.
- **Storage**: Google Cloud Storage transient document staging with guaranteed immediate deletion after OCR extraction (zero permanent PII storage), falling back to transient in-memory buffers when `GCS_BUCKET_NAME` is unset.

## Local Development

```bash
export GEMINI_API_KEY="your_gemini_api_key"
export VOICE_SESSION_SECRET="$(openssl rand -hex 32)"
mvn spring-boot:run
```

## Deploy to Google Cloud Run with Secret Manager

```bash
# 1. Store secrets in Secret Manager
printf '%s' "$GEMINI_API_KEY" | gcloud secrets create kaamsetu-gemini-api-key --data-file=-
openssl rand -hex 32 | gcloud secrets create kaamsetu-voice-session-secret --data-file=-

# 2. Build & deploy unified React 19 + Spring Boot container via Cloud Build
gcloud builds submit --config=cloudbuild.yaml \
  --substitutions=_REGION=asia-south1,_GCS_BUCKET=your-transient-bucket
```
