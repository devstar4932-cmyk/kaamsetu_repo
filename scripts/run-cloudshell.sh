#!/usr/bin/env bash
# ==============================================================================
# KaamSetu — Google Cloud Shell Launcher (Java 21 Spring Boot + Citizen + Admin)
#
# Runs:
#   - Java 21 Spring Boot Backend : http://127.0.0.1:8080  (pure Spring Boot, no Express)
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

export GCP_PROJECT_ID="${GCP_PROJECT_ID:-geminisprints26pnq-4932}"
export FIRESTORE_DATABASE_ID="${FIRESTORE_DATABASE_ID:-ai-studio-a6ed21b6-4a35-47d1-aa8a-b47607f72c00}"
export SPRING_BOOT_URL="http://127.0.0.1:8080"

if [[ -z "${GEMINI_API_KEY:-}" ]]; then
  echo "⚠️  GEMINI_API_KEY is not set."
  echo "   Set it first: export GEMINI_API_KEY=\"YOUR_KEY\""
  echo "   (Schemes catalog will still load, but AI voice/scan/live-search require GEMINI_API_KEY.)"
fi

PIDS=()
DOCKER_BACKEND=""
DOCKER_REDIS=""

cleanup() {
  echo ""
  echo "Shutting down KaamSetu services..."
  for pid in "${PIDS[@]:-}"; do
    kill "$pid" 2>/dev/null || true
  done
  if [[ -n "$DOCKER_BACKEND" ]]; then
    docker rm -f "$DOCKER_BACKEND" >/dev/null 2>&1 || true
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

# 1. Start Java 21 Spring Boot backend on port 8080
echo "▶ Starting Java 21 Spring Boot backend on port 8080..."
JAVA_VER=""
if command -v java >/dev/null 2>&1; then
  JAVA_VER="$(java -version 2>&1 | awk -F[\".] '/version/ {print $2}')"
fi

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
    -e VOICE_SESSION_SECRET="${VOICE_SESSION_SECRET:-}" \
    -e SYNC_JOB_SECRET="${SYNC_JOB_SECRET:-}" \
    -e REDIS_HOST="${REDIS_HOST:-}" \
    -e REDIS_PORT="${REDIS_PORT:-6379}" \
    -e REDIS_PASSWORD="${REDIS_PASSWORD:-}" \
    -e REDIS_SSL="${REDIS_SSL:-false}" \
    "${ADC_ARGS[@]}" \
    kaamsetu-spring-cloudshell &
  PIDS+=($!)
else
  echo "❌ Need Java 21 + Maven OR Docker to start backend-springboot."
  exit 1
fi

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
echo "   • Citizen Web App     : Port 3000"
echo "   • Owner Admin Web App : Port 3001"
echo "   • Spring Boot API     : Port 8080  (GET /api/health)"
echo ""
echo " Press Ctrl+C to stop all services."
echo "======================================================================"

wait
