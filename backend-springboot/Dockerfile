# Standalone Java 21 Spring Boot API Container for Google Cloud Run
FROM maven:3.9.9-eclipse-temurin-21-alpine AS build
WORKDIR /build
COPY pom.xml ./
RUN mvn -B -q dependency:go-offline
COPY src ./src
RUN mvn -B -DskipTests clean package

FROM eclipse-temurin:21-jre-alpine AS runtime
WORKDIR /app
RUN addgroup -S kaamsetu && adduser -S kaamsetu -G kaamsetu
COPY --from=build /build/target/kaamsetu-backend-*.jar /app/app.jar
USER kaamsetu
ENV PORT=8080
EXPOSE 8080
ENTRYPOINT ["java", "-XX:+UseContainerSupport", "-XX:MaxRAMPercentage=75.0", "-jar", "/app/app.jar"]
