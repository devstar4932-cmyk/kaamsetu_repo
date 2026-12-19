package in.kaamsetu.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.cloud.firestore.FieldValue;
import com.google.cloud.firestore.Firestore;
import com.google.cloud.firestore.FirestoreOptions;
import com.google.cloud.firestore.QueryDocumentSnapshot;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;

/**
 * Serves Central, State, and UT government schemes from Cloud Firestore (`schemes` collection)
 * merged with the canonical 43-scheme seed in classpath:data/schemes.json, and supports
 * live upserts/syncing of newly discovered schemes.
 */
@Service
public class SchemeCatalogService {

  private static final Logger log = LoggerFactory.getLogger(SchemeCatalogService.class);

  private final Firestore firestore;
  private final Map<String, Map<String, Object>> catalogCache = new ConcurrentHashMap<>();
  private final List<String> seedOrder = new ArrayList<>();

  public SchemeCatalogService(
      ObjectMapper objectMapper,
      @Value("${kaamsetu.gcp.project-id:}") String projectId,
      @Value("${kaamsetu.gcp.firestore-database-id:(default)}") String databaseId) {
    // 1. Load canonical seed templates (used ONLY to bootstrap an empty Firestore DB or offline fallback)
    List<Map<String, Object>> seedTemplates = new ArrayList<>();
    try {
      ClassPathResource resource = new ClassPathResource("data/schemes.json");
      try (InputStream is = resource.getInputStream()) {
        List<Map<String, Object>> seedList =
            objectMapper.readValue(is, new TypeReference<List<Map<String, Object>>>() {});
        for (Map<String, Object> scheme : seedList) {
          String id = asString(scheme.get("id"));
          if (!id.isEmpty()) {
            seedTemplates.add(new LinkedHashMap<>(scheme));
            seedOrder.add(id);
          }
        }
      }
    } catch (Exception ex) {
      throw new IllegalStateException("Failed to load classpath:data/schemes.json", ex);
    }

    // 2. Connect to Cloud Firestore (`schemes` collection) and auto-seed if empty
    Firestore initialized = null;
    if (projectId != null && !projectId.isBlank()) {
      try {
        FirestoreOptions.Builder builder = FirestoreOptions.getDefaultInstance().toBuilder()
            .setProjectId(projectId.trim());
        if (databaseId != null && !databaseId.isBlank()) {
          builder.setDatabaseId(databaseId.trim());
        }
        initialized = builder.build().getService();
        int loadedFromDb = refreshFromFirestore(initialized);
        if (loadedFromDb == 0 && !seedTemplates.isEmpty()) {
          int seeded = writeTemplatesToFirestore(initialized, seedTemplates, "system-bootstrap");
          loadedFromDb = refreshFromFirestore(initialized);
          writeSyncMetadata(initialized, loadedFromDb, seeded, "startup-auto-seed", "system-bootstrap");
          log.info("Auto-seeded {} schemes into empty Cloud Firestore DB.", seeded);
        }
        log.info(
            "SchemeCatalogService connected to Cloud Firestore DB (project={}, db={}, firestoreSchemes={})",
            projectId,
            databaseId,
            catalogCache.size());
      } catch (Exception ex) {
        log.warn("Firestore scheme catalog unavailable ({}); falling back to seed memory.", ex.getMessage());
      }
    }
    this.firestore = initialized;

    if (this.firestore == null && catalogCache.isEmpty()) {
      for (Map<String, Object> scheme : seedTemplates) {
        catalogCache.put(asString(scheme.get("id")), scheme);
      }
    }
  }

  public boolean isFirestoreBacked() {
    return firestore != null;
  }

  public String storageMode() {
    return firestore != null ? "firestore-db" : "seed-memory";
  }

  public int refreshFromFirestore() {
    if (firestore != null) {
      return refreshFromFirestore(firestore);
    }
    return catalogCache.size();
  }

  private int refreshFromFirestore(Firestore db) {
    try {
      List<QueryDocumentSnapshot> docs =
          db.collection("schemes").whereEqualTo("isPublished", true).limit(250).get().get().getDocuments();
      if (!docs.isEmpty()) {
        catalogCache.clear();
        for (QueryDocumentSnapshot doc : docs) {
          Map<String, Object> data = new LinkedHashMap<>(doc.getData());
          data.putIfAbsent("id", doc.getId());
          catalogCache.put(doc.getId(), data);
          if (!seedOrder.contains(doc.getId())) {
            seedOrder.add(0, doc.getId());
          }
        }
      }
      return docs.size();
    } catch (Exception ex) {
      log.warn("Could not hydrate schemes from Firestore ({})", ex.getMessage());
      return 0;
    }
  }

  private int writeTemplatesToFirestore(
      Firestore db, List<Map<String, Object>> schemes, String ownerId) {
    int synced = 0;
    String safeOwner = ownerId == null || ownerId.isBlank() ? "system-sync" : ownerId.trim();
    for (Map<String, Object> scheme : schemes) {
      String id = asString(scheme.get("id"));
      if (id.isEmpty()) continue;
      try {
        Map<String, Object> docData = new LinkedHashMap<>(scheme);
        docData.put("isPublished", true);
        docData.putIfAbsent("ownerId", safeOwner);
        docData.putIfAbsent("createdAt", FieldValue.serverTimestamp());
        docData.put("updatedAt", FieldValue.serverTimestamp());
        db.collection("schemes").document(id).set(docData).get();
        synced++;
      } catch (Exception ex) {
        log.warn("Failed syncing scheme {} to Firestore: {}", id, ex.getMessage());
      }
    }
    return synced;
  }

  public int syncSeedCatalogToFirestore(String ownerId) {
    if (firestore == null) {
      return 0;
    }
    int synced = writeTemplatesToFirestore(firestore, new ArrayList<>(catalogCache.values()), ownerId);
    writeSyncMetadata(firestore, catalogCache.size(), synced, "manual-seed-sync", ownerId);
    return synced;
  }

  public List<String> getExistingSchemeIds() {
    List<String> ids = new ArrayList<>(catalogCache.keySet());
    ids.sort(String::compareTo);
    return ids;
  }

  public List<Map<String, Object>> upsertNewSchemesOnly(
      List<Map<String, Object>> candidates, String ownerId) {
    List<Map<String, Object>> added = new ArrayList<>();
    for (Map<String, Object> candidate : candidates) {
      String id = asString(candidate.get("id"));
      if (id.isEmpty() || catalogCache.containsKey(id)) {
        continue;
      }
      added.add(upsertScheme(candidate, ownerId));
    }
    return added;
  }

  public void writeSyncMetadata(int addedCount, String mode, String ownerId) {
    if (firestore != null) {
      writeSyncMetadata(firestore, catalogCache.size(), addedCount, mode, ownerId);
    }
  }

  private void writeSyncMetadata(
      Firestore db, int schemeCount, int lastAddedCount, String mode, String ownerId) {
    try {
      Map<String, Object> meta = new LinkedHashMap<>();
      meta.put("seeded", true);
      meta.put("schemeCount", Math.max(0, Math.min(500, schemeCount)));
      meta.put("lastAddedCount", Math.max(0, Math.min(500, lastAddedCount)));
      meta.put("lastSyncMode", mode == null || mode.isBlank() ? "delta-sync" : mode);
      meta.put("ownerId", ownerId == null || ownerId.isBlank() ? "system-scheduler" : ownerId.trim());
      meta.put("updatedAt", FieldValue.serverTimestamp());
      db.collection("sync_meta").document("catalog").set(meta).get();
    } catch (Exception ex) {
      log.warn("Could not write sync_meta/catalog ({})", ex.getMessage());
    }
  }

  public Map<String, Object> upsertScheme(Map<String, Object> scheme, String ownerId) {
    String id = asString(scheme.get("id"));
    if (id.isEmpty()) {
      throw new IllegalArgumentException("Scheme id is required.");
    }
    Map<String, Object> clean = new LinkedHashMap<>(scheme);
    catalogCache.put(id, clean);
    if (!seedOrder.contains(id)) {
      seedOrder.add(0, id);
    }

    if (firestore != null) {
      try {
        Map<String, Object> dbDoc = new LinkedHashMap<>(clean);
        dbDoc.put("isPublished", true);
        dbDoc.put("ownerId", ownerId == null || ownerId.isBlank() ? "system-sync" : ownerId.trim());
        dbDoc.putIfAbsent("createdAt", FieldValue.serverTimestamp());
        dbDoc.put("updatedAt", FieldValue.serverTimestamp());
        firestore.collection("schemes").document(id).set(dbDoc).get();
      } catch (Exception ex) {
        log.warn("Failed persisting scheme {} to Firestore ({}); cached in memory.", id, ex.getMessage());
      }
    }
    return clean;
  }

  public List<Map<String, Object>> listSchemes(
      String level, String state, String sector, String query) {
    String normLevel = normalize(level);
    String normState = normalize(state);
    String normSector = normalize(sector);
    String normQuery = normalize(query);

    List<Map<String, Object>> ordered = new ArrayList<>();
    for (String id : seedOrder) {
      Map<String, Object> item = catalogCache.get(id);
      if (item != null) {
        ordered.add(item);
      }
    }
    for (Map.Entry<String, Map<String, Object>> entry : catalogCache.entrySet()) {
      if (!seedOrder.contains(entry.getKey())) {
        ordered.add(0, entry.getValue());
      }
    }

    return ordered.stream()
        .filter(s -> {
          if (!normLevel.isEmpty() && !"all".equals(normLevel)) {
            if (!normLevel.equals(normalize(asString(s.get("level"))))) {
              return false;
            }
          }
          if (!normState.isEmpty() && !"all".equals(normState)) {
            String sState = normalize(asString(s.get("stateCode")));
            String sLevel = normalize(asString(s.get("level")));
            if (!normState.equals(sState) && !"central".equals(sLevel)) {
              return false;
            }
          }
          if (!normSector.isEmpty() && !"all".equals(normSector)) {
            if (!normSector.equals(normalize(asString(s.get("sector"))))) {
              return false;
            }
          }
          if (!normQuery.isEmpty()) {
            String haystack = String.join(
                " ",
                asString(s.get("name")),
                asString(s.get("shortName")),
                asString(s.get("stateLabel")),
                asString(s.get("sector")),
                asString(s.get("summary")),
                asString(s.get("portalLabel")),
                asString(s.get("benefitLine"))).toLowerCase(Locale.ROOT);
            return haystack.contains(normQuery);
          }
          return true;
        })
        .toList();
  }

  public Optional<Map<String, Object>> findById(String id) {
    if (id == null || id.isBlank()) {
      return Optional.empty();
    }
    return Optional.ofNullable(catalogCache.get(id.trim()));
  }

  public int count() {
    return catalogCache.size();
  }

  private static String asString(Object value) {
    return value == null ? "" : String.valueOf(value);
  }

  private static String normalize(String value) {
    return value == null ? "" : value.trim().toLowerCase(Locale.ROOT);
  }
}
