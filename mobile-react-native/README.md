# KaamSetu Mobile App (React Native / Expo)

Native mobile client reproducing the KaamSetu Stitch mobile designs (`Home Hub`, `Scheme Directory`, `Voice Assistant`, `Document Confirmation`, and `Readiness Report`) connected directly to the Java **Spring Boot 3.4** backend (`/backend-springboot/`).

## Quick Start

1. **Start the Spring Boot backend** (Java 21 + Maven):
   ```bash
   cd ../backend-springboot
   export GEMINI_API_KEY="your-gemini-api-key"
   mvn spring-boot:run
   ```
   The API listens on `http://localhost:8080`.

2. **Start the Expo mobile app**:
   ```bash
   cd ../mobile-react-native
   npm install
   npx expo start
   ```
   - Android emulator automatically connects to `http://10.0.2.2:8080`.
   - iOS simulator automatically connects to `http://localhost:8080`.
   - For a physical device on the same Wi-Fi, set:
     ```bash
     EXPO_PUBLIC_API_BASE_URL="http://<your-computer-lan-ip>:8080" npx expo start
     ```
