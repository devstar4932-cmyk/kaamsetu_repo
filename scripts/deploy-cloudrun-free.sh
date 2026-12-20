#!/usr/bin/env bash
# ==============================================================================
# KaamSetu — Budget-Safe Zero-Bill Cloud Run Deployer ($0 idle / max 1 instance)
#
# Designed for temporary Google Cloud trial / $5 credit accounts:
#   - Scales down to 0 instances when idle (min-instances=0, cpu-throttling)
#   - Caps max instances at 1 (prevents runaway charges from traffic spikes)
#   - Deploys single unified container (React 19 Citizen SPA + Java 21 Spring Boot)
#   - Auto-resolves Firebase Web Config from .env / local file / gcloud
#   - Provides --teardown to delete all Cloud Run resources immediately afterward
#
# Usage:
#   export GEMINI_API_KEY="your-key"
#   bash scripts/deploy-cloudrun-free.sh
#
# Teardown (stop all potential charges immediately):
#   bash scripts/deploy-cloudrun-free.sh --teardown
# ==============================================================================

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [[ -f "$ROOT_DIR/.env" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "$ROOT_DIR/.env"
  set +a
fi

TARGET_PROJECT="${CLOUDRUN_PROJECT_ID:-$(gcloud config get-value project 2>/dev/null || true)}"
if [[ -z "$TARGET_PROJECT" || "$TARGET_PROJECT" == "(unset)" ]]; then
  echo "❌ No active gcloud project configured. Run: gcloud config set project YOUR_PROJECT_ID"
  exit 1
fi

REGION="${REGION:-asia-south1}"
SERVICE_NAME="${SERVICE_NAME:-kaamsetu-free}"
AR_REPO="${AR_REPO:-kaamsetu-images}"
FIREBASE_PROJECT_ID="${FIREBASE_PROJECT_ID:-geminisprints26pnq-4932}"
FIRESTORE_DATABASE_ID="${FIRESTORE_DATABASE_ID:-ai-studio-a6ed21b6-4a35-47d1-aa8a-b47607f72c00}"

if [[ "${1:-}" == "--teardown" ]]; then
  echo "▶ Deleting Cloud Run service '${SERVICE_NAME}' in ${TARGET_PROJECT} (${REGION})..."
  gcloud run services delete "$SERVICE_NAME" --project="$TARGET_PROJECT" --region="$REGION" --quiet || true
  echo "▶ Deleting Artifact Registry repository '${AR_REPO}' in ${REGION}..."
  gcloud artifacts repositories delete "$AR_REPO" --project="$TARGET_PROJECT" --location="$REGION" --quiet || true
  echo "✅ Teardown complete. Zero billable Cloud Run/Artifact Registry resources remain."
  exit 0
fi

# Resolve public Firebase Web Config cleanly (env -> local file -> gcloud Firebase API)
resolve_firebase_client_config() {
  if [[ -n "${VITE_FIREBASE_API_KEY:-}" ]]; then
    export VITE_FIREBASE_PROJECT_ID="${VITE_FIREBASE_PROJECT_ID:-$FIREBASE_PROJECT_ID}"
    export VITE_FIREBASE_FIRESTORE_DATABASE_ID="${VITE_FIREBASE_FIRESTORE_DATABASE_ID:-$FIRESTORE_DATABASE_ID}"
    export VITE_FIREBASE_AUTH_DOMAIN="${VITE_FIREBASE_AUTH_DOMAIN:-${VITE_FIREBASE_PROJECT_ID}.firebaseapp.com}"
    export VITE_FIREBASE_STORAGE_BUCKET="${VITE_FIREBASE_STORAGE_BUCKET:-${VITE_FIREBASE_PROJECT_ID}.firebasestorage.app}"
    export FIREBASE_WEB_API_KEY="${FIREBASE_WEB_API_KEY:-$VITE_FIREBASE_API_KEY}"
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
    parsed="$(CFG_FILE="$cfg_file" DEFAULT_PROJECT="$FIREBASE_PROJECT_ID" DEFAULT_DB="$FIRESTORE_DATABASE_ID" node -e '
      const fs = require("fs");
      const raw = JSON.parse(fs.readFileSync(process.env.CFG_FILE, "utf8"));
      const clean = (v) => String(v || "").replace(/[\t\r\n]/g, "").trim();
      process.stdout.write([
        clean(raw.apiKey),
        clean(raw.authDomain),
        clean(raw.projectId) || process.env.DEFAULT_PROJECT,
        clean(raw.storageBucket),
        clean(raw.messagingSenderId),
        clean(raw.appId),
        clean(raw.firestoreDatabaseId) || process.env.DEFAULT_DB,
      ].join("\t"));
    ' 2>/dev/null || true)"
    if [[ -n "$parsed" ]]; then
      IFS=$'\t' read -r _api _auth _proj _bucket _sender _app _db <<< "$parsed"
      if [[ -n "${_api:-}" ]]; then
        export VITE_FIREBASE_API_KEY="$_api"
        export VITE_FIREBASE_AUTH_DOMAIN="${_auth:-${_proj}.firebaseapp.com}"
        export VITE_FIREBASE_PROJECT_ID="${_proj:-$FIREBASE_PROJECT_ID}"
        export VITE_FIREBASE_STORAGE_BUCKET="${_bucket:-${_proj}.firebasestorage.app}"
        export VITE_FIREBASE_MESSAGING_SENDER_ID="${_sender:-}"
        export VITE_FIREBASE_APP_ID="${_app:-}"
        export VITE_FIREBASE_FIRESTORE_DATABASE_ID="${_db:-$FIRESTORE_DATABASE_ID}"
        export FIREBASE_WEB_API_KEY="${FIREBASE_WEB_API_KEY:-$_api}"
        return 0
      fi
    fi
  fi

  local token
  token="$(gcloud auth print-access-token 2>/dev/null || true)"
  if [[ -n "$token" ]] && command -v python3 >/dev/null 2>&1; then
    local apps_json app_id cfg_json
    apps_json="$(curl -fsS -H "Authorization: Bearer ${token}" -H "x-goog-user-project: ${FIREBASE_PROJECT_ID}" \
      "https://firebase.googleapis.com/v1beta1/projects/${FIREBASE_PROJECT_ID}/webApps" 2>/dev/null || true)"
    app_id="$(printf '%s' "$apps_json" | python3 -c 'import json,sys; d=json.load(sys.stdin); apps=d.get("apps") or []; print(apps[0].get("appId","") if apps else "")' 2>/dev/null || true)"
    if [[ -n "$app_id" ]]; then
      cfg_json="$(curl -fsS -H "Authorization: Bearer ${token}" -H "x-goog-user-project: ${FIREBASE_PROJECT_ID}" \
        "https://firebase.googleapis.com/v1beta1/projects/${FIREBASE_PROJECT_ID}/webApps/${app_id}/config" 2>/dev/null || true)"
      eval "$(CFG_JSON="$cfg_json" FB_PROJECT="$FIREBASE_PROJECT_ID" DB_ID="$FIRESTORE_DATABASE_ID" python3 -c '
import json, os, shlex
raw = json.loads(os.environ.get("CFG_JSON") or "{}")
if raw.get("apiKey"):
  pairs = {
    "VITE_FIREBASE_API_KEY": raw.get("apiKey",""),
    "VITE_FIREBASE_AUTH_DOMAIN": raw.get("authDomain",""),
    "VITE_FIREBASE_PROJECT_ID": raw.get("projectId") or os.environ["FB_PROJECT"],
    "VITE_FIREBASE_STORAGE_BUCKET": raw.get("storageBucket",""),
    "VITE_FIREBASE_MESSAGING_SENDER_ID": raw.get("messagingSenderId",""),
    "VITE_FIREBASE_APP_ID": raw.get("appId",""),
    "VITE_FIREBASE_FIRESTORE_DATABASE_ID": os.environ["DB_ID"],
    "FIREBASE_WEB_API_KEY": raw.get("apiKey",""),
  }
  for k, v in pairs.items():
    print(f"export {k}={shlex.quote(str(v))}")
' 2>/dev/null || true)"
    fi
  fi
}

resolve_firebase_client_config

echo "▶ Enabling minimal Cloud Run + Artifact Registry + Cloud Build APIs on ${TARGET_PROJECT}..."
gcloud services enable run.googleapis.com artifactregistry.googleapis.com cloudbuild.googleapis.com \
  --project="$TARGET_PROJECT" --quiet

if ! gcloud artifacts repositories describe "$AR_REPO" --project="$TARGET_PROJECT" --location="$REGION" >/dev/null 2>&1; then
  echo "▶ Creating Artifact Registry repo '${AR_REPO}' in ${REGION}..."
  gcloud artifacts repositories create "$AR_REPO" \
    --project="$TARGET_PROJECT" \
    --repository-format=docker \
    --location="$REGION" \
    --description="KaamSetu Cloud Run container images"
fi

IMAGE_URI="${REGION}-docker.pkg.dev/${TARGET_PROJECT}/${AR_REPO}/${SERVICE_NAME}:latest"

echo "▶ Building unified container via Cloud Build (free-tier safe single image)..."
gcloud builds submit \
  --project="$TARGET_PROJECT" \
  --config="$ROOT_DIR/cloudbuild.yaml" \
  --substitutions="_REGION=${REGION},_SERVICE=${SERVICE_NAME},_REPO=${AR_REPO},_FIRESTORE_DB=${FIRESTORE_DATABASE_ID},_MAX_INSTANCES=1,_MEMORY=512Mi,_FIREBASE_PROJECT_ID=${VITE_FIREBASE_PROJECT_ID:-$FIREBASE_PROJECT_ID},_VITE_FIREBASE_API_KEY=${VITE_FIREBASE_API_KEY:-},_VITE_FIREBASE_AUTH_DOMAIN=${VITE_FIREBASE_AUTH_DOMAIN:-},_VITE_FIREBASE_PROJECT_ID=${VITE_FIREBASE_PROJECT_ID:-$FIREBASE_PROJECT_ID},_VITE_FIREBASE_STORAGE_BUCKET=${VITE_FIREBASE_STORAGE_BUCKET:-},_VITE_FIREBASE_MESSAGING_SENDER_ID=${VITE_FIREBASE_MESSAGING_SENDER_ID:-},_VITE_FIREBASE_APP_ID=${VITE_FIREBASE_APP_ID:-},_VITE_FIREBASE_FIRESTORE_DATABASE_ID=${VITE_FIREBASE_FIRESTORE_DATABASE_ID:-$FIRESTORE_DATABASE_ID},_FIREBASE_WEB_API_KEY=${FIREBASE_WEB_API_KEY:-}"

# Apply optional GEMINI_API_KEY / VOICE_SESSION_SECRET / SYNC_JOB_SECRET if exported locally
EXTRA_VARS=()
if [[ -n "${GEMINI_API_KEY:-}" ]]; then
  EXTRA_VARS+=("GEMINI_API_KEY=${GEMINI_API_KEY}")
fi
if [[ -n "${VOICE_SESSION_SECRET:-}" ]]; then
  EXTRA_VARS+=("VOICE_SESSION_SECRET=${VOICE_SESSION_SECRET}")
fi
if [[ -n "${SYNC_JOB_SECRET:-}" ]]; then
  EXTRA_VARS+=("SYNC_JOB_SECRET=${SYNC_JOB_SECRET}")
fi
if [[ "${#EXTRA_VARS[@]}" -gt 0 ]]; then
  JOINED="$(IFS='|'; echo "${EXTRA_VARS[*]}")"
  gcloud run services update "$SERVICE_NAME" \
    --project="$TARGET_PROJECT" \
    --region="$REGION" \
    --update-env-vars="^|^${JOINED}" \
    --quiet
fi

SERVICE_URL="$(gcloud run services describe "$SERVICE_NAME" --project="$TARGET_PROJECT" --region="$REGION" --format='value(status.url)')"
SERVICE_HOST="${SERVICE_URL#https://}"

echo ""
echo "======================================================================"
echo " KaamSetu deployed with Zero-Bill Caps on Google Cloud Run!"
echo "======================================================================"
echo "   Service URL    : ${SERVICE_URL}"
echo "   Project        : ${TARGET_PROJECT} (${REGION})"
echo "   Scaling        : min-instances=0, max-instances=1, 512Mi RAM, CPU throttled"
echo ""
echo " Next steps:"
echo "   1) If Google Sign-In shows auth/unauthorized-domain, add '${SERVICE_HOST}' to:"
echo "      https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/settings"
echo "   2) To delete all resources immediately when done (0 idle/storage charges):"
echo "      bash scripts/deploy-cloudrun-free.sh --teardown"
echo "======================================================================"
