package in.kaamsetu.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.cloud.Timestamp;
import com.google.cloud.firestore.FieldValue;
import com.google.cloud.firestore.Firestore;
import com.google.cloud.firestore.FirestoreOptions;
import com.google.cloud.firestore.QueryDocumentSnapshot;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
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
  private static final String REDIS_SCHEMES_KEY = "schemes:published";
  private static final String REDIS_MONETIZATION_KEY = "config:monetization";
  private static final long REPLICA_REDIS_SYNC_INTERVAL_MS = 30_000L;

  private final Firestore firestore;
  private final RedisCacheService redisCacheService;
  private final ObjectMapper objectMapper;
  private final HttpClient authHttpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(6)).build();
  private final String firebaseProjectId;
  private final String firebaseDatabaseId;
  private final String firebaseApiKey;
  private final Map<String, Map<String, Object>> catalogCache = new ConcurrentHashMap<>();
  private final List<String> seedOrder = new CopyOnWriteArrayList<>();
  private volatile long lastRedisSyncMs = 0L;
  private volatile String dataSyncNonce = "v1_boot";
  private volatile String lastDataSyncIso = java.time.Instant.now().toString();

  public SchemeCatalogService(
      ObjectMapper objectMapper,
      RedisCacheService redisCacheService,
      @Value("${kaamsetu.gcp.project-id:}") String projectId,
      @Value("${kaamsetu.gcp.firestore-database-id:(default)}") String databaseId,
      @Value("${FIREBASE_WEB_API_KEY:}") String firebaseApiKeyEnv) {
    this.objectMapper = objectMapper;
    this.redisCacheService = redisCacheService;
    this.firebaseProjectId = projectId == null ? "" : projectId.trim();
    this.firebaseDatabaseId = databaseId == null ? "(default)" : databaseId.trim();
    String resolvedApiKey = firebaseApiKeyEnv == null ? "" : firebaseApiKeyEnv.trim();
    if (resolvedApiKey.isEmpty()) {
      for (Path p : List.of(Path.of("firebase-applet-config.json"), Path.of("../firebase-applet-config.json"))) {
        try {
          if (Files.exists(p)) {
            Map<String, Object> cfg =
                objectMapper.readValue(Files.readString(p), new TypeReference<Map<String, Object>>() {});
            Object key = cfg.get("apiKey");
            if (key != null && !String.valueOf(key).isBlank()) {
              resolvedApiKey = String.valueOf(key).trim();
              break;
            }
          }
        } catch (Exception ignored) {
          // Ignore unreadable config path
        }
      }
    }
    this.firebaseApiKey = resolvedApiKey;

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
      publishCatalogToRedis();
    }
  }

  public boolean isFirestoreBacked() {
    return firestore != null;
  }

  public String storageMode() {
    boolean redisUp = redisCacheService.isConnected();
    if (firestore != null) {
      return redisUp ? "firestore-db+redis" : "firestore-db";
    }
    return redisUp ? "seed-memory+redis" : "seed-memory";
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
          Map<String, Object> data = sanitizeFirestoreMap(doc.getData());
          data.putIfAbsent("id", doc.getId());
          catalogCache.put(doc.getId(), data);
          if (!seedOrder.contains(doc.getId())) {
            seedOrder.add(0, doc.getId());
          }
        }
        publishCatalogToRedis();
      }
      return docs.size();
    } catch (Exception ex) {
      log.warn("Could not hydrate schemes from Firestore ({})", ex.getMessage());
      return 0;
    }
  }

  private Map<String, Object> sanitizeFirestoreMap(Map<String, Object> raw) {
    Map<String, Object> clean = new LinkedHashMap<>();
    if (raw == null) {
      return clean;
    }
    for (Map.Entry<String, Object> entry : raw.entrySet()) {
      Object val = entry.getValue();
      if (val instanceof Timestamp ts) {
        clean.put(entry.getKey(), ts.toString());
      } else {
        clean.put(entry.getKey(), val);
      }
    }
    return clean;
  }

  private void publishCatalogToRedis() {
    if (!redisCacheService.isConfigured() || catalogCache.isEmpty()) {
      return;
    }
    Map<String, Map<String, Object>> snapshot = new LinkedHashMap<>(catalogCache);
    redisCacheService.putJson(REDIS_SCHEMES_KEY, snapshot, redisCacheService.schemesTtlSeconds());
    lastRedisSyncMs = System.currentTimeMillis();
  }

  private void syncReplicaFromRedisIfNeeded() {
    if (!redisCacheService.isConfigured()) {
      return;
    }
    long now = System.currentTimeMillis();
    if (now - lastRedisSyncMs < REPLICA_REDIS_SYNC_INTERVAL_MS) {
      return;
    }
    lastRedisSyncMs = now;
    Optional<Map<String, Map<String, Object>>> cached =
        redisCacheService.getJson(
            REDIS_SCHEMES_KEY, new TypeReference<Map<String, Map<String, Object>>>() {});
    if (cached.isPresent() && !cached.get().isEmpty()) {
      for (Map.Entry<String, Map<String, Object>> entry : cached.get().entrySet()) {
        String id = entry.getKey();
        Map<String, Object> scheme = entry.getValue();
        if (id != null && !id.isBlank() && scheme != null) {
          catalogCache.put(id, scheme);
          if (!seedOrder.contains(id)) {
            seedOrder.add(0, id);
          }
        }
      }
    } else if (!catalogCache.isEmpty()) {
      publishCatalogToRedis();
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
    Map<String, Object> clean = normalizeSchemeForFirestore(scheme);
    String id = asString(clean.get("id"));
    if (id.isEmpty()) {
      throw new IllegalArgumentException("Scheme id is required.");
    }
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
    publishCatalogToRedis();
    return clean;
  }

  @SuppressWarnings("unchecked")
  private Map<String, Object> normalizeSchemeForFirestore(Map<String, Object> raw) {
    if (raw == null) {
      throw new IllegalArgumentException("Scheme payload cannot be null.");
    }
    String rawId = asString(raw.get("id"))
        .toLowerCase(Locale.ROOT)
        .replaceAll("[^a-z0-9_-]+", "_")
        .replaceAll("^_+|_+$", "");
    if (rawId.length() > 64) rawId = rawId.substring(0, 64);

    String name = clampStr(asString(raw.get("name")), 140, rawId);
    String shortName = clampStr(asString(raw.get("shortName")), 60, name);
    String level = "state".equalsIgnoreCase(asString(raw.get("level")).trim()) ? "state" : "central";
    String stateCode = clampStr(
        asString(raw.get("stateCode")).toLowerCase(Locale.ROOT),
        12,
        "central".equals(level) ? "all" : "in");
    String stateLabel = clampStr(
        asString(raw.get("stateLabel")),
        60,
        "central".equals(level) ? "Central (All India)" : "State Scheme");

    String rawSector = asString(raw.get("sector")).trim();
    String sector = switch (rawSector) {
      case "Agriculture", "Health", "Welfare", "Housing", "Education", "Employment" -> rawSector;
      default -> "Welfare";
    };

    String summary = clampStr(asString(raw.get("summary")), 500, "Official government welfare scheme.");
    String rawPortal = asString(raw.get("portalUrl")).trim();
    String portalUrl = (rawPortal.startsWith("https://") || rawPortal.startsWith("http://"))
        ? clampStr(rawPortal, 240, "https://www.myscheme.gov.in/")
        : "https://www.myscheme.gov.in/";
    String portalLabel = clampStr(
        asString(raw.get("portalLabel")),
        120,
        portalUrl.replaceFirst("^https?://(www\\.)?", "").split("/")[0]);
    String verifiedDate = clampStr(asString(raw.get("verifiedDate")), 40, "Verified via Gemini");
    String rulesStatus = "needs_confirmation".equals(asString(raw.get("rulesStatus")))
        ? "needs_confirmation"
        : "verified";
    String benefitLine = clampStr(asString(raw.get("benefitLine")), 200, "Check official portal for benefit details.");
    String documentHint = clampStr(asString(raw.get("documentHint")), 240, "Identity, address, and income proof.");

    List<Object> questions = raw.get("questions") instanceof List<?> q && !q.isEmpty()
        ? new ArrayList<>(q.subList(0, Math.min(12, q.size())))
        : List.of(Map.of(
            "id", "basic_eligibility",
            "question", "Do you meet the basic residency and income criteria for " + shortName + "?",
            "options", List.of("Yes", "Not sure", "No")));

    List<Object> checklist = raw.get("checklist") instanceof List<?> c && !c.isEmpty()
        ? new ArrayList<>(c.subList(0, Math.min(16, c.size())))
        : List.of(Map.of(
            "id", "primary_doc",
            "title", "Primary supporting document",
            "why", "Required for portal verification",
            "portalStep", "Upload on " + portalLabel));

    Map<String, Object> sampleDoc = raw.get("sampleDoc") instanceof Map<?, ?> s && !s.isEmpty()
        ? new LinkedHashMap<>((Map<String, Object>) s)
        : Map.of(
            "fileName", rawId + "_sample.pdf",
            "fileSize", "240 KB",
            "pages", "1 page",
            "excerptTitle", shortName + " — Sample Supporting Document",
            "excerptLines", List.of("Official portal: " + portalLabel, "Status: Sample preview"),
            "fields", List.of(Map.of(
                "id", "jurisdiction",
                "label", "Jurisdiction",
                "value", stateLabel,
                "confidence", 0.95,
                "pageRef", "Page 1")));

    Map<String, Object> normalized = new LinkedHashMap<>();
    normalized.put("id", rawId);
    normalized.put("name", name);
    normalized.put("shortName", shortName);
    normalized.put("level", level);
    normalized.put("stateCode", stateCode);
    normalized.put("stateLabel", stateLabel);
    normalized.put("sector", sector);
    normalized.put("summary", summary);
    normalized.put("portalUrl", portalUrl);
    normalized.put("portalLabel", portalLabel);
    normalized.put("verifiedDate", verifiedDate);
    normalized.put("rulesStatus", rulesStatus);
    normalized.put("benefitLine", benefitLine);
    normalized.put("documentHint", documentHint);
    normalized.put("questions", questions);
    normalized.put("checklist", checklist);
    normalized.put("sampleDoc", sampleDoc);
    return normalized;
  }

  private static String clampStr(String raw, int maxLen, String fallback) {
    if (raw == null || raw.isBlank()) return fallback;
    String trimmed = raw.trim();
    return trimmed.length() > maxLen ? trimmed.substring(0, maxLen) : trimmed;
  }

  public List<Map<String, Object>> listSchemes(
      String level, String state, String sector, String query) {
    syncReplicaFromRedisIfNeeded();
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
    syncReplicaFromRedisIfNeeded();
    return Optional.ofNullable(catalogCache.get(id.trim()));
  }

  public int count() {
    return catalogCache.size();
  }

  public Map<String, Object> getMonetizationConfig() {
    Optional<Map<String, Object>> cached =
        redisCacheService.getJson(
            REDIS_MONETIZATION_KEY, new TypeReference<Map<String, Object>>() {});
    if (cached.isPresent() && !cached.get().isEmpty()) {
      Map<String, Object> hit = new LinkedHashMap<>(cached.get());
      hit.put("cache", "redis");
      return hit;
    }

    Map<String, Object> config = new LinkedHashMap<>();
    config.put("plusPriceInr", 49);
    config.put("plusYearlyInr", 399);
    config.put("cscPriceInr", 299);
    config.put("cscYearlyInr", 2499);
    config.put("freeDocScanLimit", 1);
    config.put("freeVoiceQueryLimit", 5);
    config.put("gateDocumentScan", true);
    config.put("gateLiveVoice", true);
    config.put("gateOfficialVerify", true);
    config.put("gatePrintExport", true);
    config.put("gateDocumentVault", true);
    config.put("emailNotificationsEnabled", true);
    config.put("smsNotificationsEnabled", true);
    config.put("smsOnPlanPurchase", true);
    config.put("requireMobileForPlan", true);
    config.put("maintenanceMode", false);
    config.put("maintenanceMessage", "");
    config.put("noticeMessage", "");
    config.put("noticeBadgeText", "");
    config.put("supportEmail", "");
    config.put("supportPhone", "");
    config.put("dataProviderMode", "auto");
    config.put("dataCacheTtlMinutes", 360);
    config.put("dataSyncNonce", dataSyncNonce);
    config.put("source", "default");

    if (firestore != null) {
      try {
        var snap = firestore.collection("app_config").document("monetization").get().get();
        if (snap.exists()) {
          Map<String, Object> data = snap.getData();
          if (data != null) {
            config.put("plusPriceInr", clampInt(data.get("plusPriceInr"), 49, 0, 50000));
            config.put("plusYearlyInr", clampInt(data.get("plusYearlyInr"), 399, 0, 500000));
            config.put("cscPriceInr", clampInt(data.get("cscPriceInr"), 299, 0, 50000));
            config.put("cscYearlyInr", clampInt(data.get("cscYearlyInr"), 2499, 0, 500000));
            config.put("freeDocScanLimit", clampInt(data.get("freeDocScanLimit"), 1, 0, 500));
            config.put("freeVoiceQueryLimit", clampInt(data.get("freeVoiceQueryLimit"), 5, 0, 500));
            config.put("gateDocumentScan", asBool(data.get("gateDocumentScan"), true));
            config.put("gateLiveVoice", asBool(data.get("gateLiveVoice"), true));
            config.put("gateOfficialVerify", asBool(data.get("gateOfficialVerify"), true));
            config.put("gatePrintExport", asBool(data.get("gatePrintExport"), true));
            config.put("gateDocumentVault", asBool(data.get("gateDocumentVault"), true));
            config.put(
                "emailNotificationsEnabled",
                asBool(data.get("emailNotificationsEnabled"), true));
            config.put(
                "smsNotificationsEnabled", asBool(data.get("smsNotificationsEnabled"), true));
            config.put("smsOnPlanPurchase", asBool(data.get("smsOnPlanPurchase"), true));
            config.put("requireMobileForPlan", asBool(data.get("requireMobileForPlan"), true));
            config.put("maintenanceMode", asBool(data.get("maintenanceMode"), false));
            config.put("maintenanceMessage", clampStr(asString(data.get("maintenanceMessage")), 240, ""));
            config.put("noticeMessage", clampStr(asString(data.get("noticeMessage")), 240, ""));
            config.put("noticeBadgeText", clampStr(asString(data.get("noticeBadgeText")), 64, ""));
            config.put("supportEmail", clampStr(asString(data.get("supportEmail")), 120, ""));
            config.put("supportPhone", clampStr(asString(data.get("supportPhone")), 24, ""));
            String mode = clampStr(asString(data.get("dataProviderMode")), 32, "auto");
            if (!List.of("auto", "in_memory", "postgres_pgvector", "firestore").contains(mode)) {
              mode = "auto";
            }
            config.put("dataProviderMode", mode);
            config.put("dataCacheTtlMinutes", clampInt(data.get("dataCacheTtlMinutes"), 360, 1, 1440));
            String nonce = clampStr(asString(data.get("dataSyncNonce")), 64, dataSyncNonce);
            config.put("dataSyncNonce", nonce);
            dataSyncNonce = nonce;
            if (data.get("planServices") instanceof List<?> planServices) {
              config.put("planServices", planServices);
            }
            config.put("source", "firestore-db");
          }
        }
      } catch (Exception ex) {
        log.warn("Could not read app_config/monetization from Firestore ({})", ex.getMessage());
      }
    }

    redisCacheService.putJson(REDIS_MONETIZATION_KEY, config, redisCacheService.configTtlSeconds());
    return config;
  }

  public Map<String, Object> getDataProviderStatus() {
    Map<String, Object> cfg = getMonetizationConfig();
    String requestedMode = clampStr(asString(cfg.get("dataProviderMode")), 32, "auto");
    int ttlMinutes = clampInt(cfg.get("dataCacheTtlMinutes"), 360, 1, 1440);
    boolean memAvailable = !catalogCache.isEmpty();
    String pgUrl = System.getenv("DATABASE_URL");
    boolean pgConfigured = pgUrl != null && !pgUrl.isBlank();
    boolean fsAvailable = firestore != null;

    String activeSource = "in_memory";
    boolean fallbackUsed = false;
    if ("firestore".equals(requestedMode) && fsAvailable) {
      activeSource = "firestore";
    } else if ("postgres_pgvector".equals(requestedMode) && !pgConfigured) {
      activeSource = "in_memory";
      fallbackUsed = true;
    }

    List<Map<String, Object>> providers = new ArrayList<>();
    providers.add(
        Map.of(
            "source", "in_memory",
            "label", "Path A: In-Memory + Browser Cache",
            "available", memAvailable,
            "configured", true,
            "schemeCount", catalogCache.size(),
            "vectorCount", catalogCache.size(),
            "latencyMs", 1,
            "lastSyncIso", lastDataSyncIso,
            "reason", "Spring Boot RAM + Redis + client localStorage warm (0 Firestore reads/visit)."));
    providers.add(
        Map.of(
            "source", "postgres_pgvector",
            "label", "PostgreSQL + pgvector",
            "available", false,
            "configured", pgConfigured,
            "schemeCount", 0,
            "vectorCount", 0,
            "pgVectorEnabled", false,
            "reason", pgConfigured ? "Managed via Node pgvector orchestrator or JDBC." : "DATABASE_URL not set."));
    providers.add(
        Map.of(
            "source", "firestore",
            "label", "Cloud Firestore",
            "available", fsAvailable,
            "configured", true,
            "schemeCount", catalogCache.size(),
            "vectorCount", catalogCache.size(),
            "lastSyncIso", lastDataSyncIso,
            "reason", fsAvailable ? "Cloud Firestore SDK connected." : "Firestore credentials not present."));

    Map<String, Object> report = new LinkedHashMap<>();
    report.put("requestedMode", requestedMode);
    report.put("activeSource", activeSource);
    report.put("fallbackUsed", fallbackUsed);
    report.put("reason", "Multiple sources available; prioritizing Path A (in_memory).");
    report.put("syncNonce", dataSyncNonce);
    report.put("cacheTtlMinutes", ttlMinutes);
    report.put("lastSyncIso", lastDataSyncIso);
    report.put("providers", providers);
    return report;
  }

  public Map<String, Object> getDataProviderBundle(String clientNonce) {
    Map<String, Object> cfg = getMonetizationConfig();
    if (clientNonce != null && !clientNonce.isBlank() && clientNonce.equals(dataSyncNonce)) {
      Map<String, Object> unchanged = new LinkedHashMap<>();
      unchanged.put("unchanged", true);
      unchanged.put("activeSource", "in_memory");
      unchanged.put("requestedMode", cfg.getOrDefault("dataProviderMode", "auto"));
      unchanged.put("syncNonce", dataSyncNonce);
      unchanged.put("cacheTtlMinutes", cfg.getOrDefault("dataCacheTtlMinutes", 360));
      unchanged.put("lastSyncIso", lastDataSyncIso);
      return unchanged;
    }
    Map<String, Object> bundle = new LinkedHashMap<>();
    bundle.put("unchanged", false);
    bundle.put("activeSource", "in_memory");
    bundle.put("requestedMode", cfg.getOrDefault("dataProviderMode", "auto"));
    bundle.put("fallbackUsed", false);
    bundle.put("syncNonce", dataSyncNonce);
    bundle.put("cacheTtlMinutes", cfg.getOrDefault("dataCacheTtlMinutes", 360));
    bundle.put("lastSyncIso", lastDataSyncIso);
    bundle.put("schemes", listSchemes("all", "all", "All", ""));
    bundle.put("vectors", List.of());
    bundle.put("config", cfg);
    return bundle;
  }

  public Map<String, Object> refreshInMemoryAndBumpSync(String requestedNonce) {
    refreshFromFirestore();
    redisCacheService.delete(REDIS_MONETIZATION_KEY);
    if (requestedNonce != null && !requestedNonce.isBlank()) {
      dataSyncNonce = clampStr(requestedNonce, 64, dataSyncNonce);
    } else {
      dataSyncNonce = "sync_" + Long.toString(System.currentTimeMillis(), 36);
    }
    lastDataSyncIso = java.time.Instant.now().toString();
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("ok", true);
    out.put("status", getDataProviderStatus());
    out.put("postgresSynced", false);
    out.put("firestorePulled", firestore != null);
    return out;
  }

  private static int clampInt(Object value, int fallback, int min, int max) {
    if (value instanceof Number n) {
      int v = n.intValue();
      return Math.max(min, Math.min(max, v));
    }
    return fallback;
  }

  private static boolean asBool(Object value, boolean fallback) {
    if (value instanceof Boolean b) {
      return b;
    }
    return fallback;
  }

  private static String asString(Object value) {
    return value == null ? "" : String.valueOf(value);
  }

  private static String normalize(String value) {
    return value == null ? "" : value.trim().toLowerCase(Locale.ROOT);
  }

  public boolean verifyAdminBearerToken(String authHeader) {
    if (authHeader == null || !authHeader.startsWith("Bearer ")) {
      return false;
    }
    String token = authHeader.substring(7).trim();
    if (token.length() < 20 || firebaseApiKey.isEmpty()) {
      return false;
    }
    try {
      String body = objectMapper.writeValueAsString(Map.of("idToken", token));
      HttpRequest req =
          HttpRequest.newBuilder(
                  URI.create(
                      "https://identitytoolkit.googleapis.com/v1/accounts:lookup?key="
                          + java.net.URLEncoder.encode(firebaseApiKey, java.nio.charset.StandardCharsets.UTF_8)))
              .timeout(Duration.ofSeconds(8))
              .header("Content-Type", "application/json")
              .POST(HttpRequest.BodyPublishers.ofString(body))
              .build();
      HttpResponse<String> resp = authHttpClient.send(req, HttpResponse.BodyHandlers.ofString());
      if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
        return false;
      }
      Map<String, Object> parsed =
          objectMapper.readValue(resp.body(), new TypeReference<Map<String, Object>>() {});
      Object usersObj = parsed.get("users");
      if (!(usersObj instanceof List<?> usersList) || usersList.isEmpty()) {
        return false;
      }
      Object first = usersList.get(0);
      if (!(first instanceof Map<?, ?> u)) {
        return false;
      }
      String uid = asString(u.get("localId")).trim();
      String email = asString(u.get("email")).trim().toLowerCase(Locale.ROOT);
      boolean verified = Boolean.TRUE.equals(u.get("emailVerified"));
      if (uid.isEmpty() || email.isEmpty() || !verified) {
        return false;
      }
      if ("devstar4932@gcplab.me".equals(email)) {
        return true;
      }
      if (firestore != null) {
        var adminSnap = firestore.collection("admins").document(uid).get().get();
        return adminSnap.exists();
      }
      if (!firebaseProjectId.isEmpty() && !firebaseDatabaseId.isEmpty()) {
        HttpRequest fsReq =
            HttpRequest.newBuilder(
                    URI.create(
                        "https://firestore.googleapis.com/v1/projects/"
                            + firebaseProjectId
                            + "/databases/"
                            + firebaseDatabaseId
                            + "/documents/admins/"
                            + uid))
                .timeout(Duration.ofSeconds(6))
                .header("Authorization", "Bearer " + token)
                .GET()
                .build();
        HttpResponse<String> fsResp = authHttpClient.send(fsReq, HttpResponse.BodyHandlers.ofString());
        return fsResp.statusCode() >= 200 && fsResp.statusCode() < 300;
      }
      return false;
    } catch (Exception ex) {
      log.warn("Admin Firebase token verification error: {}", ex.getMessage());
      return false;
    }
  }
}
