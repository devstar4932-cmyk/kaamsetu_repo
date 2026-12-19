package in.kaamsetu.service;

import com.google.cloud.firestore.DocumentReference;
import com.google.cloud.firestore.DocumentSnapshot;
import com.google.cloud.firestore.Firestore;
import com.google.cloud.firestore.FirestoreOptions;
import in.kaamsetu.util.PrivacyGuard;
import java.time.Instant;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * Persists zero-PII preparation sessions in Google Cloud Firestore when configured,
 * and falls back seamlessly to session-only in-memory storage when unauthenticated
 * or when Firestore credentials are not attached.
 */
@Service
public class SessionPersistenceService {

  private static final Logger log = LoggerFactory.getLogger(SessionPersistenceService.class);

  private final Firestore firestore;
  private final ConcurrentHashMap<String, Map<String, Object>> memoryStore = new ConcurrentHashMap<>();

  public SessionPersistenceService(
      @Value("${kaamsetu.gcp.project-id:}") String projectId,
      @Value("${kaamsetu.gcp.firestore-database-id:(default)}") String databaseId) {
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
        log.warn("Firestore unavailable ({}); using session-only memory fallback.", ex.getMessage());
      }
    }
    this.firestore = initialized;
  }

  public boolean isFirestoreActive() {
    return firestore != null;
  }

  public String storageMode() {
    return firestore != null ? "firestore" : "session-memory";
  }

  public Map<String, Object> saveSession(
      String ownerId, String schemeId, Map<String, Object> rawSession) {
    String key = ownerId + "::" + schemeId;
    Map<String, Object> sanitized = sanitizeSession(ownerId, schemeId, rawSession);

    if (firestore != null && ownerId != null && !ownerId.startsWith("anon-")) {
      try {
        DocumentReference ref = firestore
            .collection("users")
            .document(ownerId)
            .collection("sessions")
            .document(schemeId);
        ref.set(sanitized).get();
        return Map.of("saved", true, "storage", "firestore", "session", sanitized);
      } catch (Exception ex) {
        log.warn("Firestore write failed ({}); falling back to session-only memory.", ex.getMessage());
      }
    }

    memoryStore.put(key, sanitized);
    return Map.of("saved", true, "storage", "session-memory", "session", sanitized);
  }

  public Optional<Map<String, Object>> loadSession(String ownerId, String schemeId) {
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
          return Optional.of(new HashMap<>(snap.getData()));
        }
      } catch (Exception ex) {
        log.warn("Firestore read failed ({}); checking session memory.", ex.getMessage());
      }
    }
    return Optional.ofNullable(memoryStore.get(ownerId + "::" + schemeId));
  }

  public void deleteSession(String ownerId, String schemeId) {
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

  private Map<String, Object> sanitizeSession(
      String ownerId, String schemeId, Map<String, Object> input) {
    Map<String, Object> clean = new LinkedHashMap<>();
    clean.put("ownerId", ownerId);
    clean.put("schemeId", schemeId);
    clean.put("languageCode", String.valueOf(input.getOrDefault("languageCode", "en")));
    clean.put("intakeStep", input.getOrDefault("intakeStep", 0));
    clean.put("answers", redactMapValues(input.get("answers")));
    clean.put("documentStatus", input.getOrDefault("documentStatus", Map.of()));
    clean.put("confirmedFields", input.getOrDefault("confirmedFields", Map.of()));
    clean.put("updatedAt", Instant.now().toString());
    return clean;
  }

  @SuppressWarnings("unchecked")
  private Map<String, String> redactMapValues(Object raw) {
    Map<String, String> result = new LinkedHashMap<>();
    if (raw instanceof Map<?, ?> map) {
      for (Map.Entry<?, ?> entry : map.entrySet()) {
        if (entry.getKey() != null && entry.getValue() != null) {
          result.put(
              String.valueOf(entry.getKey()),
              PrivacyGuard.redactPii(String.valueOf(entry.getValue())));
        }
      }
    }
    return result;
  }
}
