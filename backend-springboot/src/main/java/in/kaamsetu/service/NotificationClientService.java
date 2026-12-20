package in.kaamsetu.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * Non-blocking HTTP client that forwards rate-limited notification events (plan activations,
 * payment failures, refunds, quota alerts, readiness summaries, and midnight sync digests)
 * to the standalone KaamSetu Notification Microservice (port 8081 / separate Cloud Run service).
 */
@Service
public class NotificationClientService {

  private static final Logger log = LoggerFactory.getLogger(NotificationClientService.class);

  private final ObjectMapper objectMapper;
  private final HttpClient httpClient;
  private final String serviceUrl;
  private final String internalSecret;

  public NotificationClientService(
      ObjectMapper objectMapper,
      @Value("${kaamsetu.notifications.service-url:}") String serviceUrl,
      @Value("${kaamsetu.notifications.internal-secret:}") String internalSecret) {
    this.objectMapper = objectMapper;
    this.httpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(4)).build();
    String trimmed = serviceUrl == null ? "" : serviceUrl.trim().replaceAll("/+$", "");
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
      this.serviceUrl = trimmed;
    } else {
      this.serviceUrl = "";
    }
    this.internalSecret = internalSecret == null ? "" : internalSecret.trim();
  }

  public boolean isConfigured() {
    return !serviceUrl.isEmpty();
  }

  public String status() {
    if (serviceUrl.isEmpty()) {
      return "not-configured";
    }
    try {
      HttpRequest req =
          HttpRequest.newBuilder(URI.create(serviceUrl + "/health"))
              .timeout(Duration.ofSeconds(2))
              .GET()
              .build();
      HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
      if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
        return "connected";
      }
      return "degraded";
    } catch (Exception ex) {
      return "unreachable";
    }
  }

  @SuppressWarnings("unchecked")
  public Map<String, Object> fetchHealthSnapshot() {
    if (serviceUrl.isEmpty()) {
      return Map.of();
    }
    try {
      HttpRequest req =
          HttpRequest.newBuilder(URI.create(serviceUrl + "/health"))
              .timeout(Duration.ofSeconds(2))
              .GET()
              .build();
      HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
      if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
        return objectMapper.readValue(resp.body(), new TypeReference<Map<String, Object>>() {});
      }
    } catch (Exception ignored) {
      // Non-critical status snapshot
    }
    return Map.of();
  }

  @SuppressWarnings("unchecked")
  public Map<String, Object> fetchLimitsSummary() {
    Object limits = fetchHealthSnapshot().get("limits");
    if (limits instanceof Map<?, ?> map) {
      return (Map<String, Object>) map;
    }
    return Map.of();
  }

  public String smsProviderStatus() {
    Object sms = fetchHealthSnapshot().get("smsProvider");
    return sms == null || String.valueOf(sms).isBlank() ? "log-only" : String.valueOf(sms);
  }

  public boolean notifyPlanActivatedAsync(
      String toEmail,
      String customerName,
      String planId,
      String billingCycle,
      int amountInr,
      String paymentMode,
      String transactionId,
      String orderId) {
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("type", "PLAN_ACTIVATED");
    payload.put("toEmail", safe(toEmail));
    payload.put("customerName", safeOr(customerName, "KaamSetu Member"));
    payload.put("planId", safeOr(planId, "plus"));
    payload.put("billingCycle", safeOr(billingCycle, "monthly"));
    payload.put("amountInr", Math.max(0, amountInr));
    payload.put("paymentMode", safeOr(paymentMode, "razorpay"));
    payload.put("transactionId", safe(transactionId));
    payload.put("orderId", safe(orderId));
    payload.put("dedupeKey", safe(transactionId));
    return dispatchAsync(payload, true);
  }

  public boolean notifyPaymentFailedAsync(
      String toEmail, String customerName, String planId, int amountInr, String orderId, String reason) {
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("type", "PAYMENT_FAILED");
    payload.put("toEmail", safe(toEmail));
    payload.put("customerName", safeOr(customerName, "KaamSetu Member"));
    payload.put("planId", safeOr(planId, "plus"));
    payload.put("amountInr", Math.max(0, amountInr));
    payload.put("orderId", safe(orderId));
    payload.put("reason", safeOr(reason, "Bank or UPI authorization did not complete."));
    payload.put("dedupeKey", safe(orderId));
    return dispatchAsync(payload, true);
  }

  public boolean notifyPaymentRefundedAsync(
      String toEmail, String customerName, String planId, int amountInr, String transactionId) {
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("type", "PAYMENT_REFUNDED");
    payload.put("toEmail", safe(toEmail));
    payload.put("customerName", safeOr(customerName, "KaamSetu Member"));
    payload.put("planId", safeOr(planId, "plus"));
    payload.put("amountInr", Math.max(0, amountInr));
    payload.put("transactionId", safe(transactionId));
    payload.put("dedupeKey", safe(transactionId));
    return dispatchAsync(payload, true);
  }

  public boolean notifyQuotaAlertAsync(String toEmail, String customerName, String reason) {
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("type", "QUOTA_ALERT");
    payload.put("toEmail", safe(toEmail));
    payload.put("customerName", safeOr(customerName, "KaamSetu Member"));
    payload.put("reason", safeOr(reason, "Monthly free allowance reached."));
    return dispatchAsync(payload, true);
  }

  public boolean notifyReadinessReportAsync(
      String toEmail, String customerName, String schemeName, String summaryText, String portalUrl) {
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("type", "READINESS_REPORT");
    payload.put("toEmail", safe(toEmail));
    payload.put("customerName", safeOr(customerName, "KaamSetu Member"));
    payload.put("schemeName", safeOr(schemeName, "Government Scheme Readiness Packet"));
    payload.put("summaryText", safe(summaryText));
    payload.put("portalUrl", safe(portalUrl));
    return dispatchAsync(payload, true);
  }

  public boolean notifyAdminPlanGrantAsync(
      String toEmail, String customerName, String planId, String billingCycle) {
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("type", "ADMIN_PLAN_GRANT");
    payload.put("toEmail", safe(toEmail));
    payload.put("customerName", safeOr(customerName, "KaamSetu Member"));
    payload.put("planId", safeOr(planId, "plus"));
    payload.put("billingCycle", safeOr(billingCycle, "monthly"));
    return dispatchAsync(payload, true);
  }

  public boolean notifySchemeSyncDigestAsync(int addedCount, int totalSchemes, String summaryText) {
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("type", "SCHEME_SYNC_DIGEST");
    payload.put("toEmail", "");
    payload.put("addedCount", Math.max(0, addedCount));
    payload.put("totalSchemes", Math.max(0, totalSchemes));
    payload.put("summaryText", safeOr(summaryText, "Automated midnight catalog sync completed."));
    return dispatchAsync(payload, false);
  }

  public boolean notifyAdminBroadcastEmailAsync(
      String toEmail, String customerName, String subject, String message) {
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("type", "ADMIN_BROADCAST");
    payload.put("toEmail", safe(toEmail));
    payload.put("customerName", safeOr(customerName, "KaamSetu Citizen"));
    payload.put("customSubject", safeOr(subject, "KaamSetu Official Update"));
    payload.put("customMessage", safeOr(message, "Important update from KaamSetu."));
    return dispatchAsync(payload, true);
  }

  public boolean notifySmsAsync(String toPhone, String message, String dedupeKey) {
    String normalizedPhone = normalizeMobileNumber(toPhone);
    String cleanMsg = safe(message);
    if (normalizedPhone.isEmpty() || cleanMsg.length() < 3) {
      return false;
    }
    if (serviceUrl.isEmpty()) {
      log.info("[LOG-ONLY SMS FALLBACK] queued for masked number (notification-service URL not configured).");
      return true;
    }
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("toPhone", normalizedPhone);
    payload.put("message", cleanMsg);
    if (dedupeKey != null && !dedupeKey.isBlank()) {
      payload.put("dedupeKey", dedupeKey.trim());
    }
    CompletableFuture.runAsync(
        () -> {
          try {
            String json = objectMapper.writeValueAsString(payload);
            HttpRequest.Builder builder =
                HttpRequest.newBuilder(URI.create(serviceUrl + "/internal/notifications/sms"))
                    .timeout(Duration.ofSeconds(6))
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(json));
            if (!internalSecret.isEmpty()) {
              builder.header("X-Internal-Secret", internalSecret);
            }
            httpClient.send(builder.build(), HttpResponse.BodyHandlers.ofString());
          } catch (Exception ex) {
            log.warn("Async SMS dispatch failed: {}", ex.getMessage());
          }
        });
    return true;
  }

  public static String normalizeMobileNumber(String raw) {
    if (raw == null || raw.isBlank()) return "";
    String cleaned = raw.replaceAll("[\\s\\-()]+", "");
    if (cleaned.startsWith("00")) {
      cleaned = "+" + cleaned.substring(2);
    }
    if (cleaned.startsWith("+")) {
      String digits = cleaned.substring(1);
      if (!digits.matches("\\d{8,15}")) return "";
      if (digits.startsWith("91") && digits.length() == 12 && !digits.substring(2).matches("[6-9]\\d{9}")) {
        return "";
      }
      return "+" + digits;
    }
    if (cleaned.matches("0[6-9]\\d{9}")) return "+91" + cleaned.substring(1);
    if (cleaned.matches("[6-9]\\d{9}")) return "+91" + cleaned;
    if (cleaned.matches("91[6-9]\\d{9}")) return "+" + cleaned;
    return "";
  }

  private boolean dispatchAsync(Map<String, Object> payload, boolean requireEmail) {
    if (serviceUrl.isEmpty()) {
      return false;
    }
    String email = String.valueOf(payload.getOrDefault("toEmail", ""));
    if (requireEmail && (email.isBlank() || !email.contains("@"))) {
      return false;
    }

    String type = String.valueOf(payload.getOrDefault("type", "UNKNOWN"));
    CompletableFuture.runAsync(
        () -> {
          try {
            String json = objectMapper.writeValueAsString(payload);
            HttpRequest.Builder builder =
                HttpRequest.newBuilder(URI.create(serviceUrl + "/internal/notifications/send"))
                    .timeout(Duration.ofSeconds(6))
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(json));
            if (!internalSecret.isEmpty()) {
              builder.header("X-Internal-Secret", internalSecret);
            }
            HttpResponse<String> resp =
                httpClient.send(builder.build(), HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() == 429) {
              log.info("Notification {} suppressed by rate limit policy.", type);
            } else if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
              log.warn(
                  "Notification microservice returned HTTP {} for event {}",
                  resp.statusCode(),
                  type);
            }
          } catch (Exception ex) {
            log.warn(
                "Async dispatch to notification microservice failed for {}: {}",
                type,
                ex.getMessage());
          }
        });
    return true;
  }

  private static String safe(String raw) {
    return raw == null ? "" : raw.trim();
  }

  private static String safeOr(String raw, String fallback) {
    return (raw == null || raw.isBlank()) ? fallback : raw.trim();
  }
}
