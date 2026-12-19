# syntax=docker/dockerfile:1.7
# ==============================================================================
# KaamSetu Production Multi-Target Dockerfile (Google Cloud Run & Docker Compose)
#
# Targets:
#   - runtime (default): Unified Google Cloud Run container (Java 21 Spring Boot
#                        serving the compiled React 19 Vite SPA + APIs on $PORT)
#   - frontend-runtime:  Standalone Node.js 22 frontend/proxy container for
#                        docker-compose.yml or split Cloud Run deployments
# ==============================================================================

# ------------------------------------------------------------------------------
# Stage 1: Install frontend dependencies
# ------------------------------------------------------------------------------
FROM node:22-alpine AS frontend-deps
WORKDIR /workspace
COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --legacy-peer-deps; else npm install --legacy-peer-deps --no-audit --no-fund; fi

# ------------------------------------------------------------------------------
# Stage 2: Build React 19 + TypeScript + Vite SPA & bundle production Node server
# ------------------------------------------------------------------------------
FROM frontend-deps AS frontend-build
WORKDIR /workspace
COPY index.html tsconfig.json vite.config.ts firebase-applet-config.json ./
COPY public ./public
COPY src ./src
COPY server.ts ./
RUN npm run build \
  && npx esbuild server.ts \
       --bundle \
       --platform=node \
       --format=esm \
       --target=node22 \
       --packages=external \
       --outfile=dist/server.mjs

# ------------------------------------------------------------------------------
# Stage 3 (Optional Target): Standalone Node.js Frontend Runtime
#   Build with: docker build --target frontend-runtime -t kaamsetu-frontend .
# ------------------------------------------------------------------------------
FROM node:22-alpine AS frontend-runtime
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000

RUN addgroup -S kaamsetu && adduser -S kaamsetu -G kaamsetu

COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --omit=dev --legacy-peer-deps; else npm install --omit=dev --legacy-peer-deps --no-audit --no-fund; fi \
  && npm cache clean --force

COPY --from=frontend-build /workspace/dist ./dist
COPY --from=frontend-build /workspace/dist/server.mjs ./server.mjs
COPY backend-data/schemes.json ./backend-data/schemes.json

RUN chown -R kaamsetu:kaamsetu /app
USER kaamsetu

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/healthz" >/dev/null || exit 1

ENTRYPOINT ["node", "server.mjs"]

# ------------------------------------------------------------------------------
# Stage 4: Build Java 21 Spring Boot Backend (embedding React 19 static assets)
# ------------------------------------------------------------------------------
FROM maven:3.9.9-eclipse-temurin-21-alpine AS backend-build
WORKDIR /build
COPY backend-springboot/pom.xml ./pom.xml
RUN mvn -B -q dependency:go-offline
COPY backend-springboot/src ./src
COPY --from=frontend-build /workspace/dist ./src/main/resources/static
RUN rm -f ./src/main/resources/static/server.mjs \
  && mvn -B -DskipTests clean package

# ------------------------------------------------------------------------------
# Stage 5 (Default Target): Unified Google Cloud Run Production Runtime (glibc)
#   Uses eclipse-temurin:21-jre-jammy (glibc) for gRPC/Firestore netty-tcnative
#   Build with: docker build -t kaamsetu .
# ------------------------------------------------------------------------------
FROM eclipse-temurin:21-jre-jammy AS runtime
WORKDIR /app

ENV PORT=8080 \
    JAVA_TOOL_OPTIONS="-XX:+UseContainerSupport -XX:MaxRAMPercentage=75.0 -XX:+ExitOnOutOfMemoryError -Djava.security.egd=file:/dev/./urandom"

RUN apt-get update && apt-get install -y --no-install-recommends curl \
  && rm -rf /var/lib/apt/lists/* \
  && groupadd -r kaamsetu && useradd -r -g kaamsetu kaamsetu

COPY --from=backend-build --chown=kaamsetu:kaamsetu /build/target/kaamsetu-backend-*.jar /app/app.jar

USER kaamsetu

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD curl -fsS "http://127.0.0.1:${PORT}/api/health" >/dev/null || exit 1

ENTRYPOINT ["java", "-jar", "/app/app.jar"]
