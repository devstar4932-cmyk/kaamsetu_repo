package in.kaamsetu.notification;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * Strict multi-tier notification limiter protecting users from email fatigue and preventing
 * email provider quota exhaustion or unexpected billing spikes.
 *
 * <p>Enforces:
 * <ul>
 *   <li>Global daily service ceiling (default 500 emails/day IST)</li>
 *   <li>Per-recipient daily ceiling across non-transactional alerts (default 5 emails/day)</li>
 *   <li>Per-category sliding window caps (e.g., QUOTA_ALERT max 1 per 30 days)</li>
 *   <li>Exact deduplication key suppression for 24 hours (e.g., same payment/transaction ID)</li>
 * </ul>
 */
@Service
public class NotificationRateLimiter {

  private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
  private static final int MAX_TRACKED_KEYS = 5_000;

  private final int maxGlobalPerDay;
  private final int maxPerRecipientPerDay;

  private volatile LocalDate currentDay = LocalDate.now(IST);
  private final AtomicInteger globalSentToday = new AtomicInteger(0);
  private final AtomicInteger globalSuppressedToday = new AtomicInteger(0);

  private final ConcurrentHashMap<String, Deque<Instant>> windowBuckets = new ConcurrentHashMap<>();
  private final ConcurrentHashMap<String, Instant> dedupeCache = new ConcurrentHashMap<>();

  public NotificationRateLimiter(
      @Value("${kaamsetu.notification.limits.global-per-day:500}") int maxGlobalPerDay,
      @Value("${kaamsetu.notification.limits.per-recipient-per-day:5}") int maxPerRecipientPerDay) {
    this.maxGlobalPerDay = Math.max(10, Math.min(100_000, maxGlobalPerDay));
    this.maxPerRecipientPerDay = Math.max(1, Math.min(50, maxPerRecipientPerDay));
  }

  public record LimitDecision(
      boolean allowed, String reason, int remainingRecipientToday, int remainingGlobalToday) {}

  public synchronized LimitDecision tryAcquire(
      NotificationType type, String recipientEmail, String explicitDedupeKey) {
    rolloverDayIfNeeded();
    Instant now = Instant.now();

    // 1. Global circuit breaker
    int currentGlobal = globalSentToday.get();
    if (currentGlobal >= maxGlobalPerDay) {
      globalSuppressedToday.incrementAndGet();
      return new LimitDecision(
          false,
          "Global daily email limit reached (" + maxGlobalPerDay + "/day).",
          0,
          0);
    }

    String recipientHash = hashKey(recipientEmail == null ? "" : recipientEmail.trim().toLowerCase(Locale.ROOT));

    // 2. Exact deduplication (24h window)
    if (explicitDedupeKey != null && !explicitDedupeKey.isBlank()) {
      String dedupeHash = hashKey(type.name() + "|" + recipientHash + "|" + explicitDedupeKey.trim());
      Instant expiresAt = dedupeCache.get(dedupeHash);
      if (expiresAt != null && expiresAt.isAfter(now)) {
        globalSuppressedToday.incrementAndGet();
        return new LimitDecision(
            false,
            "Duplicate notification suppressed within 24h window.",
            remainingDailyForRecipient(recipientHash, now),
            Math.max(0, maxGlobalPerDay - currentGlobal));
      }
      pruneMapIfLarge(dedupeCache, now);
      dedupeCache.put(dedupeHash, now.plus(Duration.ofHours(24)));
    }

    // 3. Per-recipient daily cap (transactional receipts allow +2 buffer above daily non-critical cap)
    String dailyKey = "daily:" + recipientHash;
    int dailyLimit = type.isTransactional() ? maxPerRecipientPerDay + 2 : maxPerRecipientPerDay;
    Deque<Instant> dailyDeque = getPrunedDeque(dailyKey, Duration.ofHours(24), now);
    if (dailyDeque.size() >= dailyLimit) {
      globalSuppressedToday.incrementAndGet();
      return new LimitDecision(
          false,
          "Daily per-recipient email limit reached (" + dailyLimit + "/day).",
          0,
          Math.max(0, maxGlobalPerDay - currentGlobal));
    }

    // 4. Per-category sliding window cap (e.g. QUOTA_ALERT max 1/30d, PAYMENT_FAILED max 2/1h)
    String typeKey = "type:" + type.name() + ":" + recipientHash;
    Deque<Instant> typeDeque = getPrunedDeque(typeKey, type.window(), now);
    if (typeDeque.size() >= type.maxPerRecipientInWindow()) {
      globalSuppressedToday.incrementAndGet();
      return new LimitDecision(
          false,
          "Category limit reached for " + type.name() + " (max " + type.maxPerRecipientInWindow() + ").",
          Math.max(0, maxPerRecipientPerDay - dailyDeque.size()),
          Math.max(0, maxGlobalPerDay - currentGlobal));
    }

    // Record usage
    dailyDeque.addLast(now);
    typeDeque.addLast(now);
    int updatedGlobal = globalSentToday.incrementAndGet();

    return new LimitDecision(
        true,
        "allowed",
        Math.max(0, dailyLimit - dailyDeque.size()),
        Math.max(0, maxGlobalPerDay - updatedGlobal));
  }

  public Map<String, Object> getSummary() {
    rolloverDayIfNeeded();
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("maxGlobalPerDay", maxGlobalPerDay);
    out.put("maxPerRecipientPerDay", maxPerRecipientPerDay);
    out.put("globalSentToday", globalSentToday.get());
    out.put("globalRemainingToday", Math.max(0, maxGlobalPerDay - globalSentToday.get()));
    out.put("suppressedToday", globalSuppressedToday.get());
    Map<String, Object> categories = new LinkedHashMap<>();
    for (NotificationType t : NotificationType.values()) {
      categories.put(
          t.name(),
          Map.of(
              "transactional", t.isTransactional(),
              "maxPerRecipient", t.maxPerRecipientInWindow(),
              "windowHours", t.window().toHours()));
    }
    out.put("categories", categories);
    return out;
  }

  private void rolloverDayIfNeeded() {
    LocalDate today = LocalDate.now(IST);
    if (!today.equals(currentDay)) {
      currentDay = today;
      globalSentToday.set(0);
      globalSuppressedToday.set(0);
    }
  }

  private int remainingDailyForRecipient(String recipientHash, Instant now) {
    Deque<Instant> d = getPrunedDeque("daily:" + recipientHash, Duration.ofHours(24), now);
    return Math.max(0, maxPerRecipientPerDay - d.size());
  }

  private Deque<Instant> getPrunedDeque(String key, Duration window, Instant now) {
    if (windowBuckets.size() > MAX_TRACKED_KEYS) {
      windowBuckets.clear();
    }
    Deque<Instant> deque = windowBuckets.computeIfAbsent(key, k -> new ArrayDeque<>());
    Instant cutoff = now.minus(window);
    while (!deque.isEmpty() && deque.peekFirst().isBefore(cutoff)) {
      deque.pollFirst();
    }
    return deque;
  }

  private void pruneMapIfLarge(ConcurrentHashMap<String, Instant> map, Instant now) {
    if (map.size() > MAX_TRACKED_KEYS) {
      map.entrySet().removeIf(e -> e.getValue().isBefore(now));
      if (map.size() > MAX_TRACKED_KEYS) {
        map.clear();
      }
    }
  }

  private static String hashKey(String input) {
    try {
      MessageDigest md = MessageDigest.getInstance("SHA-256");
      byte[] digest = md.digest(input.getBytes(StandardCharsets.UTF_8));
      return HexFormat.of().formatHex(digest).substring(0, 24);
    } catch (Exception ex) {
      return Integer.toHexString(input.hashCode());
    }
  }
}
