package in.kaamsetu.notification;

/**
 * Unified payload for rate-limited notifications sent through the standalone Notification
 * Microservice. All text fields are sanitized and HTML-escaped prior to dispatch.
 */
public record NotificationRequest(
    String type,
    String toEmail,
    String customerName,
    String planId,
    String billingCycle,
    Integer amountInr,
    String paymentMode,
    String transactionId,
    String orderId,
    String schemeName,
    String summaryText,
    String portalUrl,
    String reason,
    Integer addedCount,
    Integer totalSchemes,
    String dedupeKey,
    String toPhone,
    String customSubject,
    String customMessage) {}
