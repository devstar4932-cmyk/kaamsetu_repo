package in.kaamsetu.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpSession;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * Mints and verifies short-lived HMAC-SHA256 ephemeral tokens bound to a Spring Session
 * for Browser WebRTC -> /ws/live Gemini Live Interactions voice sessions.
 */
@Service
public class VoiceSessionTokenService {

  private final ObjectMapper objectMapper;
  private final byte[] secretKey;
  private final long ttlSeconds;
  private final String liveModel;

  public VoiceSessionTokenService(
      ObjectMapper objectMapper,
      @Value("${kaamsetu.voice.token-secret:}") String configuredSecret,
      @Value("${kaamsetu.voice.token-ttl-seconds:300}") long ttlSeconds,
      @Value("${kaamsetu.gemini.live-model:gemini-4-live}") String liveModel) {
    this.objectMapper = objectMapper;
    this.ttlSeconds = ttlSeconds;
    this.liveModel = liveModel;
    if (configuredSecret != null && !configuredSecret.isBlank()) {
      this.secretKey = configuredSecret.trim().getBytes(StandardCharsets.UTF_8);
    } else {
      byte[] ephemeral = new byte[32];
      new SecureRandom().nextBytes(ephemeral);
      this.secretKey = ephemeral;
    }
  }

  public record MintResult(
      String token,
      String sessionId,
      long expiresAt,
      String liveModel,
      String wsPath) {}

  public MintResult mintToken(
      HttpSession httpSession,
      String languageName,
      String schemeName,
      String schemePortal) {
    String sessionId = httpSession != null ? httpSession.getId() : UUID.randomUUID().toString();
    long nowMs = Instant.now().toEpochMilli();
    long expiresAt = nowMs + (ttlSeconds * 1000L);

    Map<String, Object> claims = new LinkedHashMap<>();
    claims.put("sid", sessionId);
    claims.put("lang", safeValue(languageName, "English"));
    claims.put("scheme", safeValue(schemeName, "General Central & State Schemes"));
    claims.put("portal", safeValue(schemePortal, "india.gov.in"));
    claims.put("exp", expiresAt);
    claims.put("nonce", UUID.randomUUID().toString().substring(0, 8));

    try {
      String payloadJson = objectMapper.writeValueAsString(claims);
      String encodedPayload = Base64.getUrlEncoder()
          .withoutPadding()
          .encodeToString(payloadJson.getBytes(StandardCharsets.UTF_8));
      String signature = sign(encodedPayload);
      String token = encodedPayload + "." + signature;

      if (httpSession != null) {
        httpSession.setAttribute("kaamsetu.voice.tokenExp", expiresAt);
        httpSession.setAttribute("kaamsetu.voice.language", claims.get("lang"));
      }
      return new MintResult(token, sessionId, expiresAt, liveModel, "/ws/live");
    } catch (Exception ex) {
      throw new IllegalStateException("Failed to mint voice session token", ex);
    }
  }

  @SuppressWarnings("unchecked")
  public Optional<Map<String, Object>> verifyToken(String token) {
    if (token == null || token.isBlank() || !token.contains(".")) {
      return Optional.empty();
    }
    String[] parts = token.split("\\.");
    if (parts.length != 2) {
      return Optional.empty();
    }
    try {
      String expectedSig = sign(parts[0]);
      if (!MessageDigest.isEqual(
          expectedSig.getBytes(StandardCharsets.UTF_8),
          parts[1].getBytes(StandardCharsets.UTF_8))) {
        return Optional.empty();
      }
      byte[] decoded = Base64.getUrlDecoder().decode(parts[0]);
      Map<String, Object> claims = objectMapper.readValue(decoded, Map.class);
      long exp = ((Number) claims.getOrDefault("exp", 0L)).longValue();
      if (Instant.now().toEpochMilli() > exp) {
        return Optional.empty();
      }
      return Optional.of(claims);
    } catch (Exception ex) {
      return Optional.empty();
    }
  }

  private String sign(String encodedPayload) throws Exception {
    Mac mac = Mac.getInstance("HmacSHA256");
    mac.init(new SecretKeySpec(secretKey, "HmacSHA256"));
    byte[] digest = mac.doFinal(encodedPayload.getBytes(StandardCharsets.UTF_8));
    return Base64.getUrlEncoder().withoutPadding().encodeToString(digest);
  }

  private static String safeValue(String value, String fallback) {
    return value == null || value.isBlank() ? fallback : value.trim();
  }
}
