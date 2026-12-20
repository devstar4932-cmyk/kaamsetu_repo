# KaamSetu — Complete Build, Test, Container & Deployment Commands

This document lists every command used to install dependencies, build, typecheck, test, lint Firestore rules, run locally, containerize, and deploy KaamSetu to Google Cloud Run and Firebase.

> **Security Note:** Never paste real API keys, private service account files, or secrets into Git. Export secrets in your shell, keep them in a gitignored `.env`, or store them in Google Cloud Secret Manager.

---

## 1. Install Dependencies

### Citizen Web App & Dev Server (root)
```bash
npm ci --legacy-peer-deps
# Or, when package-lock.json is absent or updating dependencies:
npm install --legacy-peer-deps
```

### Owner Admin Web App (`./admin-web`)
```bash
npm --prefix admin-web ci
# Or:
npm --prefix admin-web install
```

### React Native Mobile App (`./mobile-react-native`)
```bash
cd mobile-react-native && npm install
```

### Java 21 Spring Boot Backend (`./backend-springboot`)
```bash
cd backend-springboot && mvn -B -q dependency:go-offline
```

### Java 21 Email Notification Microservice (`./notification-service`)
```bash
cd notification-service && mvn -B -q dependency:go-offline
```

---

## 2. Local Development Commands

### Run Full Stack in Google Cloud Shell (Recommended for Quick Dev)
Runs Redis 7, Email Notification Microservice (`:8081`), Java 21 Spring Boot (`:8080`), Citizen Web (`:3000`), and Owner Admin Web (`:3001`):
```bash
export GEMINI_API_KEY="your-gemini-api-key"
bash scripts/run-cloudshell.sh
```

### Run Individual Services Locally
```bash
# Citizen Web + Express preview host (port 3000; proxies /api when SPRING_BOOT_URL is set)
npm run dev

# Citizen Web pure Vite dev server (port 3000)
npx vite --port 3000 --host 0.0.0.0

# Owner Admin Web (port 3001)
npm --prefix admin-web run dev

# Java 21 Spring Boot Backend (port 8080)
cd backend-springboot && PORT=8080 mvn -q spring-boot:run

# Java 21 Email Notification Microservice (port 8081)
cd notification-service && PORT=8081 mvn -q spring-boot:run

# React Native Mobile App (Expo)
cd mobile-react-native && EXPO_PUBLIC_API_BASE_URL=http://localhost:8080 npx expo start
# Platform-specific shortcuts:
cd mobile-react-native && npm run android
cd mobile-react-native && npm run ios
cd mobile-react-native && npm run web
```

---

## 3. Build & Bundle Commands

### Citizen Web SPA (`./dist`)
```bash
npm run build
```
*(Runs `vite build`)*

### Node.js Production Server Bundle (`dist/server.mjs`)
Used by the `api-runtime` and `frontend-runtime` Docker targets:
```bash
npx esbuild server.ts \
  --bundle \
  --platform=node \
  --format=esm \
  --target=node22 \
  --packages=external \
  --outfile=dist/server.mjs
```

### Owner Admin Web SPA (`./admin-web/dist`)
```bash
npm --prefix admin-web run build
```

### Java 21 Spring Boot Backend JAR
```bash
cd backend-springboot && mvn -B -DskipTests clean package
```

### Java 21 Email Notification Microservice JAR
```bash
cd notification-service && mvn -B -q clean package -DskipTests
```

### Clean Build Artifacts
```bash
npm run clean
```
*(Runs `rm -rf dist server.js`)*

---

## 4. Typecheck, Lint & Unit Tests

### TypeScript Typecheck
```bash
# Citizen Web & server root
npm run lint
# (runs: tsc --noEmit)

# Owner Admin Web
npx --prefix admin-web tsc --noEmit
```

### Firestore Security Rules ESLint Check
```bash
npx eslint firestore.rules
```

### Shell Script Syntax Check
```bash
bash -n scripts/run-cloudshell.sh scripts/deploy-cloudrun-free.sh
```

### Unit Tests (`node:test` via `tsx`)
```bash
npx --yes tsx --test \
  admin-web/src/*.test.ts \
  src/utils/*.test.ts \
  serverDataProvider.test.ts \
  serverNotifications.test.ts \
  mobile-react-native/src/data/mobileSync.test.ts \
  vectorDb.test.ts
```

### Server Bundle Smoke Check (Non-Destructive)
```bash
npx esbuild server.ts \
  --bundle \
  --platform=node \
  --format=esm \
  --target=node22 \
  --packages=external \
  --outfile=/tmp/server-check.mjs && rm -f /tmp/server-check.mjs
```

### Local Preview & Preview Build
```bash
npm run preview
npm --prefix admin-web run preview
```

---

## 5. Docker & Docker Compose Commands

### Local Full-Stack Compose (Split Services)
Starts `redis`, `notification-service` (`:8081`), `backend` (`:8080`), `citizen-web` (`:3000`), and `admin-web` (`:3001`):
```bash
docker compose up --build
```

### Local Unified Single-Container Compose Profile
```bash
docker compose --profile cloudrun up --build
```

### Build Individual Docker Images
```bash
# 1. Unified production container (React 19 SPA embedded inside Java 21 Spring Boot)
docker build -t kaamsetu .

# 2. Standalone Citizen Web (Nginx static container)
docker build --target citizen-web \
  --build-arg VITE_API_BASE_URL=https://YOUR_API_URL \
  --build-arg VITE_FIREBASE_API_KEY="$VITE_FIREBASE_API_KEY" \
  --build-arg VITE_FIREBASE_AUTH_DOMAIN="$VITE_FIREBASE_AUTH_DOMAIN" \
  --build-arg VITE_FIREBASE_PROJECT_ID="$VITE_FIREBASE_PROJECT_ID" \
  --build-arg VITE_FIREBASE_STORAGE_BUCKET="$VITE_FIREBASE_STORAGE_BUCKET" \
  --build-arg VITE_FIREBASE_MESSAGING_SENDER_ID="$VITE_FIREBASE_MESSAGING_SENDER_ID" \
  --build-arg VITE_FIREBASE_APP_ID="$VITE_FIREBASE_APP_ID" \
  --build-arg VITE_FIREBASE_FIRESTORE_DATABASE_ID="$VITE_FIREBASE_FIRESTORE_DATABASE_ID" \
  -t kaamsetu-citizen-web .

# 3. Standalone Node.js API & WebSocket container (optional)
docker build --target api-runtime -t kaamsetu-api-node .

# 4. Standalone Node.js frontend/proxy runtime (optional)
docker build --target frontend-runtime -t kaamsetu-frontend .

# 5. Standalone Java 21 Spring Boot backend
docker build -t kaamsetu-backend-spring ./backend-springboot

# 6. Standalone Owner Admin Web (Nginx static container)
docker build \
  --build-arg VITE_API_BASE_URL=https://YOUR_API_URL \
  --build-arg VITE_CITIZEN_APP_URL=https://YOUR_CITIZEN_URL \
  --build-arg VITE_FIREBASE_API_KEY="$VITE_FIREBASE_API_KEY" \
  --build-arg VITE_FIREBASE_AUTH_DOMAIN="$VITE_FIREBASE_AUTH_DOMAIN" \
  --build-arg VITE_FIREBASE_PROJECT_ID="$VITE_FIREBASE_PROJECT_ID" \
  --build-arg VITE_FIREBASE_STORAGE_BUCKET="$VITE_FIREBASE_STORAGE_BUCKET" \
  --build-arg VITE_FIREBASE_MESSAGING_SENDER_ID="$VITE_FIREBASE_MESSAGING_SENDER_ID" \
  --build-arg VITE_FIREBASE_APP_ID="$VITE_FIREBASE_APP_ID" \
  --build-arg VITE_FIREBASE_FIRESTORE_DATABASE_ID="$VITE_FIREBASE_FIRESTORE_DATABASE_ID" \
  -t kaamsetu-admin-web ./admin-web

# 7. Standalone Java 21 Email Notification Microservice
docker build -t kaamsetu-notification-service ./notification-service
```

---

## 6. Firebase Setup & Rules Deployment

```bash
# Authenticate and deploy Firestore security rules to your own Firebase project
firebase login
firebase deploy --only firestore:rules --project YOUR_NEW_PROJECT_ID
```

*(Note: After deploying Cloud Run services, add your live `.run.app` or custom domain hostnames under **Firebase Console → Authentication → Settings → Authorized domains** so Google Sign-In works.)*

---

## 7. Google Cloud Setup, Secrets & Production Deployment

### Authenticate & Select Your Project
```bash
gcloud auth login
gcloud config set project YOUR_NEW_PROJECT_ID
```

### Enable Required APIs
```bash
gcloud services enable \
  run.googleapis.com \
  artifactregistry.googleapis.com \
  cloudbuild.googleapis.com \
  secretmanager.googleapis.com \
  --project=YOUR_NEW_PROJECT_ID
```

### Create Secret Manager Secrets (Optional, Auto-Attached by Cloud Build)
```bash
printf '%s' 'YOUR_GEMINI_API_KEY' | gcloud secrets create kaamsetu-gemini-api-key --data-file=-
printf '%s' "$(openssl rand -hex 32)" | gcloud secrets create kaamsetu-voice-session-secret --data-file=-
printf '%s' "$(openssl rand -hex 32)" | gcloud secrets create kaamsetu-sync-job-secret --data-file=-
```

### Option A — Split 3-Service Production Deploy (Recommended)
Deploys `kaamsetu-api` (Spring Boot), `kaamsetu-citizen-web` (Nginx SPA), and `kaamsetu-admin-web` (Nginx SPA), automatically resolves public Firebase Web config, and locks CORS to the deployed frontend URLs:
```bash
gcloud builds submit --config deploy/cloudbuild-split.yaml \
  --substitutions=_REGION=asia-south1,_MAX_API_INSTANCES=10,_MAX_CITIZEN_INSTANCES=20,_MAX_ADMIN_INSTANCES=2,_API_MEMORY=1Gi,_FIREBASE_PROJECT_ID=YOUR_NEW_PROJECT_ID,_FIRESTORE_DB_ID='(default)'
```

### Option B — Unified Single-Container Budget-Safe Deploy ($0 Idle / Max 1 Instance)
Ideal for temporary trial credits (`min-instances=0`, `max-instances=1`, `512Mi RAM`, CPU throttled):
```bash
chmod +x scripts/deploy-cloudrun-free.sh
export GEMINI_API_KEY="your-gemini-api-key"
export VITE_FIREBASE_API_KEY="your-firebase-web-api-key"
export VITE_FIREBASE_PROJECT_ID="YOUR_NEW_PROJECT_ID"
export VITE_FIREBASE_APP_ID="your-firebase-app-id"
export VITE_FIREBASE_MESSAGING_SENDER_ID="your-sender-id"
export VITE_FIREBASE_FIRESTORE_DATABASE_ID="(default)"
bash scripts/deploy-cloudrun-free.sh
```

To delete the Cloud Run service and Artifact Registry repository immediately afterward:
```bash
bash scripts/deploy-cloudrun-free.sh --teardown
```

### Option C — Direct Unified Cloud Build Submission (`cloudbuild.yaml`)
```bash
gcloud builds submit --config cloudbuild.yaml \
  --substitutions=_REGION=asia-south1,_SERVICE=kaamsetu,_REPO=kaamsetu-images,_FIRESTORE_DB='(default)',_FIREBASE_PROJECT_ID=YOUR_NEW_PROJECT_ID
```

---

## 8. Nightly Scheme Sync & Database Export Commands

### Run Nightly Scheme Sync Manually
```bash
KAAMSETU_API_URL="https://YOUR_API_URL" \
SYNC_JOB_SECRET="your-sync-job-secret" \
MAX_NEW_SCHEMES=3 \
node scripts/nightly-sync.mjs
```

### Verify Endpoint Auth Fail-Closed Checks
```bash
# Privileged endpoints must return 401 without valid auth/secret
curl -s -o /dev/null -w "POST /api/vectors/build: %{http_code}\n" -X POST http://localhost:3000/api/vectors/build
curl -s -o /dev/null -w "POST /api/jobs/sync-schemes: %{http_code}\n" -X POST http://localhost:3000/api/jobs/sync-schemes
curl -s -o /dev/null -w "POST /api/notifications/refund-notice: %{http_code}\n" -X POST -H "Content-Type: application/json" -d '{"toEmail":"test@example.com"}' http://localhost:3000/api/notifications/refund-notice
curl -s -o /dev/null -w "POST /api/notifications/plan-sms (no receipt): %{http_code}\n" -X POST -H "Content-Type: application/json" -d '{"mobileNumber":"9876543210","message":"Test"}' http://localhost:3000/api/notifications/plan-sms
```

### Export Cloud Firestore Backup
```bash
gcloud firestore export gs://YOUR_BACKUP_BUCKET/firestore-export \
  --database="(default)" \
  --project="YOUR_NEW_PROJECT_ID"
```
