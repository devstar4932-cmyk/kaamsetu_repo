package in.kaamsetu.notification;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

/**
 * Asynchronous mobile SMS dispatcher for KaamSetu notifications.
 * Supports Twilio REST API, MSG91 Flow API, or structured log-only sandbox mode.
 */
@Service
public class SmsDispatchService {

  private static final Logger log = LoggerFactory.getLogger(SmsDispatchService.class);

  private final ObjectMapper objectMapper;
  private final HttpClient httpClient;
  private final String twilioAccountSid;
  private final String twilioAuthToken;
  private final String twilioFromNumber;
  private final String msg91AuthKey;
  private final String msg91SenderId;
  private final String msg91TemplateId;

  public SmsDispatchService(
      ObjectMapper objectMapper,
      @Value("${kaamsetu.notification.sms.twilio-account-sid:}") String twilioAccountSid,
      @Value("${kaamsetu.notification.sms.twilio-auth-token:}") String twilioAuthToken,
      @Value("${kaamsetu.notification.sms.twilio-from-number:}") String twilioFromNumber,
      @Value("${kaamsetu.notification.sms.msg91-auth-key:}") String msg91AuthKey,
      @Value("${kaamsetu.notification.sms.msg91-sender-id:KMSETU}") String msg91SenderId,
      @Value("${kaamsetu.notification.sms.msg91-template-id:}") String msg91TemplateId) {
    this.objectMapper = objectMapper;
    this.httpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
    this.twilioAccountSid = safe(twilioAccountSid);
    this.twilioAuthToken = safe(twilioAuthToken);
    this.twilioFromNumber = safe(twilioFromNumber);
    this.msg91AuthKey = safe(msg91AuthKey);
    String cleanSender = safe(msg91SenderId);
    this.msg91SenderId = cleanSender.isEmpty() ? "KMSETU" : cleanSender.substring(0, Math.min(6, cleanSender.length()));
    this.msg91TemplateId = safe(msg91TemplateId);
  }

  public String providerMode() {
    if (!twilioAccountSid.isEmpty() && !twilioAuthToken.isEmpty() && !twilioFromNumber.isEmpty()) {
      return "twilio";
    }
    if (!msg91AuthKey.isEmpty()) {
      return "msg91";
    }
    return "log-only";
  }

  public String normalizeMobileNumber(String raw) {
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
    if (cleaned.matches("0[6-9]\\d{9}")) {
      return "+91" + cleaned.substring(1);
    }
    if (cleaned.matches("[6-9]\\d{9}")) {
      return "+91" + cleaned;
    }
    if (cleaned.matches("91[6-9]\\d{9}")) {
      return "+" + cleaned;
    }
    return "";
  }

  @Async("emailExecutor")
  public void sendSmsAsync(String toPhone, String message) {
    String normalized = normalizeMobileNumber(toPhone);
    if (normalized.isEmpty()) {
      log.warn("Skipped SMS: invalid mobile number format.");
      return;
    }
    String cleanBody =
        (message == null ? "" : message).replaceAll("[\\r\\n\\t]+", " ").trim();
    if (cleanBody.isEmpty()) {
      return;
    }
    if (cleanBody.length() > 480) {
      cleanBody = cleanBody.substring(0, 480);
    }

    try {
      if (!twilioAccountSid.isEmpty() && !twilioAuthToken.isEmpty() && !twilioFromNumber.isEmpty()) {
        sendViaTwilio(normalized, cleanBody);
        log.info("SMS dispatched via Twilio to {}", maskPhone(normalized));
        return;
      }
      if (!msg91AuthKey.isEmpty()) {
        sendViaMsg91(normalized, cleanBody);
        log.info("SMS dispatched via MSG91 to {}", maskPhone(normalized));
        return;
      }
      log.info(
          "[LOG-ONLY SMS] to={} | chars={} | provider=unconfigured",
          maskPhone(normalized),
          cleanBody.length());
    } catch (Exception ex) {
      log.error("Failed sending SMS to {}: {}", maskPhone(normalized), ex.getMessage());
    }
  }

  private void sendViaTwilio(String to, String bodyText) throws Exception {
    String form =
        "To="
            + URLEncoder.encode(to, StandardCharsets.UTF_8)
            + "&From="
            + URLEncoder.encode(twilioFromNumber, StandardCharsets.UTF_8)
            + "&Body="
            + URLEncoder.encode(bodyText, StandardCharsets.UTF_8);
    String basic =
        Base64.getEncoder()
            .encodeToString((twilioAccountSid + ":" + twilioAuthToken).getBytes(StandardCharsets.UTF_8));
    HttpRequest req =
        HttpRequest.newBuilder(
                URI.create(
                    "https://api.twilio.com/2010-04-01/Accounts/"
                        + URLEncoder.encode(twilioAccountSid, StandardCharsets.UTF_8)
                        + "/Messages.json"))
            .timeout(Duration.ofSeconds(10))
            .header("Authorization", "Basic " + basic)
            .header("Content-Type", "application/x-www-form-urlencoded")
            .POST(HttpRequest.BodyPublishers.ofString(form))
            .build();
    HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
    if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
      throw new IllegalStateException("Twilio HTTP " + resp.statusCode() + ": " + resp.body());
    }
  }

  private void sendViaMsg91(String to, String bodyText) throws Exception {
    String mobileDigits = to.startsWith("+") ? to.substring(1) : to;
    Map<String, Object> body = new LinkedHashMap<>();
    if (!msg91TemplateId.isEmpty()) {
      body.put("template_id", msg91TemplateId);
    }
    body.put("sender", msg91SenderId);
    body.put("short_url", "0");
    body.put("recipients", List.of(Map.of("mobiles", mobileDigits, "message", bodyText)));

    HttpRequest req =
        HttpRequest.newBuilder(URI.create("https://control.msg91.com/api/v5/flow/"))
            .timeout(Duration.ofSeconds(10))
            .header("authkey", msg91AuthKey)
            .header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body)))
            .build();
    HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
    if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
      throw new IllegalStateException("MSG91 HTTP " + resp.statusCode() + ": " + resp.body());
    }
  }

  public static String maskPhone(String normalized) {
    if (normalized == null || normalized.length() < 6) return "***";
    String last4 = normalized.substring(normalized.length() - 4);
    if (normalized.startsWith("+91")) {
      return "+91 ******" + last4;
    }
    return normalized.substring(0, 3) + " ****" + last4;
  }

  private static String safe(String v) {
    return v == null ? "" : v.trim();
  }
}
