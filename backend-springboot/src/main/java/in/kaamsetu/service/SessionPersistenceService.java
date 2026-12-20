package in.kaamsetu.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.google.cloud.Timestamp;
import com.google.cloud.firestore.DocumentReference;
import com.google.cloud.firestore.DocumentSnapshot;
import com.google.cloud.firestore.FieldValue;
import com.google.cloud.firestore.Firestore;
import com.google.cloud.firestore.FirestoreOptions;
import in.kaamsetu.util.PrivacyGuard;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * Persists zero-PII preparation sessions in Google Cloud Firestore when configured
 * (strictly aligned with the `PreparationSession` schema in firebase-blueprint.json & firestore.rules),
 * accelerates concurrent reads/writes and anonymous multi-replica sessions with Redis when active,
 * and falls back seamlessly to bounded in-memory storage when neither is attached.
 */
@Service
public class SessionPersistenceService {

  private static final Logger log = LoggerFactory.getLogger(SessionPersistenceService.class);
  private static final int MAX_MEMORY_SESSIONS = 2000;

  private final Firestore firestore;
  private final RedisCacheService redisCacheService;
  private final ConcurrentHashMap<String, Map<String, Object>> memoryStore = new ConcurrentHashMap<>();

  public SessionPersistenceService(
      RedisCacheService redisCacheService,
      @Value("${kaamsetu.gcp.project-id:}") String projectId,
      @Value("${kaamsetu.gcp.firestore-database-id:(default)}") String databaseId) {
    this.redisCacheService = redisCacheService;
    Firestore initialized = null;
    if (projectId != null && !projectId.isBlank()) {
      try {
        FirestoreOptions.Builder builder = FirestoreOptions.getDefaultInstance().toBuilder()
            .setProjectId(projectId.trim());
        if (databaseId != null && !databaseId.isBlank()) {
          builder.setDatabaseId(databaseId.trim());
        }
        initialized = builder.build().getService();
        log.info("KaamSetu Firestore persistence enabled (project={}, db={})", projectId, databaseId);
      } catch (Exception ex) {
        log.warn("Firestore unavailable ({}); using Redis/memory fallback.", ex.getMessage());
      }
    }
    this.firestore = initialized;
  }

  public boolean isFirestoreActive() {
    return firestore != null;
  }

  public String storageMode() {
    boolean redisUp = redisCacheService.isConnected();
    if (firestore != null) {
      return redisUp ? "firestore+redis" : "firestore";
    }
    return redisUp ? "redis-session" : "session-memory";
  }

  private String redisSessionKey(String ownerId, String schemeId) {
    return "session:" + redisCacheService.sha256Key(ownerId, schemeId);
  }

  public Map<String, Object> saveSession(
      String ownerId, String schemeId, Map<String, Object> rawSession) {
    String key = ownerId + "::" + schemeId;
    Map<String, Object> apiView = sanitizeSession(ownerId, schemeId, rawSession, false);

    // Write-through to Redis so concurrent reads and anonymous sessions scale across all replicas
    boolean redisActive = redisCacheService.isConfigured();
    if (redisActive) {
      redisCacheService.putJson(
          redisSessionKey(ownerId, schemeId), apiView, redisCacheService.sessionTtlSeconds());
    }

    if (firestore != null && ownerId != null && !ownerId.startsWith("anon-")) {
      try {
        DocumentReference ref = firestore
            .collection("users")
            .document(ownerId)
            .collection("sessions")
            .document(schemeId);
        Map<String, Object> firestorePayload = sanitizeSession(ownerId, schemeId, rawSession, true);
        DocumentSnapshot existing = ref.get().get();
        if (existing.exists() && existing.contains("createdAt")) {
          firestorePayload.put("createdAt", existing.get("createdAt"));
        }
        ref.set(firestorePayload).get();
        return Map.of(
            "saved", true,
            "storage", redisCacheService.isConnected() ? "firestore+redis" : "firestore",
            "session", apiView);
      } catch (Exception ex) {
        log.warn("Firestore write failed ({}); falling back to Redis/memory.", ex.getMessage());
      }
    }

    if (redisActive && redisCacheService.isConnected()) {
      return Map.of("saved", true, "storage", "redis-session", "session", apiView);
    }

    if (memoryStore.size() >= MAX_MEMORY_SESSIONS) {
      memoryStore.clear();
    }
    memoryStore.put(key, apiView);
    return Map.of("saved", true, "storage", "session-memory", "session", apiView);
  }

  public Optional<Map<String, Object>> loadSession(String ownerId, String schemeId) {
    String redisKey = redisSessionKey(ownerId, schemeId);
    Optional<Map<String, Object>> cached =
        redisCacheService.getJson(redisKey, new TypeReference<Map<String, Object>>() {});
    if (cached.isPresent()) {
      return cached;
    }

    if (firestore != null && ownerId != null && !ownerId.startsWith("anon-")) {
      try {
        DocumentSnapshot snap = firestore
            .collection("users")
            .document(ownerId)
            .collection("sessions")
            .document(schemeId)
            .get()
            .get();
        if (snap.exists() && snap.getData() != null) {
          Map<String, Object> clean = new LinkedHashMap<>();
          for (Map.Entry<String, Object> entry : snap.getData().entrySet()) {
            Object val = entry.getValue();
            clean.put(entry.getKey(), val instanceof Timestamp ts ? ts.toString() : val);
          }
          redisCacheService.putJson(redisKey, clean, redisCacheService.sessionTtlSeconds());
          return Optional.of(clean);
        }
      } catch (Exception ex) {
        log.warn("Firestore read failed ({}); checking session memory.", ex.getMessage());
      }
    }
    return Optional.ofNullable(memoryStore.get(ownerId + "::" + schemeId));
  }

  public void deleteSession(String ownerId, String schemeId) {
    redisCacheService.delete(redisSessionKey(ownerId, schemeId));
    memoryStore.remove(ownerId + "::" + schemeId);
    if (firestore != null && ownerId != null && !ownerId.startsWith("anon-")) {
      try {
        firestore.collection("users")
            .document(ownerId)
            .collection("sessions")
            .document(schemeId)
            .delete()
            .get();
      } catch (Exception ex) {
        log.warn("Firestore delete failed ({})", ex.getMessage());
      }
    }
  }

  /**
   * Produces a payload matching `PreparationSession` in firebase-blueprint.json & firestore.rules:
   * ownerId, schemeId, schemeName, language, answers (map<string, int>), docConfirmed,
   * docSummary (optional), readyCount, totalCount, status, createdAt, updatedAt.
   */
  private Map<String, Object> sanitizeSession(
      String ownerId, String schemeId, Map<String, Object> input, boolean forFirestore) {
    Map<String, Object> safeInput = input == null ? Map.of() : input;
    Map<String, Object> clean = new LinkedHashMap<>();

    String safeSchemeId = clampStr(schemeId, 64, "pm_kisan");
    String schemeName = clampStr(
        String.valueOf(safeInput.getOrDefault("schemeName", safeSchemeId)),
        120,
        safeSchemeId);

    Object rawLang = safeInput.containsKey("language")
        ? safeInput.get("language")
        : safeInput.getOrDefault("languageCode", "en");
    String language = clampStr(String.valueOf(rawLang == null ? "en" : rawLang), 12, "en");

    int readyCount = clampInt(safeInput.get("readyCount"), 0, 0, 100);
    int totalCount = clampInt(safeInput.get("totalCount"), 0, 0, 100);
    boolean docConfirmed = asBool(safeInput.get("docConfirmed"), false);

    String rawStatus = String.valueOf(safeInput.getOrDefault("status", "in_progress"));
    String status = "ready_to_submit".equals(rawStatus) ? "ready_to_submit" : "in_progress";

    clean.put("ownerId", ownerId);
    clean.put("schemeId", safeSchemeId);
    clean.put("schemeName", PrivacyGuard.redactPii(schemeName));
    clean.put("language", language);
    clean.put("answers", sanitizeAnswers(safeInput.get("answers")));
    clean.put("docConfirmed", docConfirmed);

    Object rawSummary = safeInput.get("docSummary");
    if (rawSummary instanceof String s && !s.isBlank()) {
      clean.put("docSummary", clampStr(PrivacyGuard.redactPii(s), 400, ""));
    }

    clean.put("readyCount", readyCount);
    clean.put("totalCount", totalCount);
    clean.put("status", status);

    if (forFirestore) {
      clean.put("createdAt", FieldValue.serverTimestamp());
      clean.put("updatedAt", FieldValue.serverTimestamp());
    } else {
      String now = Instant.now().toString();
      clean.put("createdAt", now);
      clean.put("updatedAt", now);
    }
    return clean;
  }

  private Map<String, Integer> sanitizeAnswers(Object raw) {
    Map<String, Integer> result = new LinkedHashMap<>();
    if (raw instanceof Map<?, ?> map) {
      int count = 0;
      for (Map.Entry<?, ?> entry : map.entrySet()) {
        if (count >= 40) break;
        if (entry.getKey() == null || entry.getValue() == null) continue;
        String k = clampStr(String.valueOf(entry.getKey()), 64, "");
        if (k.isEmpty()) continue;
        int val = clampInt(entry.getValue(), -1, 0, 20);
        if (val >= 0) {
          result.put(k, val);
          count++;
        }
      }
    }
    return result;
  }

  private static int clampInt(Object value, int fallback, int min, int max) {
    if (value instanceof Number n) {
      return Math.max(min, Math.min(max, n.intValue()));
    }
    if (value instanceof String s) {
      try {
        return Math.max(min, Math.min(max, Integer.parseInt(s.trim())));
      } catch (NumberFormatException ignored) {
        return fallback;
      }
    }
    return fallback;
  }

  private static boolean asBool(Object value, boolean fallback) {
    if (value instanceof Boolean b) return b;
    return fallback;
  }

  private static String clampStr(String raw, int maxLen, String fallback) {
    if (raw == null || raw.isBlank()) return fallback;
    String trimmed = raw.trim();
    return trimmed.length() > maxLen ? trimmed.substring(0, maxLen) : trimmed;
  }
}
