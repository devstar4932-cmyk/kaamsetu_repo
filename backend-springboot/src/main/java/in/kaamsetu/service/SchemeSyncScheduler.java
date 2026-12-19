package in.kaamsetu.service;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Daily midnight IST (00:00 Asia/Kolkata) token-optimized scheme discovery scheduler.
 * Sends only compact existing scheme slugs to Gemini with Google Search grounding,
 * discovers up to maxNew newly launched or missed Indian government schemes,
 * persists them into Cloud Firestore DB, and updates sync_meta/catalog.
 */
@Component
public class SchemeSyncScheduler {

  private static final Logger log = LoggerFactory.getLogger(SchemeSyncScheduler.class);

  private final SchemeCatalogService catalogService;
  private final GeminiService geminiService;
  private final SchemeVectorService vectorService;
  private final int defaultMaxNew;

  public SchemeSyncScheduler(
      SchemeCatalogService catalogService,
      GeminiService geminiService,
      SchemeVectorService vectorService,
      @Value("${kaamsetu.sync.max-new-per-run:3}") int defaultMaxNew) {
    this.catalogService = catalogService;
    this.geminiService = geminiService;
    this.vectorService = vectorService;
    this.defaultMaxNew = Math.max(1, Math.min(3, defaultMaxNew));
  }

  /**
   * Runs every day at 00:00:00 IST (Asia/Kolkata).
   */
  @Scheduled(cron = "0 0 0 * * *", zone = "Asia/Kolkata")
  public void scheduledMidnightSync() {
    if (!geminiService.isConfigured()) {
      log.info("Skipping scheduled midnight IST scheme sync: GEMINI_API_KEY not configured.");
      return;
    }
    try {
      Map<String, Object> report = runNightlyDeltaSync(null, defaultMaxNew, "scheduled-midnight-ist");
      log.info(
          "Midnight IST scheme sync complete: added={} total={} slugsSent={}",
          report.get("addedCount"),
          report.get("totalSchemes"),
          report.get("promptSlugsSent"));
    } catch (Exception ex) {
      log.warn("Scheduled midnight IST scheme sync failed: {}", ex.getMessage());
    }
  }

  @SuppressWarnings("unchecked")
  public Map<String, Object> runNightlyDeltaSync(
      List<String> overrideExistingIds, int requestedMaxNew, String mode) {
    catalogService.refreshFromFirestore();

    List<String> existingIds =
        (overrideExistingIds != null && !overrideExistingIds.isEmpty())
            ? overrideExistingIds
            : catalogService.getExistingSchemeIds();
    int maxNew = requestedMaxNew > 0 ? Math.min(3, requestedMaxNew) : defaultMaxNew;

    Map<String, Object> discovered = geminiService.discoverDeltaSchemes(existingIds, maxNew);
    List<Map<String, Object>> candidates =
        (List<Map<String, Object>>) discovered.getOrDefault("newSchemes", List.of());

    List<Map<String, Object>> uniqueCandidates = candidates.stream()
        .filter(c -> !vectorService.isNearDuplicate(c, 0.86))
        .toList();

    List<Map<String, Object>> persisted =
        catalogService.upsertNewSchemesOnly(uniqueCandidates, "system-midnight-sync");
    for (Map<String, Object> added : persisted) {
      vectorService.upsertScheme(added);
    }
    catalogService.writeSyncMetadata(persisted.size(), mode, "system-midnight-sync");

    Map<String, Object> report = new LinkedHashMap<>();
    report.put("newSchemes", persisted);
    report.put("addedCount", persisted.size());
    report.put("totalSchemes", catalogService.count());
    report.put("sources", discovered.getOrDefault("sources", List.of()));
    report.put("promptSlugsSent", existingIds.size());
    report.put("tokenOptimization", "id-only-delta+minimal-verifier+vector-dedup");
    report.put("tokenUsage", discovered.getOrDefault("tokenUsage", Map.of()));
    report.put("trigger", mode);
    return report;
  }
}
