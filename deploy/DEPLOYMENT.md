# KaamSetu Split Architecture & Independent Scaling Guide

KaamSetu is structured into **independently deployable services** backed by **Java 21 Spring Boot** and **Cloud Firestore** (`ai-studio-a6ed21b6-4a35-47d1-aa8a-b47607f72c00`):

| Tier | Stack & Directory | Default Local Port | Cloud Run Scaling |
| --- | --- | --- | --- |
| **Backend API, Cron Sync & Live Voice** | **Java 21 Spring Boot** (`./backend-springboot`) | `8080` | `min 0 / max 20`, `1Gi RAM` |
| **Database** | **Cloud Firestore** (`ai-studio-a6ed21b6-4a35-47d1-aa8a-b47607f72c00`) | Cloud-managed | Serverless auto-scale |
| **Citizen Web Frontend** | **React JS + Vite + Nginx** (root, `Dockerfile --target citizen-web`) | `3000` | `min 0 / max 50`, `256Mi RAM` |
| **Owner Admin Web App** | **React JS + Vite + Nginx** (`./admin-web`) | `3001` | `min 0 / max 3`, `256Mi RAM` |
| **Mobile App** | **React Native (Expo)** (`./mobile-react-native`) | Expo Metro (`EXPO_PUBLIC_API_BASE_URL`) | Native iOS / Android builds |

> **Note about `server.ts` (Node.js):** The AI Studio live preview environment runs in a Node.js container without a JVM, so `server.ts` exists solely as the Vite dev-preview host & proxy (`SPRING_BOOT_URL` proxies all `/api/*` calls directly to Spring Boot). All Docker Compose and Google Cloud Run production deployments use **Java 21 Spring Boot** (`./backend-springboot/Dockerfile`) as the backend.

## 1. Local Docker Compose (Spring Boot + Citizen React + Owner Admin React)

```bash
docker compose up --build
```

- **Spring Boot Backend API**: `http://localhost:8080/api/health`
- **Citizen Web App (React JS)**: `http://localhost:3000`
- **Owner Admin App (React JS)**: `http://localhost:3001`

## 2. Mobile App (React Native)

```bash
cd mobile-react-native
npm install
EXPO_PUBLIC_API_BASE_URL=http://localhost:8080 npx expo start
```

## 3. Budget-Safe Zero-Bill Cloud Run Deploy ($0 Idle / Max 1 Instance)

Ideal for temporary trial credits (`min-instances=0`, `max-instances=1`, `--cpu-throttling`, auto-resolved Firebase Web config):

```bash
export GEMINI_API_KEY="your-gemini-api-key"
bash scripts/deploy-cloudrun-free.sh
```

To remove all Cloud Run services and container images immediately after testing:

```bash
bash scripts/deploy-cloudrun-free.sh --teardown
```

## 4. Deploy & Scale Split Services on Google Cloud Run

```bash
gcloud builds submit --config deploy/cloudbuild-split.yaml \
  --substitutions=_REGION=asia-south1
```

Both `cloudbuild.yaml` and `deploy/cloudbuild-split.yaml` automatically resolve public `VITE_FIREBASE_*` build args and `FIREBASE_WEB_API_KEY` from Cloud Build substitutions or the Firebase Management API. After deploying, add your deployed `.run.app` domains to **Firebase Console → Authentication → Settings → Authorized domains** so Google Sign-In works across those origins.
