# KaamSetu Mobile App (React Native / Expo)

Native mobile client synced with the KaamSetu web application (`Home Hub`, `Scheme Directory`, `Guided Intake`, `Document Confirmation`, `Voice Assistant`, `Readiness Report`, and `KaamSetu Plans`). Connects directly to the **KaamSetu Node Express** backend (`:3000`, using **Path A In-Memory**, **PostgreSQL + pgvector**, or **Cloud Firestore** via `/api/data-provider/bundle`) with automatic fallback to **Spring Boot** (`:8080`).

## Features Synced with Web App

- **Path A Fast Data Sync & Offline Cache**: Loads `/api/data-provider/bundle` with `syncNonce` + `ttlMinutes` caching in `expo-file-system` so catalogs & Admin monetization updates stay synced offline/online.
- **Scheme Directory**: All 28 Indian States & 8 Union Territories, 6 Sector filters, verified dates, server-side vector search (`/api/vectors/search`) with offline 256-dim TF-IDF fallback, and live missing-scheme discovery (`/api/schemes/discover`).
- **Guided Intake & Readiness Evaluation**: Interactive question flow with Live Preparation Snapshot and deterministic `evaluateMobileChecklist` scoring.
- **Document Confirmation & Zero-PII Vault**: Camera/Gallery scan, "Try sample paper", audio excerpt readout, document categories, and persistent local Vault with automatic Aadhaar/PAN/bank-number redaction.
- **Voice Assistant & Plans**: 23 Indian languages, Record & Ask + Live Voice WebSocket streaming, Razorpay sandbox checkout, and SMS/Email receipt preferences.

## Quick Start

1. **Start the KaamSetu Node Express backend** (recommended, port `3000`) or Spring Boot (`8080`):
   ```bash
   npm run dev
   ```

2. **Start the Expo mobile app**:
   ```bash
   cd mobile-react-native
   npm install
   npx expo start
   ```
   - Android emulator automatically tries `http://10.0.2.2:3000` (then `:8080`).
   - iOS simulator automatically tries `http://localhost:3000` (then `:8080`).
   - Physical devices can set `EXPO_PUBLIC_API_BASE_URL` or tap **Server URL** on the Home screen to connect over LAN.
