# KaamSetu — Gemini API Pricing, Free vs. Paid Tiers & Cloud Cost Guide

Keep this guide handy when setting up **`GEMINI_API_KEY`** and **Google Cloud Run** on your own production account (`myuniverse1008@gmail.com`).

> **Note:** Exact per-token rates evolve over time. Always verify current pricing on the [Google Gemini API Pricing](https://ai.google.dev/gemini-api/docs/pricing) and [Cloud Run Pricing](https://cloud.google.com/run/pricing) pages before launching publicly.

---

## 1. Gemini Capabilities Used in KaamSetu (Runtime vs. Skills)

- **`.github/skills/` & `.github/agents/`** are **developer / AI-assistant Markdown guides only** — the running app does **not** load or pay for them at runtime.
- The running app calls these Gemini API endpoints directly in `server.ts`, `GeminiService.java`, and `LiveVoiceWebSocketHandler.java`:

| Capability in KaamSetu | Free Tier (Google AI Studio) | Paid Tier (Pay-As-You-Go / Production) |
| :--- | :--- | :--- |
| **Local 256-dim TF-IDF Vector DB** | **$0 (always free)** | **$0 (always free — runs locally in RAM/browser)** |
| **Interactions API (`gemini-helium`)**<br>Q&A, chat, OCR, discovery, delta sync | **$0** (strict RPM/RPD limits; prompts may be used by Google to improve products) | **Chargeable** per 1M input/output tokens (private — data is **not** used to train models) |
| **Google Search Grounding**<br>`/api/verify-official`, `/api/schemes/discover`, nightly delta sync | **Not available / restricted** | **5,000 free search requests/month** (shared across eligible Gemini 3+ models), then **$14 per 1,000 requests** *(each prompt may trigger multiple search queries)* |
| **Speech & Audio**<br>`gemini-3.5-transcribe` & `gemini-3.8-flash-lite-tts` | **$0** within free tier quotas | **Chargeable** based on audio input/output tokens or duration |
| **Live Voice (`gemini-4-live`)**<br>Bidirectional WebSocket `/ws/live` | **$0** within free tier rate limits | **Chargeable** based on streaming audio & text token rates |
| **Optional `gemini-embedding-2` Upgrade** | **$0** within free limits (where supported) | **Chargeable** per 1M input tokens (only triggered manually via `POST /api/vectors/build`) |

---

## 2. Which Tier Should You Use?

- **Development / Private QA / Trial Cloud Run:**
  - **Free Tier `GEMINI_API_KEY`** is fine for testing non-sensitive dummy schemes and checklists.
  - Keep **Sandbox Payments** (leave `RAZORPAY_*` empty) and **Log-Only Notifications** (leave `RESEND_API_KEY`, `TWILIO_*`, `MSG91_*` empty).
- **Public Production Launch:**
  - Switch to a **Paid Tier `GEMINI_API_KEY`** for:
    1. **Data privacy** (citizen prompts/documents are not used for model training).
    2. **Google Search Grounding** (live `.gov.in` official rule verification and scheme discovery).
    3. **Higher production rate limits** (no frequent `429` throttling).

---

## 3. Built-In Cost Controls (Already Implemented in KaamSetu)

| Control | Where It Lives | How It Saves Money |
| :--- | :--- | :--- |
| **Zero-Token Vector Search First** | `vectorDb.ts`, `SchemeVectorService.java` | Answers routine factual document/portal questions locally with **0 Gemini tokens**. |
| **Compact ID-Only Nightly Delta Sync** | `scripts/nightly-sync.mjs`, `SchemeSyncScheduler.java` | Sends only compact scheme IDs (~99% fewer input tokens) and caps new schemes (`max-new-per-run=3`). |
| **Redis / In-Memory Response Caching** | `RedisCacheService.java`, `application.yml` | Caches scheme catalog (`300s`), config (`60s`), AI replies (`1800s`), and official `.gov.in` grounding checks (`3600s`). |
| **IP Rate Limit on Scheme Discovery** | `server.ts` / backend | Limits public `POST /api/schemes/discover` to `8` requests per `10 min` per IP. |
| **Monthly Free-Plan Quotas & Gates** | `/app_config/monetization` (Owner Admin) | Caps free scans/voice queries and lets you gate high-cost features (`gateLiveVoice`, `gateOfficialVerify`, `gateDocumentScan`). |
| **Daily Email & SMS Limits** | `NotificationRateLimiter.java`, `serverNotifications.ts` | Default max `500` global / `5` per recipient per day. |
| **Zero-Idle Cloud Run Scaling** | `cloudbuild.yaml`, `deploy/cloudbuild-split.yaml`, `scripts/deploy-cloudrun-free.sh` | Uses `--min-instances=0` and `--cpu-throttling` so idle time costs **$0**. |

---

## 4. Production Billing Safety Checklist (On Your Own GCP Account)

1. **Set a GCP Billing Budget & Alert** in **Billing → Budgets & alerts** (for example: alert at `$5`, `$15`, and `$30` monthly thresholds).
2. **Start with conservative Cloud Run caps:**
   - Trial/staging: `min-instances=0`, `max-instances=1`, `512Mi` RAM (`scripts/deploy-cloudrun-free.sh`).
   - Early production: `_MAX_API_INSTANCES=3`, `_MAX_CITIZEN_INSTANCES=5`, `_MAX_ADMIN_INSTANCES=1` in `deploy/cloudbuild-split.yaml`.
3. **Keep `local-tfidf-256` Vector DB as default** — only run `gemini-embedding-2` if you specifically need semantic multimodal embeddings.
4. **Watch the two fastest-growing Gemini costs:**
   - **Google Search Grounding** (`/api/verify-official`, `/api/schemes/discover`) — keep Redis caching enabled (`3600s+`) and rate limits active.
   - **Live Voice (`gemini-4-live`)** — keep `gateLiveVoice` enabled on the Free tier so only paid users or limited quotas stream long live audio sessions.
5. **Tear down temporary test projects immediately** (`bash scripts/deploy-cloudrun-free.sh --teardown`) so Artifact Registry images and services don't linger.
6. **Keep Owner Admin credentials safe:** Verify `myuniverse1008@gmail.com` is configured in `firestore.rules` on your new project (`firebase deploy --only firestore:rules --project YOUR_NEW_PROJECT_ID`).
