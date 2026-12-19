# syntax=docker/dockerfile:1.7
# ==============================================================================
# KaamSetu Standalone Java 21 Spring Boot Backend Dockerfile
# Used by docker-compose.yml and split Google Cloud Run backend deployments
# ==============================================================================

FROM maven:3.9.9-eclipse-temurin-21-alpine AS build
WORKDIR /build
COPY pom.xml ./
RUN mvn -B -q dependency:go-offline
COPY src ./src
RUN mvn -B -DskipTests clean package

FROM eclipse-temurin:21-jre-jammy AS runtime
WORKDIR /app

ENV PORT=8080 \
    JAVA_TOOL_OPTIONS="-XX:+UseContainerSupport -XX:MaxRAMPercentage=75.0 -XX:+ExitOnOutOfMemoryError -Djava.security.egd=file:/dev/./urandom"

RUN apt-get update && apt-get install -y --no-install-recommends curl \
  && rm -rf /var/lib/apt/lists/* \
  && groupadd -r kaamsetu && useradd -r -g kaamsetu kaamsetu

COPY --from=build --chown=kaamsetu:kaamsetu /build/target/kaamsetu-backend-*.jar /app/app.jar

USER kaamsetu

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD curl -fsS "http://127.0.0.1:${PORT}/api/health" >/dev/null || exit 1

ENTRYPOINT ["java", "-jar", "/app/app.jar"]
