# ==============================================================================
# KaamSetu Unified Production Dockerfile (React 19 + Java 21 Spring Boot -> Cloud Run)
# ==============================================================================

# Stage 1: Build React 19 + TypeScript + Vite + Tailwind CSS frontend
FROM node:22-alpine AS frontend-build
WORKDIR /workspace
COPY package*.json ./
RUN npm ci
COPY index.html tsconfig.json vite.config.ts firebase-applet-config.json ./
COPY src ./src
RUN npm run build

# Stage 2: Build Java 21 Spring Boot + Maven backend (bundling frontend static assets)
FROM maven:3.9.9-eclipse-temurin-21-alpine AS backend-build
WORKDIR /build
COPY backend-springboot/pom.xml ./pom.xml
RUN mvn -B -q dependency:go-offline
COPY backend-springboot/src ./src
COPY --from=frontend-build /workspace/dist ./src/main/resources/static
RUN mvn -B -DskipTests clean package

# Stage 3: Minimal Java 21 JRE runtime for Google Cloud Run
FROM eclipse-temurin:21-jre-alpine AS runtime
WORKDIR /app
RUN addgroup -S kaamsetu && adduser -S kaamsetu -G kaamsetu
COPY --from=backend-build /build/target/kaamsetu-backend-*.jar /app/app.jar
USER kaamsetu
ENV PORT=8080
EXPOSE 8080
ENTRYPOINT ["java", "-XX:+UseContainerSupport", "-XX:MaxRAMPercentage=75.0", "-jar", "/app/app.jar"]
