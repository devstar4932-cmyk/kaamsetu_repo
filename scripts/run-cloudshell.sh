#!/usr/bin/env bash
# ==============================================================================
# KaamSetu — Google Cloud Shell Launcher (Java 21 Spring Boot + Citizen + Admin)
#
# Runs:
#   - Java 21 Spring Boot Backend : http://127.0.0.1:8080  (pure Spring Boot, no Express)
#   - Email Notification Service  : http://127.0.0.1:8081  (standalone async email microservice)
#   - Citizen React JS Web App    : port 3000 (Vite -> proxies /api & /ws to :8080)
#   - Owner Admin React Web App   : port 3001 (Vite -> proxies /api to :8080)
#
# Usage in Google Cloud Shell:
#   export GEMINI_API_KEY="your-gemini-api-key"
#   bash scripts/run-cloudshell.sh
# ==============================================================================

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

# Load local .env if present (without overwriting already-exported shell variables)
if [[ -f "$ROOT_DIR/.env" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "$ROOT_DIR/.env"
  set +a
fi

export GCP_PROJECT_ID="${GCP_PROJECT_ID:-geminisprints26pnq-4932}"
export FIRESTORE_DATABASE_ID="${FIRESTORE_DATABASE_ID:-ai-studio-a6ed21b6-4a35-47d1-aa8a-b47607f72c00}"
export SPRING_BOOT_URL="http://127.0.0.1:8080"

if [[ -z "${GEMINI_API_KEY:-}" ]]; then
  echo "⚠️  GEMINI_API_KEY is not set."
  echo "   Set it first: export GEMINI_API_KEY=\"YOUR_KEY\""
  echo "   (Schemes catalog will still load, but AI voice/scan/live-search require GEMINI_API_KEY.)"
fi

# Best-effort: authorize cloudshell.dev in Firebase Auth (non-destructive GET + append + PATCH)
ensure_cloudshell_auth_domain() {
  if ! command -v gcloud >/dev/null 2>&1 || ! command -v node >/dev/null 2>&1; then
    return 0
  fi
  local token
  token="$(gcloud auth print-access-token 2>/dev/null || true)"
  if [[ -z "$token" ]]; then
    return 0
  fi

  local api_url="https://identitytoolkit.googleapis.com/admin/v2/projects/${GCP_PROJECT_ID}/config"
  local current_json
  current_json="$(curl -fsS -H "Authorization: Bearer ${token}" -H "x-goog-user-project: ${GCP_PROJECT_ID}" "${api_url}" 2>/dev/null || true)"
  if [[ -z "$current_json" ]]; then
    echo "ℹ️  Could not inspect Firebase Auth domains via gcloud; if Google Sign-In shows auth/unauthorized-domain, add \"cloudshell.dev\" at:"
    echo "   https://console.firebase.google.com/project/${GCP_PROJECT_ID}/authentication/settings"
    return 0
  fi

  local patch_payload=""
  local rc=0
  patch_payload="$(CURRENT_JSON="$current_json" node -e '
    const data = JSON.parse(process.env.CURRENT_JSON || "{}");
    const list = Array.isArray(data.authorizedDomains) ? data.authorizedDomains : null;
    if (!list) process.exit(2);
    if (list.includes("cloudshell.dev")) process.exit(10);
    const updated = [...new Set([...list, "cloudshell.dev"])];
    process.stdout.write(JSON.stringify({ authorizedDomains: updated }));
  ' 2>/dev/null)" || rc=$?

  if [[ "$rc" -eq 10 ]]; then
    echo "✅ Firebase Auth already authorizes \"cloudshell.dev\" (${GCP_PROJECT_ID})."
    return 0
  fi
  if [[ "$rc" -ne 0 || -z "$patch_payload" ]]; then
    echo "ℹ️  Add \"cloudshell.dev\" to Firebase Auth → Settings → Authorized domains if sign-in is blocked:"
    echo "   https://console.firebase.google.com/project/${GCP_PROJECT_ID}/authentication/settings"
    return 0
  fi

  if curl -fsS -X PATCH \
    -H "Authorization: Bearer ${token}" \
    -H "x-goog-user-project: ${GCP_PROJECT_ID}" \
    -H "Content-Type: application/json" \
    -d "$patch_payload" \
    "${api_url}?updateMask=authorizedDomains" >/dev/null 2>&1; then
    echo "✅ Added \"cloudshell.dev\" to Firebase Auth Authorized Domains (${GCP_PROJECT_ID})."
  else
    echo "⚠️  Could not auto-add \"cloudshell.dev\" via gcloud. Add it manually at:"
    echo "   https://console.firebase.google.com/project/${GCP_PROJECT_ID}/authentication/settings"
  fi
}

ensure_cloudshell_auth_domain

# Resolve public Firebase Web Client config without committing keys to Git:
#   1) Existing env / .env (VITE_FIREBASE_API_KEY / FIREBASE_WEB_API_KEY)
#   2) Optional local gitignored firebase-applet-config.json or admin-web/src/firebase-config.json
#   3) Firebase Management API via gcloud auth (auto-works on fresh `git pull` in Cloud Shell)
resolve_firebase_client_config() {
  if [[ -n "${VITE_FIREBASE_API_KEY:-}" ]]; then
    export VITE_FIREBASE_PROJECT_ID="${VITE_FIREBASE_PROJECT_ID:-$GCP_PROJECT_ID}"
    export VITE_FIREBASE_FIRESTORE_DATABASE_ID="${VITE_FIREBASE_FIRESTORE_DATABASE_ID:-$FIRESTORE_DATABASE_ID}"
    export VITE_FIREBASE_AUTH_DOMAIN="${VITE_FIREBASE_AUTH_DOMAIN:-${GCP_PROJECT_ID}.firebaseapp.com}"
    export VITE_FIREBASE_STORAGE_BUCKET="${VITE_FIREBASE_STORAGE_BUCKET:-${GCP_PROJECT_ID}.firebasestorage.app}"
    export FIREBASE_WEB_API_KEY="${FIREBASE_WEB_API_KEY:-$VITE_FIREBASE_API_KEY}"
    echo "✅ Using Firebase Web config from environment/.env (${VITE_FIREBASE_PROJECT_ID})."
    return 0
  fi

  local cfg_file=""
  if [[ -f "$ROOT_DIR/firebase-applet-config.json" ]]; then
    cfg_file="$ROOT_DIR/firebase-applet-config.json"
  elif [[ -f "$ROOT_DIR/admin-web/src/firebase-config.json" ]]; then
    cfg_file="$ROOT_DIR/admin-web/src/firebase-config.json"
  fi

  if [[ -n "$cfg_file" ]] && command -v node >/dev/null 2>&1; then
    local parsed=""
    parsed="$(CFG_FILE="$cfg_file" DEFAULT_PROJECT="$GCP_PROJECT_ID" DEFAULT_DB="$FIRESTORE_DATABASE_ID" node -e '
      const fs = require("fs");
      const raw = JSON.parse(fs.readFileSync(process.env.CFG_FILE, "utf8"));
      const clean = (v) => String(v || "").replace(/[\t\r\n]/g, "").trim();
      const fields = [
        clean(raw.apiKey),
        clean(raw.authDomain),
        clean(raw.projectId) || process.env.DEFAULT_PROJECT,
        clean(raw.storageBucket),
        clean(raw.messagingSenderId),
        clean(raw.appId),
        clean(raw.firestoreDatabaseId) || process.env.DEFAULT_DB,
        clean(raw.measurementId),
      ];
      process.stdout.write(fields.join("\t"));
    ' 2>/dev/null || true)"
    if [[ -n "$parsed" ]]; then
      IFS=$'\t' read -r _api _auth _proj _bucket _sender _app _db _meas <<< "$parsed"
      if [[ -n "${_api:-}" ]]; then
        export VITE_FIREBASE_API_KEY="${_api}"
        export VITE_FIREBASE_AUTH_DOMAIN="${_auth:-${_proj}.firebaseapp.com}"
        export VITE_FIREBASE_PROJECT_ID="${_proj:-$GCP_PROJECT_ID}"
        export VITE_FIREBASE_STORAGE_BUCKET="${_bucket:-${_proj}.firebasestorage.app}"
        export VITE_FIREBASE_MESSAGING_SENDER_ID="${_sender:-}"
        export VITE_FIREBASE_APP_ID="${_app:-}"
        export VITE_FIREBASE_FIRESTORE_DATABASE_ID="${_db:-$FIRESTORE_DATABASE_ID}"
        export VITE_FIREBASE_MEASUREMENT_ID="${_meas:-}"
        export FIREBASE_WEB_API_KEY="${FIREBASE_WEB_API_KEY:-$_api}"
        echo "✅ Loaded Firebase Web config from $(basename "$cfg_file") (${VITE_FIREBASE_PROJECT_ID})."
        return 0
      fi
    fi
  fi

  if command -v gcloud >/dev/null 2>&1 && command -v node >/dev/null 2>&1; then
    local token
    token="$(gcloud auth print-access-token 2>/dev/null || true)"
    if [[ -n "$token" ]]; then
      local apps_json app_id config_json parsed
      apps_json="$(curl -fsS -H "Authorization: Bearer ${token}" -H "x-goog-user-project: ${GCP_PROJECT_ID}" \
        "https://firebase.googleapis.com/v1beta1/projects/${GCP_PROJECT_ID}/webApps" 2>/dev/null || true)"
      app_id="$(APPS_JSON="$apps_json" node -e '
        const data = JSON.parse(process.env.APPS_JSON || "{}");
        const first = Array.isArray(data.apps) ? data.apps[0] : null;
        process.stdout.write(first && first.appId ? String(first.appId).trim() : "");
      ' 2>/dev/null || true)"
      if [[ -n "$app_id" ]]; then
        config_json="$(curl -fsS -H "Authorization: Bearer ${token}" -H "x-goog-user-project: ${GCP_PROJECT_ID}" \
          "https://firebase.googleapis.com/v1beta1/projects/${GCP_PROJECT_ID}/webApps/${app_id}/config" 2>/dev/null || true)"
        parsed="$(CFG_JSON="$config_json" DEFAULT_PROJECT="$GCP_PROJECT_ID" DEFAULT_DB="$FIRESTORE_DATABASE_ID" node -e '
          const raw = JSON.parse(process.env.CFG_JSON || "{}");
          const clean = (v) => String(v || "").replace(/[\t\r\n]/g, "").trim();
          const fields = [
            clean(raw.apiKey),
            clean(raw.authDomain),
            clean(raw.projectId) || process.env.DEFAULT_PROJECT,
            clean(raw.storageBucket),
            clean(raw.messagingSenderId),
            clean(raw.appId),
            process.env.DEFAULT_DB,
            clean(raw.measurementId),
          ];
          process.stdout.write(fields.join("\t"));
        ' 2>/dev/null || true)"
        if [[ -n "$parsed" ]]; then
          IFS=$'\t' read -r _api _auth _proj _bucket _sender _app _db _meas <<< "$parsed"
          if [[ -n "${_api:-}" ]]; then
            export VITE_FIREBASE_API_KEY="${_api}"
            export VITE_FIREBASE_AUTH_DOMAIN="${_auth:-${_proj}.firebaseapp.com}"
            export VITE_FIREBASE_PROJECT_ID="${_proj:-$GCP_PROJECT_ID}"
            export VITE_FIREBASE_STORAGE_BUCKET="${_bucket:-${_proj}.firebasestorage.app}"
            export VITE_FIREBASE_MESSAGING_SENDER_ID="${_sender:-}"
            export VITE_FIREBASE_APP_ID="${_app:-}"
            export VITE_FIREBASE_FIRESTORE_DATABASE_ID="${_db:-$FIRESTORE_DATABASE_ID}"
            export VITE_FIREBASE_MEASUREMENT_ID="${_meas:-}"
            export FIREBASE_WEB_API_KEY="${FIREBASE_WEB_API_KEY:-$_api}"
            echo "✅ Resolved Firebase Web config via gcloud (${VITE_FIREBASE_PROJECT_ID}, app ${_app})."
            return 0
          fi
        fi
      fi
    fi
  fi

  echo "⚠️  Firebase Web config not found locally or via gcloud (${GCP_PROJECT_ID})."
  echo "   Google Sign-In / Firestore client features need VITE_FIREBASE_API_KEY & VITE_FIREBASE_APP_ID in .env (or enable firebase.googleapis.com)."
}

resolve_firebase_client_config

PIDS=()
DOCKER_BACKEND=""
DOCKER_REDIS=""
DOCKER_NOTIFIER=""

cleanup() {
  echo ""
  echo "Shutting down KaamSetu services..."
  for pid in "${PIDS[@]:-}"; do
    kill "$pid" 2>/dev/null || true
  done
  if [[ -n "$DOCKER_BACKEND" ]]; then
    docker rm -f "$DOCKER_BACKEND" >/dev/null 2>&1 || true
  fi
  if [[ -n "$DOCKER_NOTIFIER" ]]; then
    docker rm -f "$DOCKER_NOTIFIER" >/dev/null 2>&1 || true
  fi
  if [[ -n "$DOCKER_REDIS" ]]; then
    docker rm -f "$DOCKER_REDIS" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT INT TERM

# 0. Start local Redis 7 cache container when REDIS_HOST is not already provided
if [[ -z "${REDIS_HOST:-}" ]] && command -v docker >/dev/null 2>&1; then
  echo "▶ Starting Redis 7 cache on 127.0.0.1:6379..."
  DOCKER_REDIS="kaamsetu-redis-cloudshell"
  docker rm -f "$DOCKER_REDIS" >/dev/null 2>&1 || true
  docker run -d --rm --name "$DOCKER_REDIS" \
    --network=host \
    redis:7-alpine \
    redis-server --bind 127.0.0.1 --port 6379 --maxmemory 128mb --maxmemory-policy allkeys-lru --save "" >/dev/null
  export REDIS_HOST="127.0.0.1"
  export REDIS_PORT="6379"
  export REDIS_SSL="false"
  for _ in $(seq 1 10); do
    if docker exec "$DOCKER_REDIS" redis-cli ping 2>/dev/null | grep -q PONG; then
      echo "✅ Redis 7 cache is ready!"
      break
    fi
    sleep 1
  done
fi

# 0.5 Start standalone Java 21 Email Notification Microservice on port 8081
JAVA_VER=""
if command -v java >/dev/null 2>&1; then
  JAVA_VER="$(java -version 2>&1 | awk -F[\".] '/version/ {print $2}')"
fi

export NOTIFICATION_SERVICE_URL="${NOTIFICATION_SERVICE_URL:-http://127.0.0.1:8081}"
echo "▶ Starting Async Email Notification Microservice on port 8081..."
if [[ "$JAVA_VER" == "21" ]] && command -v mvn >/dev/null 2>&1; then
  (
    cd "$ROOT_DIR/notification-service"
    PORT=8081 mvn -q spring-boot:run
  ) &
  PIDS+=($!)
elif command -v docker >/dev/null 2>&1; then
  docker build -t kaamsetu-notifier-cloudshell "$ROOT_DIR/notification-service"
  DOCKER_NOTIFIER="kaamsetu-notifier-cloudshell-run"
  docker rm -f "$DOCKER_NOTIFIER" >/dev/null 2>&1 || true
  docker run --rm --name "$DOCKER_NOTIFIER" \
    --network=host \
    -e PORT=8081 \
    -e INTERNAL_SERVICE_SECRET="${INTERNAL_SERVICE_SECRET:-}" \
    -e RESEND_API_KEY="${RESEND_API_KEY:-}" \
    -e SMTP_HOST="${SMTP_HOST:-}" \
    -e SMTP_PORT="${SMTP_PORT:-587}" \
    -e SMTP_USERNAME="${SMTP_USERNAME:-}" \
    -e SMTP_PASSWORD="${SMTP_PASSWORD:-}" \
    -e EMAIL_FROM="${EMAIL_FROM:-no-reply@kaamsetu.in}" \
    -e EMAIL_FROM_NAME="${EMAIL_FROM_NAME:-KaamSetu Billing}" \
    -e EMAIL_OWNER_CC="${EMAIL_OWNER_CC:-}" \
    -e NOTIFICATION_MAX_GLOBAL_PER_DAY="${NOTIFICATION_MAX_GLOBAL_PER_DAY:-500}" \
    -e NOTIFICATION_MAX_PER_RECIPIENT_PER_DAY="${NOTIFICATION_MAX_PER_RECIPIENT_PER_DAY:-5}" \
    kaamsetu-notifier-cloudshell &
  PIDS+=($!)
fi

# 1. Start Java 21 Spring Boot backend on port 8080
echo "▶ Starting Java 21 Spring Boot backend on port 8080..."

if [[ "$JAVA_VER" == "21" ]] && command -v mvn >/dev/null 2>&1; then
  (
    cd "$ROOT_DIR/backend-springboot"
    PORT=8080 mvn -q spring-boot:run
  ) &
  PIDS+=($!)
elif command -v docker >/dev/null 2>&1; then
  echo "  (Using Docker with Eclipse Temurin Java 21 for Spring Boot...)"
  docker build -t kaamsetu-spring-cloudshell "$ROOT_DIR/backend-springboot"
  DOCKER_BACKEND="kaamsetu-spring-cloudshell-run"
  docker rm -f "$DOCKER_BACKEND" >/dev/null 2>&1 || true
  ADC_ARGS=()
  if [[ -f "${HOME}/.config/gcloud/application_default_credentials.json" ]]; then
    ADC_ARGS+=(
      -v "${HOME}/.config/gcloud/application_default_credentials.json:/tmp/adc.json:ro"
      -e "GOOGLE_APPLICATION_CREDENTIALS=/tmp/adc.json"
    )
  fi
  docker run --rm --name "$DOCKER_BACKEND" \
    --network=host \
    -e PORT=8080 \
    -e GEMINI_API_KEY="${GEMINI_API_KEY:-}" \
    -e GCP_PROJECT_ID="$GCP_PROJECT_ID" \
    -e FIRESTORE_DATABASE_ID="$FIRESTORE_DATABASE_ID" \
    -e FIREBASE_WEB_API_KEY="${FIREBASE_WEB_API_KEY:-}" \
    -e VOICE_SESSION_SECRET="${VOICE_SESSION_SECRET:-}" \
    -e SYNC_JOB_SECRET="${SYNC_JOB_SECRET:-}" \
    -e REDIS_HOST="${REDIS_HOST:-}" \
    -e REDIS_PORT="${REDIS_PORT:-6379}" \
    -e REDIS_PASSWORD="${REDIS_PASSWORD:-}" \
    -e REDIS_SSL="${REDIS_SSL:-false}" \
    -e RAZORPAY_KEY_ID="${RAZORPAY_KEY_ID:-}" \
    -e RAZORPAY_KEY_SECRET="${RAZORPAY_KEY_SECRET:-}" \
    -e RAZORPAY_WEBHOOK_SECRET="${RAZORPAY_WEBHOOK_SECRET:-}" \
    -e NOTIFICATION_SERVICE_URL="${NOTIFICATION_SERVICE_URL}" \
    -e INTERNAL_SERVICE_SECRET="${INTERNAL_SERVICE_SECRET:-}" \
    "${ADC_ARGS[@]}" \
    kaamsetu-spring-cloudshell &
  PIDS+=($!)
else
  echo "❌ Need Java 21 + Maven OR Docker to start backend-springboot."
  exit 1
fi

echo "⏳ Waiting for Email Notification Microservice (http://127.0.0.1:8081/health)..."
for _ in $(seq 1 25); do
  if curl -fsS http://127.0.0.1:8081/health >/dev/null 2>&1; then
    echo "✅ Email Notification Microservice is healthy!"
    break
  fi
  sleep 2
done

echo "⏳ Waiting for Spring Boot health check (http://127.0.0.1:8080/api/health)..."
for _ in $(seq 1 45); do
  if curl -fsS http://127.0.0.1:8080/api/health >/dev/null 2>&1; then
    echo "✅ Spring Boot backend is healthy!"
    break
  fi
  sleep 2
done

# 2. Install frontend deps if needed
if [[ ! -d "$ROOT_DIR/node_modules" ]]; then
  echo "▶ Installing Citizen Web dependencies..."
  npm install --legacy-peer-deps
fi
if [[ ! -d "$ROOT_DIR/admin-web/node_modules" ]]; then
  echo "▶ Installing Owner Admin Web dependencies..."
  npm --prefix "$ROOT_DIR/admin-web" install
fi

# 3. Start Citizen React JS Web App (pure Vite, proxying /api & /ws -> Spring Boot :8080)
echo "▶ Starting Citizen React Web App on port 3000..."
npx vite --port 3000 --host 0.0.0.0 &
PIDS+=($!)

# 4. Start Standalone Owner Admin React JS Web App on port 3001
echo "▶ Starting Owner Admin Web App on port 3001..."
npm --prefix "$ROOT_DIR/admin-web" run dev &
PIDS+=($!)

echo ""
echo "======================================================================"
echo " KaamSetu is running in Google Cloud Shell (Spring Boot + React JS)!"
echo "======================================================================"
echo " Open Cloud Shell Web Preview -> Change Port:"
echo "   • Citizen Web App         : Port 3000"
echo "   • Owner Admin Web App     : Port 3001"
echo "   • Spring Boot API         : Port 8080  (GET /api/health)"
echo "   • Email Notification Svc  : Port 8081  (GET /health)"
echo ""
echo " Press Ctrl+C to stop all services."
echo "======================================================================"

wait
