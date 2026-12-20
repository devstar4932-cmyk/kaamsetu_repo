package in.kaamsetu.controller;

import in.kaamsetu.service.NotificationClientService;
import in.kaamsetu.service.PaymentService;
import in.kaamsetu.service.RedisCacheService;
import in.kaamsetu.service.SchemeCatalogService;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
public class PaymentController {

  private final PaymentService paymentService;
  private final NotificationClientService notificationClientService;
  private final RedisCacheService redisCacheService;
  private final SchemeCatalogService schemeCatalogService;

  public PaymentController(
      PaymentService paymentService,
      NotificationClientService notificationClientService,
      RedisCacheService redisCacheService,
      SchemeCatalogService schemeCatalogService) {
    this.paymentService = paymentService;
    this.notificationClientService = notificationClientService;
    this.redisCacheService = redisCacheService;
    this.schemeCatalogService = schemeCatalogService;
  }

  @GetMapping("/payments/config")
  public Map<String, Object> paymentConfig() {
    return paymentService.getPublicConfig();
  }

  public record CreateOrderRequest(
      String planId, String billingCycle, String userId, String userEmail, String userName) {}

  @PostMapping("/payments/create-order")
  public Map<String, Object> createOrder(
      HttpServletRequest request, @RequestBody CreateOrderRequest body) {
    if (body == null || body.planId() == null || body.planId().isBlank()) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Plan ID is required.");
    }
    enforceRateLimit(request, "pay_create", 10, 300);
    return paymentService.createOrder(
        body.planId(), body.billingCycle(), body.userId(), body.userEmail(), body.userName());
  }

  public record VerifyPaymentRequest(
      String mode,
      String orderId,
      String paymentId,
      String signature,
      String planId,
      String billingCycle,
      String paymentMode,
      String userEmail,
      String userName,
      String userPhone,
      Boolean smsOptIn) {}

  @PostMapping("/payments/verify")
  public Map<String, Object> verifyPayment(
      HttpServletRequest request, @RequestBody VerifyPaymentRequest body) {
    if (body == null || body.planId() == null || body.planId().isBlank()) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Plan ID is required.");
    }
    enforceRateLimit(request, "pay_verify", 10, 300);
    return paymentService.verifyPayment(
        body.mode(),
        body.orderId(),
        body.paymentId(),
        body.signature(),
        body.planId(),
        body.billingCycle(),
        body.paymentMode(),
        body.userEmail(),
        body.userName(),
        body.userPhone(),
        body.smsOptIn());
  }

  @PostMapping("/payments/webhook")
  public Map<String, Object> razorpayWebhook(
      @RequestHeader(value = "X-Razorpay-Signature", required = false) String signature,
      @RequestBody String rawBody) {
    return paymentService.processRazorpayWebhook(rawBody, signature);
  }

  public record PlanActivatedNotifyRequest(
      String toEmail,
      String customerName,
      String planId,
      String billingCycle,
      Integer amountInr,
      String paymentMode,
      String transactionId,
      String orderId) {}

  @PostMapping("/notifications/plan-activated")
  public Map<String, Object> notifyPlanActivated(
      HttpServletRequest request,
      @RequestHeader(value = "Authorization", required = false) String authHeader,
      @RequestBody PlanActivatedNotifyRequest body) {
    if (body == null || body.toEmail() == null || body.toEmail().isBlank()) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Recipient email is required.");
    }
    requireSelfEmailOrAdmin(authHeader, body.toEmail());
    enforceRateLimit(request, "notify_plan", 15, 300);
    boolean queued =
        notificationClientService.notifyPlanActivatedAsync(
            body.toEmail(),
            body.customerName(),
            body.planId(),
            body.billingCycle(),
            body.amountInr() == null ? 0 : body.amountInr(),
            body.paymentMode(),
            body.transactionId(),
            body.orderId());
    return Map.of("queued", queued, "service", notificationClientService.status());
  }

  public record ReadinessReportNotifyRequest(
      String toEmail,
      String customerName,
      String schemeName,
      String summaryText,
      String portalUrl) {}

  @PostMapping("/notifications/readiness-report")
  public Map<String, Object> notifyReadinessReport(
      HttpServletRequest request,
      @RequestHeader(value = "Authorization", required = false) String authHeader,
      @RequestBody ReadinessReportNotifyRequest body) {
    if (body == null || body.toEmail() == null || body.toEmail().isBlank()) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Recipient email is required.");
    }
    requireSelfEmailOrAdmin(authHeader, body.toEmail());
    enforceRateLimit(request, "notify_report", 3, 86400);
    boolean queued =
        notificationClientService.notifyReadinessReportAsync(
            body.toEmail(),
            body.customerName(),
            body.schemeName(),
            body.summaryText(),
            body.portalUrl());
    return Map.of("queued", queued, "service", notificationClientService.status());
  }

  public record QuotaAlertNotifyRequest(String toEmail, String customerName, String reason) {}

  @PostMapping("/notifications/quota-alert")
  public Map<String, Object> notifyQuotaAlert(
      HttpServletRequest request,
      @RequestHeader(value = "Authorization", required = false) String authHeader,
      @RequestBody QuotaAlertNotifyRequest body) {
    if (body == null || body.toEmail() == null || body.toEmail().isBlank()) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Recipient email is required.");
    }
    requireSelfEmailOrAdmin(authHeader, body.toEmail());
    enforceRateLimit(request, "notify_quota", 2, 86400);
    boolean queued =
        notificationClientService.notifyQuotaAlertAsync(
            body.toEmail(), body.customerName(), body.reason());
    return Map.of("queued", queued, "service", notificationClientService.status());
  }

  public record RefundNoticeRequest(
      String toEmail, String customerName, String planId, Integer amountInr, String transactionId) {}

  @PostMapping("/notifications/refund-notice")
  public Map<String, Object> notifyRefund(
      HttpServletRequest request,
      @RequestHeader(value = "Authorization", required = false) String authHeader,
      @RequestBody RefundNoticeRequest body) {
    requireVerifiedAdmin(authHeader);
    if (body == null || body.toEmail() == null || body.toEmail().isBlank()) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Recipient email is required.");
    }
    enforceRateLimit(request, "notify_refund", 10, 3600);
    boolean queued =
        notificationClientService.notifyPaymentRefundedAsync(
            body.toEmail(),
            body.customerName(),
            body.planId(),
            body.amountInr() == null ? 0 : body.amountInr(),
            body.transactionId());
    return Map.of("queued", queued, "service", notificationClientService.status());
  }

  public record AdminGrantNotifyRequest(
      String toEmail, String customerName, String planId, String billingCycle) {}

  @PostMapping("/notifications/admin-grant")
  public Map<String, Object> notifyAdminGrant(
      HttpServletRequest request,
      @RequestHeader(value = "Authorization", required = false) String authHeader,
      @RequestBody AdminGrantNotifyRequest body) {
    requireVerifiedAdmin(authHeader);
    if (body == null || body.toEmail() == null || body.toEmail().isBlank()) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Recipient email is required.");
    }
    enforceRateLimit(request, "notify_grant", 15, 3600);
    boolean queued =
        notificationClientService.notifyAdminPlanGrantAsync(
            body.toEmail(), body.customerName(), body.planId(), body.billingCycle());
    return Map.of("queued", queued, "service", notificationClientService.status());
  }

  public record PlanSmsRequest(
      String mobileNumber, String message, String txId, String orderId) {}

  @PostMapping("/notifications/plan-sms")
  public Map<String, Object> notifyPlanSms(
      HttpServletRequest request,
      @RequestHeader(value = "Authorization", required = false) String authHeader,
      @RequestBody PlanSmsRequest body) {
    if (body == null || body.mobileNumber() == null || body.mobileNumber().isBlank()
        || body.message() == null || body.message().isBlank()) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST, "mobileNumber and message are required.");
    }
    boolean hasSignedInUser = schemeCatalogService.verifyFirebaseBearerToken(authHeader).isPresent();
    boolean hasVerifiedPaymentReceipt =
        paymentService.consumeVerifiedSmsReceipt(body.txId(), body.orderId());
    if (!hasSignedInUser && !hasVerifiedPaymentReceipt) {
      throw new ResponseStatusException(
          HttpStatus.UNAUTHORIZED, "Signed-in user token or verified payment receipt is required.");
    }
    enforceRateLimit(request, "notify_sms", 8, 3600);
    boolean queued =
        notificationClientService.notifySmsAsync(body.mobileNumber(), body.message(), body.txId());
    return Map.of(
        "queued", queued,
        "service", notificationClientService.smsProviderStatus());
  }

  public record AdminRecipient(
      String uid, String displayLabel, String email, String mobileNumber, Boolean smsOptIn) {}

  public record AdminBroadcastRequest(
      String audience,
      java.util.List<String> channels,
      String subject,
      String message,
      java.util.List<AdminRecipient> recipients) {}

  @GetMapping("/admin/notifications/status")
  public Map<String, Object> adminNotificationsStatus(
      @RequestHeader(value = "Authorization", required = false) String authHeader) {
    requireVerifiedAdmin(authHeader);
    Map<String, Object> cfg = paymentService.getPublicConfig();
    Map<String, Object> out = new java.util.LinkedHashMap<>();
    out.put("emailProvider", cfg.getOrDefault("emailProvider", "log-only"));
    out.put("smsProvider", cfg.getOrDefault("smsProvider", "log-only"));
    out.put("emailConfigured", Boolean.TRUE.equals(cfg.get("emailConfigured")));
    out.put("smsConfigured", Boolean.TRUE.equals(cfg.get("smsConfigured")));
    out.put("limits", cfg.getOrDefault("notificationLimits", Map.of()));
    return out;
  }

  @PostMapping("/admin/notifications/send")
  public Map<String, Object> sendAdminBroadcast(
      HttpServletRequest request,
      @RequestHeader(value = "Authorization", required = false) String authHeader,
      @RequestBody AdminBroadcastRequest body) {
    requireVerifiedAdmin(authHeader);
    enforceRateLimit(request, "admin_notify", 30, 3600);

    if (body == null || body.channels() == null || body.channels().isEmpty()) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST, "Select at least one notification channel.");
    }
    boolean sendEmail = body.channels().contains("email");
    boolean sendSms = body.channels().contains("sms");
    if (!sendEmail && !sendSms) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST, "Select Email or SMS channel.");
    }
    String cleanMessage = body.message() == null ? "" : body.message().trim();
    if (cleanMessage.length() < 3) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST, "Enter a notification message (at least 3 characters).");
    }
    String cleanSubject = body.subject() == null ? "" : body.subject().trim();
    if (sendEmail && cleanSubject.length() < 2) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST, "Enter an Email subject line.");
    }
    if (body.recipients() == null || body.recipients().isEmpty()) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Select at least one recipient.");
    }

    int maxRecipients = Math.min(250, body.recipients().size());
    int emailSent = 0;
    int smsSent = 0;
    int skipped = 0;
    for (int i = 0; i < maxRecipients; i++) {
      AdminRecipient r = body.recipients().get(i);
      if (r == null) continue;
      if (sendEmail) {
        if (r.email() != null && r.email().contains("@")) {
          if (notificationClientService.notifyAdminBroadcastEmailAsync(
              r.email(), r.displayLabel(), cleanSubject, cleanMessage)) {
            emailSent++;
          } else {
            skipped++;
          }
        } else {
          skipped++;
        }
      }
      if (sendSms) {
        if (r.mobileNumber() != null && !r.mobileNumber().isBlank() && !Boolean.FALSE.equals(r.smsOptIn())) {
          if (notificationClientService.notifySmsAsync(r.mobileNumber(), cleanMessage, null)) {
            smsSent++;
          } else {
            skipped++;
          }
        } else {
          skipped++;
        }
      }
    }

    Map<String, Object> out = new java.util.LinkedHashMap<>();
    out.put("ok", true);
    out.put("mode", notificationClientService.isConfigured() ? "live" : "log-only");
    out.put("emailProvider", notificationClientService.status());
    out.put("smsProvider", notificationClientService.smsProviderStatus());
    out.put("recipientCount", maxRecipients);
    out.put("emailSent", emailSent);
    out.put("smsSent", smsSent);
    out.put("skipped", skipped);
    out.put("failed", 0);
    out.put("limits", notificationClientService.fetchLimitsSummary());
    return out;
  }

  @GetMapping("/data-provider/status")
  public Map<String, Object> dataProviderStatus() {
    return schemeCatalogService.getDataProviderStatus();
  }

  @GetMapping("/data-provider/bundle")
  public Map<String, Object> dataProviderBundle(
      @org.springframework.web.bind.annotation.RequestParam(value = "nonce", required = false)
          String nonce) {
    return schemeCatalogService.getDataProviderBundle(nonce);
  }

  @PostMapping("/admin/data-provider/sync")
  public Map<String, Object> syncDataProvider(
      @RequestHeader(value = "Authorization", required = false) String authHeader,
      @RequestBody(required = false) Map<String, Object> body) {
    requireVerifiedAdmin(authHeader);
    String requestedNonce =
        body != null && body.get("syncNonce") != null ? String.valueOf(body.get("syncNonce")) : null;
    return schemeCatalogService.refreshInMemoryAndBumpSync(requestedNonce);
  }

  private void requireVerifiedAdmin(String authHeader) {
    if (!schemeCatalogService.verifyAdminBearerToken(authHeader)) {
      throw new ResponseStatusException(
          HttpStatus.UNAUTHORIZED, "Owner Admin verification failed.");
    }
  }

  private void requireSelfEmailOrAdmin(String authHeader, String recipientEmail) {
    var userOpt = schemeCatalogService.verifyFirebaseBearerToken(authHeader);
    if (userOpt.isEmpty()) {
      throw new ResponseStatusException(
          HttpStatus.UNAUTHORIZED, "Verified Firebase sign-in is required.");
    }
    String cleanRecipient = recipientEmail == null ? "" : recipientEmail.trim().toLowerCase();
    if (!cleanRecipient.equals(userOpt.get().email())
        && !schemeCatalogService.verifyAdminBearerToken(authHeader)) {
      throw new ResponseStatusException(
          HttpStatus.FORBIDDEN, "Notifications may only be sent to your verified account email.");
    }
  }

  private void enforceRateLimit(
      HttpServletRequest request, String bucket, int maxRequests, long windowSeconds) {
    String forwarded = request.getHeader("X-Forwarded-For");
    String clientIp =
        (forwarded != null && !forwarded.isBlank())
            ? forwarded.split(",")[0].trim()
            : (request.getRemoteAddr() != null ? request.getRemoteAddr() : "unknown");
    boolean allowed =
        redisCacheService.tryConsumeRateLimit(bucket, clientIp, maxRequests, windowSeconds);
    if (!allowed) {
      throw new ResponseStatusException(
          HttpStatus.TOO_MANY_REQUESTS,
          "Too many payment attempts right now. Please wait a few minutes and try again.");
    }
  }
}
