# KaamSetu — Complete Cost Breakdown (What Is Free vs. What Is Chargeable)

Use this document before deploying KaamSetu to your own Google Cloud & Firebase account so you know **every service**, whether it costs **$0**, has a **free tier**, or is **chargeable**, and how to prevent unexpected bills.

> **Disclaimer:** Cloud and vendor pricing changes periodically. Always confirm exact rates on each provider's official pricing page and set **GCP Billing Budget Alerts** (`$5 / $15 / $30`) before exposing a public URL.

---

## 1. Always Free ($0 — Runs Locally, Open-Source, or Built-In)

| Component | Used For | Cost |
| :--- | :--- | :--- |
| **React 19 + Vite + Tailwind + Nginx** | Citizen Web (`kaamsetu-citizen-web`) & Owner Admin (`kaamsetu-admin-web`) UI code | **$0** (software itself; hosting covered in §2) |
| **Java 21 Spring Boot + Maven** | Primary backend API & notification service code | **$0** (software itself; hosting covered in §2) |
| **Node.js 22 + Express (`server.ts`)** | Preview host / optional gateway | **$0** |
| **React Native / Expo SDK 52** | Mobile app codebase (`mobile-react-native`) | **$0** (store publishing fees listed in §4) |
| **Local 256-dim TF-IDF Vector DB** | Zero-token scheme & document search (`vectorDb.ts`, `SchemeVectorService.java`) | **$0** (runs in RAM / browser; 0 LLM tokens) |
| **Built-in 43-Scheme Catalog (`schemes.json`)** | Central + 28 States + 8 UTs seed data | **$0** |
| **23-Language UI Translations** | English + 22 Scheduled Indian Languages static bundles | **$0** |
| **Client & Server Zero-PII Redaction** | `PrivacyGuard.java` & `documentVaultLogic.ts` regex scrubbing | **$0** |
| **In-Memory Caching Fallback** | Cache & `pendingSmsReceipts` when Redis is unset | **$0** |
| **Sandbox Payment Mode** | Test checkout (`test_upi`, `test_card`) when Razorpay keys are unset | **$0** |
| **Log-Only Email & SMS Mode** | Safe test dispatch when Resend/SMTP/Twilio/MSG91 keys are unset | **$0** |
| **`.github/skills/` & `.github/agents/`** | Developer & AI coding-assistant Markdown guides (not loaded at runtime) | **$0** |
| **Google Cloud Shell** | Temporary dev/demo launcher (`scripts/run-cloudshell.sh`) | **$0** (within free weekly Cloud Shell quota) |
| **Docker & Docker Compose (Local)** | Local container testing on your own machine | **$0** |

---

## 2. Free Tier First, Then Chargeable (Pay-As-You-Go)

| Service | Free Allowance (Typical) | When You Get Charged | KaamSetu Control |
| :--- | :--- | :--- | :--- |
| **Google Cloud Run** | Monthly free tier for vCPU-seconds, GiB-seconds & requests | Active request CPU/RAM time beyond free tier; **idle = $0** with `min-instances=0` | `min-instances=0`, `--cpu-throttling`, capped `max-instances` |
| **Cloud Build** | Free build-minutes per day on default pool | Extra build minutes or larger machine types (e.g., `E2_HIGHCPU_8` in `deploy/cloudbuild-split.yaml` is billed per minute) | Build only on release; use unified `cloudbuild.yaml` for cheap tests |
| **Artifact Registry** | Small free storage allowance (typically 0.5 GB/month) | Stored Docker image GB/month beyond free tier | Delete old image tags or run `scripts/deploy-cloudrun-free.sh --teardown` |
| **Cloud Firestore** | Daily free reads, writes, deletes & 1 GiB storage (reset midnight Pacific) | Reads/writes/storage/network egress exceeding daily free caps | Bounded queries (`limit(150)`), Path A in-memory/Redis caching, single `/api/data-provider/bundle` fetch |
| **Firebase Authentication** | Google Sign-In free for standard MAU volume | Only at very high MAU or if SMS/Phone Auth or Identity Platform upgrades are enabled | KaamSetu uses **Google Sign-In only** (no paid SMS OTP login) |
| **Secret Manager** | Free allotment of active secret versions & access operations | Additional active secret versions & API accesses beyond free tier | Store only 3 core secrets (`gemini`, `voice-session`, `sync-job`) |
| **Cloud Scheduler** | Free up to 3 jobs per billing account | Additional cron jobs beyond 3 | Needs only **1 job** (daily `00:00 IST` sync) |
| **Cloud Logging & Monitoring** | Monthly free ingestion allowance | Heavy debug logs beyond free GB/month | Keep production log levels at `INFO`/`WARN` |
| **Google Cloud Storage (GCS)** | Small free regional allowance in eligible US regions; **not free** in `asia-south1` | Stored GB + operations + egress | **Optional** — omit `GCS_BUCKET_NAME` to process OCR in RAM for **$0** |
| **Gemini API — Interactions (`gemini-helium`)** | Free Tier available with strict rate limits *(data may be used to improve models)* | **Paid Tier:** billed per 1M input/output tokens *(private — not used for training)* | Zero-token Vector DB intercepts routine queries first; Redis caches AI replies (`1800s`) |
| **Gemini Speech & Audio** (`gemini-3.5-transcribe`, `gemini-3.8-flash-lite-tts`) | Free Tier within rate limits | **Paid Tier:** billed per audio token / duration | Monthly free-plan voice quotas via Owner Admin |
| **Gemini Live Voice** (`gemini-4-live`) | Free Tier within rate limits | **Paid Tier:** billed per streaming audio/text token rates | `gateLiveVoice` toggle in Owner Admin; `300s` idle timeout |
| **Optional `gemini-embedding-2`** | Free Tier where supported | **Paid Tier:** billed per 1M input tokens | Off by default (`local-tfidf-256` used instead) |
| **Resend (Email)** | Free tier with daily/monthly email cap | Paid plan when sending higher email volume | Daily limiter (`500` global / `5` per recipient); `log-only` if unset |
| **GitHub Actions** | Free minutes on public repos (and free allowance on private) | Overage minutes on private repos | `nightly-scheme-sync.yml` runs once/day (~seconds) |
| **Firebase Hosting** *(optional)* | Free Spark storage & daily transfer tier | Beyond Spark bandwidth/storage limits | Optional alternative for hosting Citizen/Admin static SPAs |

---

## 3. Chargeable / External Services (Only If You Turn Them On)

| Service | Pricing Model | Required for Core App? |
| :--- | :--- | :--- |
| **Google Search Grounding** (Gemini `/api/verify-official`, `/api/schemes/discover`, nightly delta sync) | **Paid Tier only:** typically 5,000 free requests/month (Gemini 3+), then **~$14 per 1,000 search queries** *(one prompt can trigger multiple queries)* | Optional (cached `3600s` in Redis; IP rate-limited) |
| **Google Cloud Memorystore (Redis)** | **Always billed hourly** while provisioned (no free tier) | **No** — omit `REDIS_HOST` on Cloud Run to use free in-memory fallback, or run Redis free inside local Docker Compose |
| **Cloud SQL / Managed PostgreSQL (`pgvector`)** | **Billed continuously** (except specific scale-to-zero dev offers) | **No** — optional Path B; Firestore + Path A covers production |
| **Razorpay Payment Gateway** | Transaction fee per successful paid checkout (typically ~2% + GST in India) | **No** — runs free in sandbox mode until live keys are added |
| **Twilio / MSG91 (SMS)** | Charged **per SMS sent** (+ DLT registration fees in India for MSG91) | **No** — runs free in `log-only` mode until keys are added |
| **Gmail SMTP / Custom SMTP Relay** | Free within personal account limits, or billed per volume (SES / SendGrid) | **No** — optional alternative to Resend |
| **Custom Domain Name** | Annual domain registrar fee (SSL/TLS on Cloud Run & Firebase Hosting is free) | **No** — `.run.app` URLs are free |

---

## 4. Mobile App Store Publishing Fees (Optional — Expo / React Native)

| Item | Typical Cost | Notes |
| :--- | :--- | :--- |
| **Expo EAS Build** | Free tier (limited monthly builds) → paid plans for higher volume | Only needed to produce APK/AAB/IPA binaries |
| **Google Play Developer Account** | One-time fee ($25 USD) | Only to publish on Google Play Store |
| **Apple Developer Program** | Annual fee ($99 USD/year) | Only to publish on Apple App Store |

---

## 5. Minimum-Cost Setup Recipes

### Recipe A — **$0 / Near-$0 Dev, Demo & Testing**
- Cloud Run unified container (`scripts/deploy-cloudrun-free.sh`: `min=0`, `max=1`, `512Mi`, `--cpu-throttling`)
- Free Tier `GEMINI_API_KEY`
- Firestore free tier + `local-tfidf-256` Vector DB
- **Leave unset:** `REDIS_HOST`, `GCS_BUCKET_NAME`, `DATABASE_URL`, `RAZORPAY_*`, `RESEND_API_KEY`, `TWILIO_*`, `MSG91_*`
- Run `bash scripts/deploy-cloudrun-free.sh --teardown` when finished testing.

### Recipe B — **Lean Public Production (Lowest Monthly Bill)**
- Split 3-service Cloud Run (`deploy/cloudbuild-split.yaml`) in `asia-south1` with `min-instances=0`, low `max-instances` (`API: 3`, `Citizen: 5`, `Admin: 1`)
- **Paid Tier `GEMINI_API_KEY`** (data privacy + Search Grounding) with **GCP Billing Budget Alert** (`$5 / $15 / $30`)
- Keep **in-memory Redis fallback** (`REDIS_HOST` unset) and **in-RAM OCR** (`GCS_BUCKET_NAME` unset) until traffic justifies Memorystore/GCS
- Keep `local-tfidf-256` Vector DB default and keep `gateLiveVoice` enabled on the Free plan
- Turn on **Razorpay** & **Resend/MSG91** only when launching paid subscriptions
