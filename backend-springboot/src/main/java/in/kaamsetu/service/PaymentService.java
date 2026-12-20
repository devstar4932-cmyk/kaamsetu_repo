package in.kaamsetu.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.Base64;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

/**
 * Production Razorpay payment gateway service (INR: UPI, Cards, Netbanking, Wallets -> direct
 * bank account settlement via Razorpay Dashboard) with server-authoritative pricing, constant-time
 * HMAC-SHA256 signature verification, Redis replay protection, and asynchronous email dispatch.
 *
 * <p>When {@code RAZORPAY_KEY_ID} and {@code RAZORPAY_KEY_SECRET} are not set yet, operates in
 * sandbox preview mode so checkout flows can be tested end-to-end before going live.
 */
@Service
public class PaymentService {

  private static final Logger log = LoggerFactory.getLogger(PaymentService.class);
  private static final String RAZORPAY_ORDERS_URL = "https://api.razorpay.com/v1/orders";

  private final ObjectMapper objectMapper;
  private final SchemeCatalogService schemeCatalogService;
  private final RedisCacheService redisCacheService;
  private final NotificationClientService notificationClientService;
  private final HttpClient httpClient;
  private final String razorpayKeyId;
  private final String razorpayKeySecret;
  private final String razorpayWebhookSecret;
  private final String merchantName;
  private final ConcurrentHashMap<String, ReceiptEntry> pendingSmsReceipts = new ConcurrentHashMap<>();

  private record ReceiptEntry(String orderId, long expiresAtMs) {}

  public PaymentService(
      ObjectMapper objectMapper,
      SchemeCatalogService schemeCatalogService,
      RedisCacheService redisCacheService,
      NotificationClientService notificationClientService,
      @Value("${kaamsetu.payments.razorpay-key-id:}") String razorpayKeyId,
      @Value("${kaamsetu.payments.razorpay-key-secret:}") String razorpayKeySecret,
      @Value("${kaamsetu.payments.razorpay-webhook-secret:}") String razorpayWebhookSecret,
      @Value("${kaamsetu.payments.merchant-name:KaamSetu}") String merchantName) {
    this.objectMapper = objectMapper;
    this.schemeCatalogService = schemeCatalogService;
    this.redisCacheService = redisCacheService;
    this.notificationClientService = notificationClientService;
    this.httpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
    this.razorpayKeyId = razorpayKeyId == null ? "" : razorpayKeyId.trim();
    this.razorpayKeySecret = razorpayKeySecret == null ? "" : razorpayKeySecret.trim();
    this.razorpayWebhookSecret = razorpayWebhookSecret == null ? "" : razorpayWebhookSecret.trim();
    this.merchantName =
        (merchantName == null || merchantName.isBlank()) ? "KaamSetu" : merchantName.trim();
  }

  public boolean isLiveMode() {
    return !razorpayKeyId.isEmpty() && !razorpayKeySecret.isEmpty();
  }

  public Map<String, Object> getPublicConfig() {
    Map<String, Object> out = new LinkedHashMap<>();
    boolean live = isLiveMode();
    out.put("gateway", "razorpay");
    out.put("liveMode", live);
    out.put("sandboxEnabled", !live);
    out.put("keyId", live ? razorpayKeyId : "");
    out.put("currency", "INR");
    out.put("merchantName", merchantName);
    out.put("webhookConfigured", !razorpayWebhookSecret.isEmpty());
    String emailStatus = notificationClientService.status();
    String smsStatus = notificationClientService.smsProviderStatus();
    out.put("emailMicroservice", emailStatus);
    out.put("emailProvider", emailStatus);
    out.put("smsProvider", smsStatus);
    out.put("emailConfigured", "connected".equals(emailStatus));
    out.put("smsConfigured", !"log-only".equals(smsStatus));
    out.put("notificationLimits", notificationClientService.fetchLimitsSummary());
    return out;
  }

  public int resolveAuthoritativePriceInr(String planId, String billingCycle) {
    String normPlan = normalizePlanId(planId);
    String normCycle = normalizeCycle(billingCycle);
    Map<String, Object> config = schemeCatalogService.getMonetizationConfig();

    String key =
        "csc_partner".equals(normPlan)
            ? ("yearly".equals(normCycle) ? "cscYearlyInr" : "cscPriceInr")
            : ("yearly".equals(normCycle) ? "plusYearlyInr" : "plusPriceInr");

    Object val = config.get(key);
    int amount = val instanceof Number n ? n.intValue() : 49;
    return Math.max(1, Math.min(500_000, amount));
  }

  public Map<String, Object> createOrder(
      String planId, String billingCycle, String userId, String userEmail, String userName) {
    String normPlan = normalizePlanId(planId);
    String normCycle = normalizeCycle(billingCycle);
    int amountInr = resolveAuthoritativePriceInr(normPlan, normCycle);
    int amountPaise = amountInr * 100;
    String receipt =
        "ks_"
            + normPlan
            + "_"
            + Long.toString(System.currentTimeMillis(), 36)
            + "_"
            + UUID.randomUUID().toString().substring(0, 6);

    if (!isLiveMode()) {
      String sandboxOrderId = "order_sandbox_" + UUID.randomUUID().toString().replace("-", "").substring(0, 14);
      Map<String, Object> sandbox = new LinkedHashMap<>();
      sandbox.put("mode", "sandbox");
      sandbox.put("gateway", "razorpay");
      sandbox.put("orderId", sandboxOrderId);
      sandbox.put("receipt", receipt);
      sandbox.put("amountInr", amountInr);
      sandbox.put("amountPaise", amountPaise);
      sandbox.put("currency", "INR");
      sandbox.put("merchantName", merchantName);
      sandbox.put("planId", normPlan);
      sandbox.put("billingCycle", normCycle);
      return sandbox;
    }

    try {
      Map<String, Object> body = new LinkedHashMap<>();
      body.put("amount", amountPaise);
      body.put("currency", "INR");
      body.put("receipt", receipt.length() > 40 ? receipt.substring(0, 40) : receipt);
      Map<String, String> notes = new LinkedHashMap<>();
      notes.put("planId", normPlan);
      notes.put("billingCycle", normCycle);
      if (userId != null && !userId.isBlank()) {
        notes.put("userId", userId.trim().substring(0, Math.min(64, userId.trim().length())));
      }
      if (userEmail != null && !userEmail.isBlank()) {
        notes.put("userEmail", userEmail.trim().substring(0, Math.min(120, userEmail.trim().length())));
      }
      if (userName != null && !userName.isBlank()) {
        notes.put("userName", userName.trim().substring(0, Math.min(80, userName.trim().length())));
      }
      body.put("notes", notes);

      String basicAuth =
          Base64.getEncoder()
              .encodeToString((razorpayKeyId + ":" + razorpayKeySecret).getBytes(StandardCharsets.UTF_8));

      HttpRequest req =
          HttpRequest.newBuilder(URI.create(RAZORPAY_ORDERS_URL))
              .timeout(Duration.ofSeconds(12))
              .header("Authorization", "Basic " + basicAuth)
              .header("Content-Type", "application/json")
              .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body)))
              .build();

      HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
      if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
        log.error("Razorpay create order failed (HTTP {}): {}", resp.statusCode(), resp.body());
        throw new ResponseStatusException(
            HttpStatus.BAD_GATEWAY, "Unable to initialize Razorpay checkout order. Please try again.");
      }

      Map<String, Object> parsed =
          objectMapper.readValue(resp.body(), new TypeReference<Map<String, Object>>() {});
      String orderId = String.valueOf(parsed.getOrDefault("id", ""));
      if (orderId.isBlank()) {
        throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Invalid order response from Razorpay.");
      }

      Map<String, Object> result = new LinkedHashMap<>();
      result.put("mode", "razorpay");
      result.put("gateway", "razorpay");
      result.put("keyId", razorpayKeyId);
      result.put("orderId", orderId);
      result.put("receipt", receipt);
      result.put("amountInr", amountInr);
      result.put("amountPaise", amountPaise);
      result.put("currency", "INR");
      result.put("merchantName", merchantName);
      result.put("planId", normPlan);
      result.put("billingCycle", normCycle);
      return result;
    } catch (ResponseStatusException ex) {
      throw ex;
    } catch (Exception ex) {
      log.error("Razorpay order creation error: {}", ex.getMessage());
      throw new ResponseStatusException(
          HttpStatus.BAD_GATEWAY, "Payment gateway temporarily unavailable. Please retry.");
    }
  }

  public Map<String, Object> verifyPayment(
      String mode,
      String orderId,
      String paymentId,
      String signature,
      String planId,
      String billingCycle,
      String requestedPaymentMode,
      String userEmail,
      String userName,
      String userPhone,
      Boolean smsOptIn) {
    String normPlan = normalizePlanId(planId);
    String normCycle = normalizeCycle(billingCycle);
    int amountInr = resolveAuthoritativePriceInr(normPlan, normCycle);
    boolean live = isLiveMode();

    String finalTxId;
    String finalPaymentMode;

    if (live) {
      if (!"razorpay".equalsIgnoreCase(mode)) {
        throw new ResponseStatusException(
            HttpStatus.BAD_REQUEST, "Live payment verification via Razorpay is required.");
      }
      if (orderId == null || orderId.isBlank() || paymentId == null || paymentId.isBlank()
          || signature == null || signature.isBlank()) {
        throw new ResponseStatusException(
            HttpStatus.BAD_REQUEST, "Missing Razorpay orderId, paymentId, or signature.");
      }
      String expectedSig = hmacSha256Hex(orderId.trim() + "|" + paymentId.trim(), razorpayKeySecret);
      boolean validSig =
          MessageDigest.isEqual(
              expectedSig.getBytes(StandardCharsets.UTF_8),
              signature.trim().toLowerCase(Locale.ROOT).getBytes(StandardCharsets.UTF_8));
      if (!validSig) {
        log.warn("Rejected invalid Razorpay payment signature for order {}", orderId);
        throw new ResponseStatusException(
            HttpStatus.BAD_REQUEST, "Payment signature verification failed. Please contact support.");
      }
      finalTxId = paymentId.trim();
      finalPaymentMode = "razorpay";

      // Cache verified receipt in Redis for replay visibility
      String verifiedKey = "payment:verified:" + redisCacheService.sha256Key(orderId, finalTxId);
      redisCacheService.putJson(
          verifiedKey,
          Map.of("orderId", orderId.trim(), "paymentId", finalTxId, "amountInr", amountInr),
          86400);
    } else {
      if (orderId == null || !orderId.startsWith("order_sandbox_")) {
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid sandbox order ID.");
      }
      finalTxId =
          "tx_" + Long.toString(System.currentTimeMillis(), 36) + "_"
              + UUID.randomUUID().toString().substring(0, 6);
      finalPaymentMode = "test_card".equalsIgnoreCase(requestedPaymentMode) ? "test_card" : "test_upi";
    }

    boolean emailQueued =
        notificationClientService.notifyPlanActivatedAsync(
            userEmail,
            userName,
            normPlan,
            normCycle,
            amountInr,
            finalPaymentMode,
            finalTxId,
            orderId);

    boolean smsQueued = false;
    if (userPhone != null && !userPhone.isBlank() && !Boolean.FALSE.equals(smsOptIn)) {
      String planName = "csc_partner".equals(normPlan) ? "CSC / Jan Seva Partner" : "KaamSetu Plus";
      String smsText =
          "KaamSetu: Your "
              + planName
              + " ("
              + normCycle
              + ") plan is now active (INR "
              + amountInr
              + ", Ref "
              + finalTxId
              + "). Thank you!";
      smsQueued = notificationClientService.notifySmsAsync(userPhone, smsText, finalTxId);
    }

    String cleanOrderId = orderId == null ? "" : orderId.trim();
    recordSmsReceipt(finalTxId, cleanOrderId);

    Map<String, Object> result = new LinkedHashMap<>();
    result.put("verified", true);
    result.put("mode", live ? "razorpay" : "sandbox");
    result.put("txId", finalTxId);
    result.put("orderId", orderId == null ? "" : orderId.trim());
    result.put("planId", normPlan);
    result.put("billingCycle", normCycle);
    result.put("amountInr", amountInr);
    result.put("paymentMode", finalPaymentMode);
    result.put("emailQueued", emailQueued);
    result.put("smsQueued", smsQueued);
    result.put("smsProvider", notificationClientService.smsProviderStatus());
    return result;
  }

  @SuppressWarnings("unchecked")
  public Map<String, Object> processRazorpayWebhook(String rawBody, String signatureHeader) {
    if (razorpayWebhookSecret.isEmpty()) {
      throw new ResponseStatusException(
          HttpStatus.SERVICE_UNAVAILABLE, "RAZORPAY_WEBHOOK_SECRET is not configured.");
    }
    if (signatureHeader == null || signatureHeader.isBlank()) {
      throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Missing X-Razorpay-Signature header.");
    }
    String expected = hmacSha256Hex(rawBody == null ? "" : rawBody, razorpayWebhookSecret);
    boolean valid =
        MessageDigest.isEqual(
            expected.getBytes(StandardCharsets.UTF_8),
            signatureHeader.trim().toLowerCase(Locale.ROOT).getBytes(StandardCharsets.UTF_8));
    if (!valid) {
      throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid Razorpay webhook signature.");
    }

    try {
      Map<String, Object> event =
          objectMapper.readValue(rawBody, new TypeReference<Map<String, Object>>() {});
      String eventName = String.valueOf(event.getOrDefault("event", ""));
      if ("payment.captured".equals(eventName) || "order.paid".equals(eventName)) {
        Map<String, Object> payload = (Map<String, Object>) event.get("payload");
        Map<String, Object> paymentWrap =
            payload != null ? (Map<String, Object>) payload.get("payment") : null;
        Map<String, Object> entity =
            paymentWrap != null ? (Map<String, Object>) paymentWrap.get("entity") : null;
        if (entity != null) {
          String paymentId = String.valueOf(entity.getOrDefault("id", ""));
          String orderId = String.valueOf(entity.getOrDefault("order_id", ""));
          String email = String.valueOf(entity.getOrDefault("email", ""));
          int amountPaise = entity.get("amount") instanceof Number n ? n.intValue() : 0;
          Map<String, Object> notes =
              entity.get("notes") instanceof Map<?, ?> m ? (Map<String, Object>) m : Map.of();
          String planId = String.valueOf(notes.getOrDefault("planId", "plus"));
          String cycle = String.valueOf(notes.getOrDefault("billingCycle", "monthly"));
          String name = String.valueOf(notes.getOrDefault("userName", "KaamSetu Member"));
          if ((email == null || email.isBlank()) && notes.get("userEmail") != null) {
            email = String.valueOf(notes.get("userEmail"));
          }

          String dedupeKey = "payment:webhook_emailed:" + redisCacheService.sha256Key(paymentId);
          if (redisCacheService.getJson(dedupeKey, new TypeReference<Map<String, Object>>() {}).isEmpty()) {
            redisCacheService.putJson(dedupeKey, Map.of("paymentId", paymentId), 86400);
            notificationClientService.notifyPlanActivatedAsync(
                email, name, planId, cycle, amountPaise / 100, "razorpay", paymentId, orderId);
          }
        }
      } else if ("payment.failed".equals(eventName)) {
        Map<String, Object> payload = (Map<String, Object>) event.get("payload");
        Map<String, Object> paymentWrap =
            payload != null ? (Map<String, Object>) payload.get("payment") : null;
        Map<String, Object> entity =
            paymentWrap != null ? (Map<String, Object>) paymentWrap.get("entity") : null;
        if (entity != null) {
          String orderId = String.valueOf(entity.getOrDefault("order_id", ""));
          String email = String.valueOf(entity.getOrDefault("email", ""));
          int amountPaise = entity.get("amount") instanceof Number n ? n.intValue() : 0;
          String reason = String.valueOf(entity.getOrDefault("error_description", "Payment was declined."));
          Map<String, Object> notes =
              entity.get("notes") instanceof Map<?, ?> m ? (Map<String, Object>) m : Map.of();
          String planId = String.valueOf(notes.getOrDefault("planId", "plus"));
          String name = String.valueOf(notes.getOrDefault("userName", "KaamSetu Member"));
          if ((email == null || email.isBlank()) && notes.get("userEmail") != null) {
            email = String.valueOf(notes.get("userEmail"));
          }
          notificationClientService.notifyPaymentFailedAsync(
              email, name, planId, amountPaise / 100, orderId, reason);
        }
      } else if ("refund.processed".equals(eventName)) {
        Map<String, Object> payload = (Map<String, Object>) event.get("payload");
        Map<String, Object> refundWrap =
            payload != null ? (Map<String, Object>) payload.get("refund") : null;
        Map<String, Object> entity =
            refundWrap != null ? (Map<String, Object>) refundWrap.get("entity") : null;
        if (entity != null) {
          String paymentId = String.valueOf(entity.getOrDefault("payment_id", entity.getOrDefault("id", "")));
          int amountPaise = entity.get("amount") instanceof Number n ? n.intValue() : 0;
          Map<String, Object> notes =
              entity.get("notes") instanceof Map<?, ?> m ? (Map<String, Object>) m : Map.of();
          String email = String.valueOf(notes.getOrDefault("userEmail", ""));
          String planId = String.valueOf(notes.getOrDefault("planId", "plus"));
          String name = String.valueOf(notes.getOrDefault("userName", "KaamSetu Member"));
          notificationClientService.notifyPaymentRefundedAsync(
              email, name, planId, amountPaise / 100, paymentId);
        }
      }
      return Map.of("received", true, "event", eventName);
    } catch (ResponseStatusException ex) {
      throw ex;
    } catch (Exception ex) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Malformed Razorpay webhook payload.");
    }
  }

  private static String normalizePlanId(String planId) {
    if ("csc_partner".equalsIgnoreCase(planId)) return "csc_partner";
    if ("plus".equalsIgnoreCase(planId)) return "plus";
    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unsupported subscription plan.");
  }

  private static String normalizeCycle(String billingCycle) {
    return "yearly".equalsIgnoreCase(billingCycle) ? "yearly" : "monthly";
  }

  private void recordSmsReceipt(String txId, String orderId) {
    if (txId == null || txId.isBlank() || orderId == null || orderId.isBlank()) {
      return;
    }
    long now = System.currentTimeMillis();
    if (pendingSmsReceipts.size() >= 2000) {
      pendingSmsReceipts.entrySet().removeIf(e -> e.getValue().expiresAtMs() < now);
      if (pendingSmsReceipts.size() >= 2000) {
        pendingSmsReceipts.clear();
      }
    }
    pendingSmsReceipts.put(txId.trim(), new ReceiptEntry(orderId.trim(), now + 900_000L));
    String receiptKey = "payment:sms_receipt:" + redisCacheService.sha256Key(txId.trim(), orderId.trim());
    redisCacheService.putJson(receiptKey, Map.of("txId", txId.trim(), "orderId", orderId.trim()), 900);
  }

  public boolean consumeVerifiedSmsReceipt(String txId, String orderId) {
    if (txId == null || txId.isBlank() || orderId == null || orderId.isBlank()) {
      return false;
    }
    String cleanTx = txId.trim();
    String cleanOrder = orderId.trim();
    ReceiptEntry local = pendingSmsReceipts.remove(cleanTx);
    if (local != null && local.expiresAtMs() >= System.currentTimeMillis() && cleanOrder.equals(local.orderId())) {
      return true;
    }
    String receiptKey = "payment:sms_receipt:" + redisCacheService.sha256Key(cleanTx, cleanOrder);
    if (redisCacheService.getJson(receiptKey, new TypeReference<Map<String, Object>>() {}).isPresent()) {
      redisCacheService.delete(receiptKey);
      return true;
    }
    return false;
  }

  private static String hmacSha256Hex(String data, String secret) {
    try {
      Mac mac = Mac.getInstance("HmacSHA256");
      mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
      byte[] digest = mac.doFinal(data.getBytes(StandardCharsets.UTF_8));
      return HexFormat.of().formatHex(digest);
    } catch (Exception ex) {
      throw new IllegalStateException("HMAC-SHA256 computation failed", ex);
    }
  }
}
