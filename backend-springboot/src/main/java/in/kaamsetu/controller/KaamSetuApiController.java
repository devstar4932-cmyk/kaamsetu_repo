package in.kaamsetu.controller;

import com.fasterxml.jackson.core.type.TypeReference;
import in.kaamsetu.service.DocumentStorageService;
import in.kaamsetu.service.GeminiService;
import in.kaamsetu.service.NotificationClientService;
import in.kaamsetu.service.PaymentService;
import in.kaamsetu.service.RedisCacheService;
import in.kaamsetu.service.SchemeCatalogService;
import in.kaamsetu.service.SchemeSyncScheduler;
import in.kaamsetu.service.SchemeVectorService;
import in.kaamsetu.service.SessionPersistenceService;
import in.kaamsetu.service.VoiceSessionTokenService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
public class KaamSetuApiController {

  private static final Set<String> ALLOWED_MIME =
      Set.of("image/jpeg", "image/png", "image/webp", "application/pdf");

  private final GeminiService geminiService;
  private final SchemeCatalogService schemeCatalogService;
  private final SchemeSyncScheduler schemeSyncScheduler;
  private final SchemeVectorService schemeVectorService;
  private final VoiceSessionTokenService voiceTokenService;
  private final SessionPersistenceService sessionPersistenceService;
  private final DocumentStorageService documentStorageService;
  private final RedisCacheService redisCacheService;
  private final PaymentService paymentService;
  private final NotificationClientService notificationClientService;
  private final String syncJobSecret;
  private final ConcurrentHashMap<String, Map<String, Object>> syncJobs = new ConcurrentHashMap<>();

  public KaamSetuApiController(
      GeminiService geminiService,
      SchemeCatalogService schemeCatalogService,
      SchemeSyncScheduler schemeSyncScheduler,
      SchemeVectorService schemeVectorService,
      VoiceSessionTokenService voiceTokenService,
      SessionPersistenceService sessionPersistenceService,
      DocumentStorageService documentStorageService,
      RedisCacheService redisCacheService,
      PaymentService paymentService,
      NotificationClientService notificationClientService,
      @Value("${kaamsetu.sync.job-secret:}") String syncJobSecret) {
    this.geminiService = geminiService;
    this.schemeCatalogService = schemeCatalogService;
    this.schemeSyncScheduler = schemeSyncScheduler;
    this.schemeVectorService = schemeVectorService;
    this.voiceTokenService = voiceTokenService;
    this.sessionPersistenceService = sessionPersistenceService;
    this.documentStorageService = documentStorageService;
    this.redisCacheService = redisCacheService;
    this.paymentService = paymentService;
    this.notificationClientService = notificationClientService;
    this.syncJobSecret = syncJobSecret == null ? "" : syncJobSecret.trim();
  }

  @GetMapping("/health")
  public Map<String, Object> health() {
    Map<String, Object> status = new LinkedHashMap<>();
    status.put("ok", true);
    status.put("backend", "spring-boot-java-21");
    status.put("geminiConfigured", geminiService.isConfigured());
    status.put("genAiJavaSdkReady", geminiService.isJavaSdkReady());
    status.put("schemeCount", schemeCatalogService.count());
    status.put("schemeCatalogStorage", schemeCatalogService.storageMode());
    status.put("persistence", sessionPersistenceService.storageMode());
    status.put("redis", redisCacheService.status());
    status.put(
        "rateLimiter", redisCacheService.isConnected() ? "redis-distributed" : "local-memory");
    status.put("paymentGateway", paymentService.isLiveMode() ? "razorpay-live" : "sandbox");
    status.put("notificationService", notificationClientService.status());
    status.put("documentStorage", documentStorageService.isGcsActive() ? "gcs-transient" : "transient-memory");
    return status;
  }

  @GetMapping("/config/monetization")
  public Map<String, Object> monetizationConfig() {
    return schemeCatalogService.getMonetizationConfig();
  }

  // ---- Backend-Driven & Firestore-Synced Scheme Catalog ----

  @GetMapping("/schemes")
  public Map<String, Object> listSchemes(
      @RequestParam(required = false) String level,
      @RequestParam(required = false) String state,
      @RequestParam(required = false) String sector,
      @RequestParam(required = false) String q) {
    List<Map<String, Object>> filtered =
        schemeCatalogService.listSchemes(level, state, sector, q);
    return Map.of("schemes", filtered, "total", filtered.size(), "count", filtered.size());
  }

  @GetMapping("/schemes/{id}")
  public Map<String, Object> getScheme(@PathVariable String id) {
    return schemeCatalogService
        .findById(id)
        .map(scheme -> Map.<String, Object>of("scheme", scheme))
        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Scheme not found."));
  }

  public record DiscoverSchemeRequest(String query, String stateName) {}

  @SuppressWarnings("unchecked")
  @PostMapping("/schemes/discover")
  public Map<String, Object> discoverScheme(
      HttpServletRequest request,
      @RequestHeader(value = "Authorization", required = false) String authHeader,
      @RequestBody DiscoverSchemeRequest body) {
    if (body == null || body.query() == null || body.query().trim().length() < 3) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST, "Enter a Central or State scheme name to discover and sync.");
    }
    enforceRateLimit(
        request,
        "discover",
        8,
        600,
        "Too many live AI scheme searches right now. Please wait a few minutes and try again.");
    String safeQuery = body.query().trim();
    if (safeQuery.length() > 120) {
      safeQuery = safeQuery.substring(0, 120);
    }
    String safeState = body.stateName() == null ? "" : body.stateName().trim();
    if (safeState.length() > 60) {
      safeState = safeState.substring(0, 60);
    }
    String verifiedOwnerId = schemeCatalogService
        .verifyFirebaseBearerToken(authHeader)
        .map(SchemeCatalogService.VerifiedFirebaseUser::uid)
        .orElse("public-discovery");
    Map<String, Object> discovered = geminiService.discoverScheme(safeQuery, safeState);
    Map<String, Object> scheme = (Map<String, Object>) discovered.get("scheme");
    if (scheme != null) {
      Map<String, Object> persisted = schemeCatalogService.upsertScheme(scheme, verifiedOwnerId);
      discovered.put("scheme", persisted);
      schemeVectorService.upsertScheme(persisted);
    }
    return discovered;
  }

  private void enforceRateLimit(
      HttpServletRequest request,
      String bucket,
      int maxRequests,
      long windowSeconds,
      String errorMessage) {
    String forwarded = request.getHeader("X-Forwarded-For");
    String clientIp =
        (forwarded != null && !forwarded.isBlank())
            ? forwarded.split(",")[0].trim()
            : (request.getRemoteAddr() != null ? request.getRemoteAddr() : "unknown");
    boolean allowed =
        redisCacheService.tryConsumeRateLimit(bucket, clientIp, maxRequests, windowSeconds);
    if (!allowed) {
      throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, errorMessage);
    }
  }

  @GetMapping("/vectors/stats")
  public Map<String, Object> vectorStats() {
    return schemeVectorService.stats();
  }

  @GetMapping("/vectors/search")
  public Map<String, Object> vectorSearch(
      @RequestParam(defaultValue = "") String q,
      @RequestParam(defaultValue = "6") int topK) {
    int safeK = Math.max(1, Math.min(20, topK));
    List<Map<String, Object>> hits = schemeVectorService.search(q, safeK).stream()
        .map(h -> Map.<String, Object>of(
            "scheme", h.entry().scheme(),
            "score", Math.round(h.score() * 1000.0) / 1000.0,
            "compactChunk", h.entry().compactChunk()))
        .toList();
    return Map.of("query", q, "count", hits.size(), "hits", hits, "tokensUsed", 0, "engine", "local-tfidf-256");
  }

  @PostMapping("/vectors/build")
  public Map<String, Object> vectorBuild(
      @RequestHeader(value = "Authorization", required = false) String authHeader) {
    requireVerifiedAdmin(authHeader);
    int rebuilt = schemeVectorService.rebuildFromCatalog();
    return Map.of("mode", "local", "localUpdated", rebuilt, "tokensUsed", 0, "stats", schemeVectorService.stats());
  }

  @PostMapping("/schemes/sync")
  public Map<String, Object> syncSchemes(
      @RequestHeader(value = "Authorization", required = false) String authHeader) {
    SchemeCatalogService.VerifiedFirebaseUser admin = requireVerifiedAdmin(authHeader);
    int synced = schemeCatalogService.syncSeedCatalogToFirestore(admin.uid());
    schemeCatalogService.refreshFromFirestore();
    return Map.of(
        "syncedCount", synced,
        "totalSchemes", schemeCatalogService.count(),
        "storage", schemeCatalogService.storageMode());
  }

  public record NightlySyncJobRequest(
      List<String> existingIds, Integer maxNew, String trigger, Boolean async) {}

  private boolean isAuthorizedSyncJob(String authHeader, String providedSecret) {
    String trimmedProvided = providedSecret == null ? "" : providedSecret.trim();
    boolean secretAuthorized = !syncJobSecret.isEmpty()
        && !trimmedProvided.isEmpty()
        && MessageDigest.isEqual(
            syncJobSecret.getBytes(StandardCharsets.UTF_8),
            trimmedProvided.getBytes(StandardCharsets.UTF_8));
    return secretAuthorized || schemeCatalogService.verifyAdminBearerToken(authHeader);
  }

  private void pruneSyncJobsIfNeeded() {
    if (syncJobs.size() <= 30) {
      return;
    }
    syncJobs.entrySet().removeIf(e -> !"running".equals(e.getValue().get("status")));
  }

  @PostMapping("/jobs/sync-schemes")
  public ResponseEntity<Map<String, Object>> runSyncSchemesJob(
      @RequestHeader(value = "Authorization", required = false) String authHeader,
      @RequestHeader(value = "X-Sync-Secret", required = false) String providedSecret,
      @RequestBody(required = false) NightlySyncJobRequest body) {
    String trigger = (body != null && body.trigger() != null && !body.trigger().isBlank())
        ? body.trigger().trim()
        : "api-job-trigger";
    if (!isAuthorizedSyncJob(authHeader, providedSecret)) {
      throw new ResponseStatusException(
          HttpStatus.UNAUTHORIZED, "Valid X-Sync-Secret or Owner Admin authentication required.");
    }
    int maxNew = body != null && body.maxNew() != null ? body.maxNew() : 3;
    List<String> existingIds = body != null ? body.existingIds() : null;

    if (body != null && Boolean.TRUE.equals(body.async())) {
      pruneSyncJobsIfNeeded();
      String jobId = "sync_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
      Map<String, Object> running = new LinkedHashMap<>();
      running.put("jobId", jobId);
      running.put("status", "running");
      running.put("startedAt", System.currentTimeMillis());
      syncJobs.put(jobId, running);
      redisCacheService.putJson("sync:job:" + jobId, running, 900);

      CompletableFuture.runAsync(() -> {
        try {
          Map<String, Object> report = schemeSyncScheduler.runNightlyDeltaSync(existingIds, maxNew, trigger);
          Map<String, Object> done = new LinkedHashMap<>(report);
          done.put("jobId", jobId);
          done.put("status", "completed");
          done.put("completedAt", System.currentTimeMillis());
          syncJobs.put(jobId, done);
          redisCacheService.putJson("sync:job:" + jobId, done, 900);
        } catch (Exception ex) {
          Map<String, Object> failed = new HashMap<>();
          failed.put("jobId", jobId);
          failed.put("status", "failed");
          failed.put("completedAt", System.currentTimeMillis());
          failed.put("error", ex.getMessage() != null ? ex.getMessage() : "Nightly delta sync failed.");
          syncJobs.put(jobId, failed);
          redisCacheService.putJson("sync:job:" + jobId, failed, 900);
        }
      });

      return ResponseEntity.accepted().body(running);
    }

    return ResponseEntity.ok(schemeSyncScheduler.runNightlyDeltaSync(existingIds, maxNew, trigger));
  }

  @GetMapping("/jobs/sync-schemes/{jobId}")
  public Map<String, Object> getSyncSchemesJobStatus(
      @PathVariable String jobId,
      @RequestHeader(value = "Authorization", required = false) String authHeader,
      @RequestHeader(value = "X-Sync-Secret", required = false) String providedSecret) {
    if (!isAuthorizedSyncJob(authHeader, providedSecret)) {
      throw new ResponseStatusException(
          HttpStatus.UNAUTHORIZED, "Valid X-Sync-Secret or Owner Admin authentication required.");
    }
    String safeId = jobId == null ? "" : jobId.trim();
    if (!safeId.matches("^sync_[a-zA-Z0-9]{6,32}$")) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid sync job ID.");
    }
    Map<String, Object> local = syncJobs.get(safeId);
    if (local != null) {
      return local;
    }
    return redisCacheService
        .getJson("sync:job:" + safeId, new TypeReference<Map<String, Object>>() {})
        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Sync job not found or expired."));
  }

  // ---- Real-Time Voice Ephemeral Token Minting (Spring Session + HMAC) ----

  public record VoiceTokenRequest(String languageName, String schemeName, String schemePortal) {}

  @PostMapping("/voice/session-token")
  public Map<String, Object> mintVoiceToken(
      HttpSession session,
      @RequestBody(required = false) VoiceTokenRequest body) {
    if (!geminiService.isConfigured()) {
      throw new ResponseStatusException(
          HttpStatus.SERVICE_UNAVAILABLE,
          "GEMINI_API_KEY is not configured on the Spring Boot server.");
    }
    VoiceSessionTokenService.MintResult minted = voiceTokenService.mintToken(
        session,
        body != null ? body.languageName() : "English",
        body != null ? body.schemeName() : "General Central & State Schemes",
        body != null ? body.schemePortal() : "india.gov.in");
    return Map.of(
        "token", minted.token(),
        "sessionId", minted.sessionId(),
        "expiresAt", minted.expiresAt(),
        "liveModel", minted.liveModel(),
        "wsPath", minted.wsPath());
  }

  // ---- Firestore + Session-Only Memory Fallback Persistence ----

  @GetMapping("/sessions/{schemeId}")
  public Map<String, Object> getSession(
      HttpSession httpSession,
      @PathVariable String schemeId,
      @RequestHeader(value = "Authorization", required = false) String authHeader) {
    String ownerId = resolveVerifiedOwnerId(authHeader, httpSession);
    return sessionPersistenceService
        .loadSession(ownerId, schemeId)
        .map(s -> Map.<String, Object>of(
            "found", true,
            "storage", sessionPersistenceService.storageMode(),
            "session", s))
        .orElseGet(() -> Map.of(
            "found", false,
            "storage", sessionPersistenceService.storageMode()));
  }

  @PutMapping("/sessions/{schemeId}")
  public Map<String, Object> saveSession(
      HttpSession httpSession,
      @PathVariable String schemeId,
      @RequestHeader(value = "Authorization", required = false) String authHeader,
      @RequestBody Map<String, Object> payload) {
    String ownerId = resolveVerifiedOwnerId(authHeader, httpSession);
    return sessionPersistenceService.saveSession(ownerId, schemeId, payload);
  }

  @DeleteMapping("/sessions/{schemeId}")
  public Map<String, Object> deleteSession(
      HttpSession httpSession,
      @PathVariable String schemeId,
      @RequestHeader(value = "Authorization", required = false) String authHeader) {
    String ownerId = resolveVerifiedOwnerId(authHeader, httpSession);
    sessionPersistenceService.deleteSession(ownerId, schemeId);
    return Map.of("deleted", true);
  }

  private SchemeCatalogService.VerifiedFirebaseUser requireVerifiedAdmin(String authHeader) {
    Optional<SchemeCatalogService.VerifiedFirebaseUser> user =
        schemeCatalogService.verifyFirebaseBearerToken(authHeader);
    if (user.isEmpty() || !schemeCatalogService.verifyAdminBearerToken(authHeader)) {
      throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Owner Admin verification failed.");
    }
    return user.get();
  }

  private String resolveVerifiedOwnerId(String authHeader, HttpSession session) {
    if (authHeader != null && !authHeader.isBlank()) {
      return schemeCatalogService
          .verifyFirebaseBearerToken(authHeader)
          .map(SchemeCatalogService.VerifiedFirebaseUser::uid)
          .orElseThrow(() -> new ResponseStatusException(
              HttpStatus.UNAUTHORIZED, "Invalid or expired Firebase ID token."));
    }
    return "anon-" + session.getId();
  }

  // ---- Gemini AI Endpoints ----

  public record VoiceAskRequest(
      String question,
      String languageName,
      String schemeName,
      String schemePortal,
      String checklistSummary) {}

  @PostMapping("/voice-ask")
  public Map<String, Object> voiceAsk(
      HttpServletRequest request, @RequestBody VoiceAskRequest body) {
    if (body == null || body.question() == null || body.question().isBlank()) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Please provide a question.");
    }
    enforceRateLimit(
        request,
        "voice_ask",
        30,
        60,
        "Too many voice questions right now. Please wait a moment and try again.");

    Map<String, Object> resolved = schemeVectorService.resolveQuestion(
        body.question(), body.languageName(), body.schemeName());
    if (Boolean.TRUE.equals(resolved.get("answeredDirectly"))) {
      Map<String, Object> direct = new LinkedHashMap<>();
      direct.put("answer", resolved.get("answer"));
      direct.put("followUps", resolved.getOrDefault("followUps", List.of()));
      direct.put("privacyWarning", null);
      direct.put("source", "vector-db");
      direct.put("tokensUsed", 0);
      return direct;
    }

    String compactContext = String.valueOf(resolved.getOrDefault("compactContext", ""));
    Object rawStateCode = resolved.get("mentionedStateCode");
    String mentionedStateCode = rawStateCode == null ? null : String.valueOf(rawStateCode);
    boolean useGoogleSearch = Boolean.TRUE.equals(resolved.get("needsGroundedSearch"));

    String cacheKey =
        "ai:voice:v2:"
            + redisCacheService.sha256Key(
                body.schemeName(), body.languageName(), body.question(), body.checklistSummary());
    Optional<Map<String, Object>> cached =
        redisCacheService.getJson(cacheKey, new TypeReference<Map<String, Object>>() {});
    if (cached.isPresent()) {
      Map<String, Object> hit = new LinkedHashMap<>(cached.get());
      hit.put("cacheHit", true);
      hit.put("source", "redis-cache");
      hit.put("tokensUsed", 0);
      return hit;
    }

    Map<String, Object> result =
        geminiService.voiceAsk(
            body.question(),
            body.languageName(),
            body.schemeName(),
            body.schemePortal(),
            body.checklistSummary(),
            compactContext,
            mentionedStateCode,
            useGoogleSearch);
    if (result != null && result.get("privacyWarning") == null && result.get("answer") != null) {
      redisCacheService.putJson(cacheKey, result, redisCacheService.aiCacheTtlSeconds());
    }
    return result;
  }

  public record ChatRequest(
      String message,
      List<Map<String, String>> history,
      String languageName,
      String schemeName,
      String schemePortal,
      String checklistSummary) {}

  @PostMapping("/chat")
  public Map<String, Object> chat(HttpServletRequest request, @RequestBody ChatRequest body) {
    if (body == null || body.message() == null || body.message().isBlank()) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Message cannot be empty.");
    }
    enforceRateLimit(
        request,
        "chat",
        30,
        60,
        "Too many chat messages right now. Please wait a moment and try again.");

    Map<String, Object> resolved = schemeVectorService.resolveQuestion(
        body.message(), body.languageName(), body.schemeName());
    if (Boolean.TRUE.equals(resolved.get("answeredDirectly"))) {
      Map<String, Object> direct = new LinkedHashMap<>();
      direct.put("answer", resolved.get("answer"));
      direct.put("privacyWarning", null);
      direct.put("source", "vector-db");
      direct.put("tokensUsed", 0);
      return direct;
    }
    String compactContext = String.valueOf(resolved.getOrDefault("compactContext", ""));
    Object rawStateCode = resolved.get("mentionedStateCode");
    String mentionedStateCode = rawStateCode == null ? null : String.valueOf(rawStateCode);
    boolean useGoogleSearch = Boolean.TRUE.equals(resolved.get("needsGroundedSearch"));
    return geminiService.chat(
        body.message(),
        body.history(),
        body.languageName(),
        body.schemeName(),
        body.schemePortal(),
        body.checklistSummary(),
        compactContext,
        mentionedStateCode,
        useGoogleSearch);
  }

  public record ExtractDocumentRequest(
      String base64Data,
      String mimeType,
      String fileName,
      String schemeName,
      String languageName) {}

  @PostMapping("/extract-document")
  public Map<String, Object> extractDocument(
      HttpServletRequest request, @RequestBody ExtractDocumentRequest body) {
    if (body == null || body.base64Data() == null || body.base64Data().isBlank()
        || body.mimeType() == null || body.mimeType().isBlank()) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST, "Uploaded file data and MIME type are required.");
    }
    if (!ALLOWED_MIME.contains(body.mimeType())) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST, "Please upload a PDF, JPG, PNG, or WEBP document.");
    }
    enforceRateLimit(
        request,
        "extract_doc",
        10,
        600,
        "Too many document scans right now. Please wait a few minutes and try again.");

    DocumentStorageService.TransientHandle staged = documentStorageService.stageTransientDocument(
        body.base64Data(), body.mimeType(), body.fileName());
    try {
      return geminiService.extractDocument(
          body.base64Data(),
          body.mimeType(),
          body.fileName(),
          body.schemeName(),
          body.languageName());
    } finally {
      documentStorageService.purgeTransientDocument(staged);
    }
  }

  public record VerifyOfficialRequest(String schemeName, String portalUrl, String languageName) {}

  @PostMapping("/verify-official")
  public Map<String, Object> verifyOfficial(
      HttpServletRequest request, @RequestBody VerifyOfficialRequest body) {
    if (body == null || body.schemeName() == null || body.schemeName().isBlank()) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Scheme name is required.");
    }
    enforceRateLimit(
        request,
        "verify_official",
        15,
        600,
        "Too many official verification requests right now. Please wait a moment and try again.");

    String cacheKey =
        "ai:verify:"
            + redisCacheService.sha256Key(body.schemeName(), body.portalUrl(), body.languageName());
    Optional<Map<String, Object>> cached =
        redisCacheService.getJson(cacheKey, new TypeReference<Map<String, Object>>() {});
    if (cached.isPresent()) {
      Map<String, Object> hit = new LinkedHashMap<>(cached.get());
      hit.put("cacheHit", true);
      hit.put("source", "redis-cache");
      return hit;
    }

    Map<String, Object> result =
        geminiService.verifyOfficial(body.schemeName(), body.portalUrl(), body.languageName());
    if (result != null && result.get("summary") != null) {
      redisCacheService.putJson(cacheKey, result, redisCacheService.verifyTtlSeconds());
    }
    return result;
  }

  public record TtsRequest(String text, String language) {}

  @PostMapping("/tts")
  public Map<String, Object> tts(@RequestBody TtsRequest body) {
    if (body == null || body.text() == null || body.text().isBlank()) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST, "Text is required for speech generation.");
    }
    return geminiService.synthesizeSpeech(body.text(), body.language());
  }

  public record TranscribeRequest(String audioBase64, String mimeType, String languageName) {}

  @PostMapping("/transcribe")
  public Map<String, Object> transcribe(@RequestBody TranscribeRequest body) {
    if (body == null || body.audioBase64() == null || body.audioBase64().isBlank()) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Recorded audio data is required.");
    }
    return geminiService.transcribeAudio(body.audioBase64(), body.mimeType(), body.languageName());
  }
}
