package in.kaamsetu.notification;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
public class NotificationController {

  private final EmailDispatchService emailDispatchService;
  private final SmsDispatchService smsDispatchService;
  private final NotificationRateLimiter rateLimiter;
  private final String internalSecret;

  public NotificationController(
      EmailDispatchService emailDispatchService,
      SmsDispatchService smsDispatchService,
      NotificationRateLimiter rateLimiter,
      @Value("${kaamsetu.notification.internal-secret:}") String internalSecret) {
    this.emailDispatchService = emailDispatchService;
    this.smsDispatchService = smsDispatchService;
    this.rateLimiter = rateLimiter;
    this.internalSecret = internalSecret == null ? "" : internalSecret.trim();
  }

  @GetMapping("/health")
  public Map<String, Object> health() {
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("ok", true);
    out.put("service", "kaamsetu-notification-service");
    out.put("provider", emailDispatchService.providerMode());
    out.put("smsProvider", smsDispatchService.providerMode());
    out.put("authProtected", !internalSecret.isEmpty());
    out.put("limits", rateLimiter.getSummary());
    return out;
  }

  @GetMapping("/internal/notifications/limits")
  public Map<String, Object> getLimits(
      @RequestHeader(value = "X-Internal-Secret", required = false) String providedSecret) {
    requireInternalAuth(providedSecret);
    return rateLimiter.getSummary();
  }

  public record SmsRequest(String toPhone, String message, String dedupeKey) {}

  @PostMapping("/internal/notifications/sms")
  public ResponseEntity<Map<String, Object>> queueSmsNotification(
      @RequestHeader(value = "X-Internal-Secret", required = false) String providedSecret,
      @RequestBody SmsRequest payload) {
    requireInternalAuth(providedSecret);
    if (payload == null) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "SMS payload is required.");
    }
    String normalized = smsDispatchService.normalizeMobileNumber(payload.toPhone());
    if (normalized.isEmpty()) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Valid mobile number is required.");
    }
    String msg = payload.message() == null ? "" : payload.message().trim();
    if (msg.length() < 3) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "SMS message is required.");
    }

    NotificationRateLimiter.LimitDecision decision =
        rateLimiter.tryAcquire(NotificationType.SMS_NOTIFICATION, normalized, payload.dedupeKey());
    if (!decision.allowed()) {
      Map<String, Object> suppressed = new LinkedHashMap<>();
      suppressed.put("queued", false);
      suppressed.put("suppressed", true);
      suppressed.put("reason", decision.reason());
      suppressed.put("remainingRecipientToday", decision.remainingRecipientToday());
      suppressed.put("remainingGlobalToday", decision.remainingGlobalToday());
      return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS).body(suppressed);
    }

    smsDispatchService.sendSmsAsync(normalized, msg);
    Map<String, Object> accepted = new LinkedHashMap<>();
    accepted.put("queued", true);
    accepted.put("suppressed", false);
    accepted.put("provider", smsDispatchService.providerMode());
    accepted.put("remainingRecipientToday", decision.remainingRecipientToday());
    accepted.put("remainingGlobalToday", decision.remainingGlobalToday());
    return ResponseEntity.accepted().body(accepted);
  }

  @PostMapping("/internal/notifications/send")
  public ResponseEntity<Map<String, Object>> queueNotification(
      @RequestHeader(value = "X-Internal-Secret", required = false) String providedSecret,
      @RequestBody NotificationRequest payload) {
    requireInternalAuth(providedSecret);
    if (payload == null) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Notification payload is required.");
    }
    NotificationType type = NotificationType.fromString(payload.type());
    if (type == null) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST, "Unsupported notification type.");
    }

    String targetEmail =
        type == NotificationType.SCHEME_SYNC_DIGEST && !emailDispatchService.isValidEmail(payload.toEmail())
            ? emailDispatchService.ownerAlertEmail()
            : payload.toEmail();
    if (!emailDispatchService.isValidEmail(targetEmail)) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Valid recipient email is required.");
    }

    String dedupeKey =
        (payload.dedupeKey() != null && !payload.dedupeKey().isBlank())
            ? payload.dedupeKey()
            : (type == NotificationType.PLAN_ACTIVATED || type == NotificationType.PAYMENT_REFUNDED
                ? payload.transactionId()
                : null);

    NotificationRateLimiter.LimitDecision decision =
        rateLimiter.tryAcquire(type, targetEmail, dedupeKey);
    if (!decision.allowed()) {
      Map<String, Object> suppressed = new LinkedHashMap<>();
      suppressed.put("queued", false);
      suppressed.put("suppressed", true);
      suppressed.put("type", type.name());
      suppressed.put("reason", decision.reason());
      suppressed.put("remainingRecipientToday", decision.remainingRecipientToday());
      suppressed.put("remainingGlobalToday", decision.remainingGlobalToday());
      return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS).body(suppressed);
    }

    emailDispatchService.sendNotificationAsync(type, payload);
    Map<String, Object> accepted = new LinkedHashMap<>();
    accepted.put("queued", true);
    accepted.put("suppressed", false);
    accepted.put("type", type.name());
    accepted.put("provider", emailDispatchService.providerMode());
    accepted.put("remainingRecipientToday", decision.remainingRecipientToday());
    accepted.put("remainingGlobalToday", decision.remainingGlobalToday());
    return ResponseEntity.accepted().body(accepted);
  }

  /** Backward-compatible endpoint for plan activation receipts. */
  @PostMapping("/internal/email/plan-activated")
  public ResponseEntity<Map<String, Object>> queuePlanActivatedEmail(
      @RequestHeader(value = "X-Internal-Secret", required = false) String providedSecret,
      @RequestBody PlanActivatedEmailPayload payload) {
    requireInternalAuth(providedSecret);
    if (payload == null || !emailDispatchService.isValidEmail(payload.toEmail())) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Valid recipient email is required.");
    }

    NotificationRateLimiter.LimitDecision decision =
        rateLimiter.tryAcquire(NotificationType.PLAN_ACTIVATED, payload.toEmail(), payload.transactionId());
    if (!decision.allowed()) {
      return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
          .body(
              Map.of(
                  "queued", false,
                  "suppressed", true,
                  "reason", decision.reason()));
    }

    emailDispatchService.sendPlanActivatedAsync(payload);
    return ResponseEntity.accepted()
        .body(
            Map.of(
                "queued", true,
                "provider", emailDispatchService.providerMode(),
                "transactionId", payload.transactionId() == null ? "" : payload.transactionId(),
                "remainingRecipientToday", decision.remainingRecipientToday(),
                "remainingGlobalToday", decision.remainingGlobalToday()));
  }

  private void requireInternalAuth(String providedSecret) {
    if (!internalSecret.isEmpty()) {
      String candidate = providedSecret == null ? "" : providedSecret.trim();
      boolean match =
          !candidate.isEmpty()
              && MessageDigest.isEqual(
                  internalSecret.getBytes(StandardCharsets.UTF_8),
                  candidate.getBytes(StandardCharsets.UTF_8));
      if (!match) {
        throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid internal service token.");
      }
    }
  }
}
