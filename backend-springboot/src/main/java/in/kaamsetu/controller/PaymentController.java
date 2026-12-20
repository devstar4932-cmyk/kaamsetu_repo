package in.kaamsetu.controller;

import in.kaamsetu.service.NotificationClientService;
import in.kaamsetu.service.PaymentService;
import in.kaamsetu.service.RedisCacheService;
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

  public PaymentController(
      PaymentService paymentService,
      NotificationClientService notificationClientService,
      RedisCacheService redisCacheService) {
    this.paymentService = paymentService;
    this.notificationClientService = notificationClientService;
    this.redisCacheService = redisCacheService;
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
      String userName) {}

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
        body.userName());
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
      HttpServletRequest request, @RequestBody PlanActivatedNotifyRequest body) {
    if (body == null || body.toEmail() == null || body.toEmail().isBlank()) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Recipient email is required.");
    }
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
      HttpServletRequest request, @RequestBody ReadinessReportNotifyRequest body) {
    if (body == null || body.toEmail() == null || body.toEmail().isBlank()) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Recipient email is required.");
    }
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
      HttpServletRequest request, @RequestBody QuotaAlertNotifyRequest body) {
    if (body == null || body.toEmail() == null || body.toEmail().isBlank()) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Recipient email is required.");
    }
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
      HttpServletRequest request, @RequestBody RefundNoticeRequest body) {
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
      HttpServletRequest request, @RequestBody AdminGrantNotifyRequest body) {
    if (body == null || body.toEmail() == null || body.toEmail().isBlank()) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Recipient email is required.");
    }
    enforceRateLimit(request, "notify_grant", 15, 3600);
    boolean queued =
        notificationClientService.notifyAdminPlanGrantAsync(
            body.toEmail(), body.customerName(), body.planId(), body.billingCycle());
    return Map.of("queued", queued, "service", notificationClientService.status());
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
