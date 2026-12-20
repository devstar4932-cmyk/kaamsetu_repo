package in.kaamsetu.notification;

import java.time.Duration;

/**
 * Allowlisted notification categories supported by the KaamSetu Notification Microservice.
 * Each category carries its own per-recipient quota and deduplication window to prevent spam
 * and protect email provider budgets.
 */
public enum NotificationType {
  PLAN_ACTIVATED(true, 6, Duration.ofHours(24)),
  PAYMENT_FAILED(false, 2, Duration.ofHours(1)),
  PAYMENT_REFUNDED(true, 5, Duration.ofHours(24)),
  QUOTA_ALERT(false, 1, Duration.ofDays(30)),
  READINESS_REPORT(false, 3, Duration.ofHours(24)),
  SCHEME_SYNC_DIGEST(false, 2, Duration.ofHours(24)),
  ADMIN_PLAN_GRANT(true, 3, Duration.ofHours(24)),
  ADMIN_BROADCAST(false, 10, Duration.ofHours(24)),
  SMS_NOTIFICATION(true, 10, Duration.ofHours(24));

  private final boolean transactional;
  private final int maxPerRecipientInWindow;
  private final Duration window;

  NotificationType(boolean transactional, int maxPerRecipientInWindow, Duration window) {
    this.transactional = transactional;
    this.maxPerRecipientInWindow = maxPerRecipientInWindow;
    this.window = window;
  }

  public boolean isTransactional() {
    return transactional;
  }

  public int maxPerRecipientInWindow() {
    return maxPerRecipientInWindow;
  }

  public Duration window() {
    return window;
  }

  public static NotificationType fromString(String raw) {
    if (raw == null || raw.isBlank()) {
      return null;
    }
    String normalized = raw.trim().toUpperCase().replace('-', '_');
    for (NotificationType t : values()) {
      if (t.name().equals(normalized)) {
        return t;
      }
    }
    return null;
  }
}
