package in.kaamsetu.notification;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.mail.internet.InternetAddress;
import jakarta.mail.internet.MimeMessage;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

/**
 * Asynchronous multi-event email delivery engine for KaamSetu notifications.
 *
 * <p>Supports Resend HTTPS API (recommended for Cloud Run) or standard SMTP (Gmail App Password,
 * Amazon SES, SendGrid, Zoho Mail). Degrades safely to structured logs when unconfigured.
 */
@Service
public class EmailDispatchService {

  private static final Logger log = LoggerFactory.getLogger(EmailDispatchService.class);
  private static final Pattern SAFE_EMAIL =
      Pattern.compile("^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,190}\\.[A-Za-z]{2,24}$");
  private static final DateTimeFormatter IST_FORMATTER =
      DateTimeFormatter.ofPattern("dd MMM yyyy, hh:mm a 'IST'")
          .withZone(ZoneId.of("Asia/Kolkata"));

  private final ObjectMapper objectMapper;
  private final HttpClient httpClient;
  private final String fromAddress;
  private final String fromName;
  private final String ownerAlertEmail;
  private final String resendApiKey;
  private final JavaMailSenderImpl smtpSender;

  public EmailDispatchService(
      ObjectMapper objectMapper,
      @Value("${kaamsetu.notification.from-address:no-reply@kaamsetu.in}") String fromAddress,
      @Value("${kaamsetu.notification.from-name:KaamSetu Billing}") String fromName,
      @Value("${kaamsetu.notification.owner-alert-email:}") String ownerAlertEmail,
      @Value("${kaamsetu.notification.resend-api-key:}") String resendApiKey,
      @Value("${kaamsetu.notification.smtp.host:}") String smtpHost,
      @Value("${kaamsetu.notification.smtp.port:587}") int smtpPort,
      @Value("${kaamsetu.notification.smtp.username:}") String smtpUsername,
      @Value("${kaamsetu.notification.smtp.password:}") String smtpPassword,
      @Value("${kaamsetu.notification.smtp.starttls:true}") boolean starttls,
      @Value("${kaamsetu.notification.smtp.ssl:false}") boolean useSsl) {
    this.objectMapper = objectMapper;
    this.httpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
    this.fromAddress = extractBareEmail(sanitizeHeader(fromAddress, "no-reply@kaamsetu.in"));
    this.fromName = sanitizeHeader(fromName, "KaamSetu Billing");
    this.ownerAlertEmail = extractBareEmail(sanitizeHeader(ownerAlertEmail, ""));
    this.resendApiKey = resendApiKey == null ? "" : resendApiKey.trim();

    String cleanSmtpHost = smtpHost == null ? "" : smtpHost.trim();
    if (!cleanSmtpHost.isEmpty()) {
      JavaMailSenderImpl sender = new JavaMailSenderImpl();
      sender.setHost(cleanSmtpHost);
      sender.setPort(smtpPort);
      if (smtpUsername != null && !smtpUsername.isBlank()) {
        sender.setUsername(smtpUsername.trim());
      }
      if (smtpPassword != null && !smtpPassword.isBlank()) {
        sender.setPassword(smtpPassword);
      }
      Properties props = sender.getJavaMailProperties();
      props.put("mail.transport.protocol", "smtp");
      props.put("mail.smtp.auth", String.valueOf(smtpUsername != null && !smtpUsername.isBlank()));
      props.put("mail.smtp.starttls.enable", String.valueOf(starttls));
      props.put("mail.smtp.ssl.enable", String.valueOf(useSsl));
      props.put("mail.smtp.connectiontimeout", "8000");
      props.put("mail.smtp.timeout", "10000");
      props.put("mail.smtp.writetimeout", "10000");
      this.smtpSender = sender;
      log.info("Notification microservice SMTP transport ready (host={}:{})", cleanSmtpHost, smtpPort);
    } else {
      this.smtpSender = null;
    }

    if (!this.resendApiKey.isEmpty()) {
      log.info("Notification microservice Resend HTTPS transport ready.");
    } else if (this.smtpSender == null) {
      log.info("Notification microservice running in log-only mode (set RESEND_API_KEY or SMTP_HOST to deliver emails).");
    }
  }

  public String providerMode() {
    if (!resendApiKey.isEmpty()) {
      return "resend-https";
    }
    if (smtpSender != null) {
      return "smtp";
    }
    return "log-only";
  }

  public String ownerAlertEmail() {
    return ownerAlertEmail;
  }

  public boolean isValidEmail(String email) {
    if (email == null) return false;
    String trimmed = email.trim();
    if (trimmed.contains("\r") || trimmed.contains("\n")) return false;
    return SAFE_EMAIL.matcher(trimmed).matches();
  }

  @Async("emailExecutor")
  public void sendPlanActivatedAsync(PlanActivatedEmailPayload payload) {
    if (payload == null) return;
    NotificationRequest req =
        new NotificationRequest(
            NotificationType.PLAN_ACTIVATED.name(),
            payload.toEmail(),
            payload.customerName(),
            payload.planId(),
            payload.billingCycle(),
            payload.amountInr(),
            payload.paymentMode(),
            payload.transactionId(),
            payload.orderId(),
            null,
            null,
            null,
            null,
            null,
            null,
            payload.transactionId(),
            null,
            null,
            null);
    sendNotificationAsync(NotificationType.PLAN_ACTIVATED, req);
  }

  @Async("emailExecutor")
  public void sendNotificationAsync(NotificationType type, NotificationRequest req) {
    if (type == null || req == null) return;
    String recipient =
        type == NotificationType.SCHEME_SYNC_DIGEST && !isValidEmail(req.toEmail())
            ? ownerAlertEmail
            : (req.toEmail() == null ? "" : req.toEmail().trim());
    if (!isValidEmail(recipient)) {
      log.warn("Skipped {} email: invalid or missing recipient address.", type.name());
      return;
    }

    String safeName = sanitizeText(req.customerName(), "KaamSetu Member", 80);
    String planLabel =
        "csc_partner".equalsIgnoreCase(req.planId()) ? "CSC / Jan Seva Partner" : "KaamSetu Plus";
    String cycleLabel = "yearly".equalsIgnoreCase(req.billingCycle()) ? "Yearly" : "Monthly";
    int amountInr = req.amountInr() == null ? 0 : Math.max(0, req.amountInr());
    String txId = sanitizeText(req.transactionId(), "N/A", 96);
    String orderId = sanitizeText(req.orderId(), "", 96);
    String method = formatPaymentMethod(req.paymentMode());
    String nowIst = IST_FORMATTER.format(Instant.now());

    EmailContent content =
        switch (type) {
          case PLAN_ACTIVATED -> buildPlanActivatedContent(
              safeName, planLabel, cycleLabel, amountInr, txId, orderId, method, nowIst);
          case ADMIN_PLAN_GRANT -> buildAdminGrantContent(safeName, planLabel, cycleLabel, nowIst);
          case PAYMENT_FAILED -> buildPaymentFailedContent(
              safeName, planLabel, amountInr, orderId, sanitizeText(req.reason(), "Bank or UPI authorization did not complete.", 180), nowIst);
          case PAYMENT_REFUNDED -> buildPaymentRefundedContent(
              safeName, planLabel, amountInr, txId, nowIst);
          case QUOTA_ALERT -> buildQuotaAlertContent(
              safeName, sanitizeText(req.reason(), "Monthly free document scan or voice limit reached.", 180), nowIst);
          case READINESS_REPORT -> buildReadinessReportContent(
              safeName,
              sanitizeText(req.schemeName(), "Government Scheme Readiness Packet", 140),
              sanitizeText(req.summaryText(), "Your checklist and document verification summary is ready.", 1200),
              sanitizeSafeUrl(req.portalUrl()),
              nowIst);
          case SCHEME_SYNC_DIGEST -> buildSchemeSyncDigestContent(
              req.addedCount() == null ? 0 : Math.max(0, req.addedCount()),
              req.totalSchemes() == null ? 0 : Math.max(0, req.totalSchemes()),
              sanitizeText(req.summaryText(), "Automated midnight catalog sync completed.", 800),
              nowIst);
          case ADMIN_BROADCAST, SMS_NOTIFICATION -> buildAdminBroadcastContent(
              safeName,
              sanitizeHeader(req.customSubject(), "KaamSetu Official Update"),
              sanitizeText(
                  req.customMessage() != null ? req.customMessage() : req.summaryText(),
                  "Important update from KaamSetu.",
                  1500),
              nowIst);
        };

    deliver(recipient, content.subject(), content.html(), content.text());

    // Optional owner revenue alert copy on live paid subscriptions
    if (type == NotificationType.PLAN_ACTIVATED
        && amountInr > 0
        && isValidEmail(ownerAlertEmail)
        && !ownerAlertEmail.equalsIgnoreCase(recipient)) {
      String ownerSubject =
          sanitizeHeader(
              String.format("[KaamSetu Revenue] ₹%d %s (%s) — %s", amountInr, planLabel, cycleLabel, txId),
              "[KaamSetu Revenue] New subscription");
      deliver(ownerAlertEmail, ownerSubject, content.html(), content.text());
    }
  }

  private record EmailContent(String subject, String html, String text) {}

  private EmailContent buildPlanActivatedContent(
      String name,
      String planLabel,
      String cycleLabel,
      int amountInr,
      String txId,
      String orderId,
      String method,
      String activatedAt) {
    String subject =
        sanitizeHeader(
            String.format("Your %s plan is active — Receipt #%s", planLabel, txId),
            "Your KaamSetu plan is active");
    String rows =
        tableRow("Plan", planLabel + " (" + cycleLabel + ")", true)
            + tableRow("Amount Paid", "₹" + amountInr + " INR", true)
            + tableRow("Payment Method", method, false)
            + tableRow("Transaction ID", txId, false)
            + (orderId.isEmpty() ? "" : tableRow("Order ID", orderId, false))
            + tableRow("Activated On", activatedAt, false);
    String html =
        wrapHtmlCard(
            "KaamSetu · Subscription Confirmation",
            "Welcome to " + planLabel,
            "Namaste " + name + ", your subscription is now active. You now have unlimited AI document scans, real-time multilingual voice guidance, live .gov.in official rule checks, and your private Document Vault for future scheme applications.",
            rows);
    String text =
        "Namaste " + name + ",\n\n"
            + "Your " + planLabel + " (" + cycleLabel + ") plan on KaamSetu is now active.\n"
            + "Amount Paid: INR " + amountInr + "\n"
            + "Payment Method: " + method + "\n"
            + "Transaction ID: " + txId + "\n"
            + (orderId.isEmpty() ? "" : "Order ID: " + orderId + "\n")
            + "Activated On: " + activatedAt + "\n\n— KaamSetu Team";
    return new EmailContent(subject, html, text);
  }

  private EmailContent buildAdminGrantContent(
      String name, String planLabel, String cycleLabel, String activatedAt) {
    String subject = sanitizeHeader("Your KaamSetu account has been upgraded to " + planLabel, "KaamSetu Plan Upgraded");
    String rows =
        tableRow("Assigned Plan", planLabel + " (" + cycleLabel + ")", true)
            + tableRow("Granted By", "KaamSetu Owner Admin", false)
            + tableRow("Updated On", activatedAt, false);
    String html =
        wrapHtmlCard(
            "KaamSetu · Plan Update",
            planLabel + " Activated",
            "Namaste " + name + ", an administrator has upgraded your KaamSetu account to " + planLabel + ". All included AI verification, voice, and Document Vault features are ready to use.",
            rows);
    String text =
        "Namaste " + name + ",\n\nYour KaamSetu account has been upgraded to " + planLabel
            + " (" + cycleLabel + ") on " + activatedAt + ".\n\n— KaamSetu Team";
    return new EmailContent(subject, html, text);
  }

  private EmailContent buildPaymentFailedContent(
      String name, String planLabel, int amountInr, String orderId, String reason, String timeIst) {
    String subject = sanitizeHeader("Payment did not complete for " + planLabel, "KaamSetu Payment Not Completed");
    String rows =
        tableRow("Plan", planLabel, true)
            + tableRow("Attempted Amount", "₹" + amountInr + " INR", false)
            + (orderId.isEmpty() ? "" : tableRow("Order Reference", orderId, false))
            + tableRow("Details", reason, false)
            + tableRow("Time", timeIst, false);
    String html =
        wrapHtmlCard(
            "KaamSetu · Payment Notice",
            "Payment was not completed",
            "Namaste " + name + ", your payment attempt did not go through and your plan was not charged. If any amount was debited by your bank, Razorpay automatically reverses it within 5–7 business days.",
            rows);
    String text =
        "Namaste " + name + ",\n\nYour payment attempt of INR " + amountInr + " for " + planLabel
            + " did not complete (" + reason + "). You can safely retry from the Plans tab.\n\n— KaamSetu Team";
    return new EmailContent(subject, html, text);
  }

  private EmailContent buildPaymentRefundedContent(
      String name, String planLabel, int amountInr, String txId, String timeIst) {
    String subject = sanitizeHeader("Refund processed — Receipt #" + txId, "KaamSetu Refund Confirmation");
    String rows =
        tableRow("Plan", planLabel, true)
            + tableRow("Refund Amount", "₹" + amountInr + " INR", true)
            + tableRow("Transaction ID", txId, false)
            + tableRow("Processed On", timeIst, false);
    String html =
        wrapHtmlCard(
            "KaamSetu · Refund Confirmation",
            "Your refund has been recorded",
            "Namaste " + name + ", your refund has been initiated. Depending on your UPI app or bank, refunded amounts typically appear within 5–7 working days.",
            rows);
    String text =
        "Namaste " + name + ",\n\nYour refund of INR " + amountInr + " (Transaction ID: " + txId
            + ") has been recorded on " + timeIst + ".\n\n— KaamSetu Team";
    return new EmailContent(subject, html, text);
  }

  private EmailContent buildQuotaAlertContent(String name, String reason, String timeIst) {
    String subject = sanitizeHeader("Monthly free allowance reached on KaamSetu", "KaamSetu Free Allowance Notice");
    String rows =
        tableRow("Notice", reason, false)
            + tableRow("Reset Cycle", "1st of next calendar month", false)
            + tableRow("Recorded On", timeIst, false);
    String html =
        wrapHtmlCard(
            "KaamSetu · Usage Notice",
            "You've used this month's free AI checks",
            "Namaste " + name + ", browsing schemes and checklists remains free anytime. Your monthly free AI allowance automatically resets next month, or you can upgrade to KaamSetu Plus whenever you need unlimited scans, voice help, and the Document Vault.",
            rows);
    String text =
        "Namaste " + name + ",\n\n" + reason
            + "\nYour free allowance resets automatically next month, or you can upgrade to KaamSetu Plus anytime.\n\n— KaamSetu Team";
    return new EmailContent(subject, html, text);
  }

  private EmailContent buildReadinessReportContent(
      String name, String schemeName, String summaryText, String safePortalUrl, String timeIst) {
    String subject = sanitizeHeader("Your CSC Readiness Summary — " + schemeName, "KaamSetu Readiness Summary");
    String rows =
        tableRow("Scheme", schemeName, true)
            + (safePortalUrl.isEmpty() ? "" : tableRow("Official Portal", safePortalUrl, false))
            + tableRow("Generated On", timeIst, false);
    String html =
        wrapHtmlCard(
            "KaamSetu · Readiness Summary (Zero-PII)",
            schemeName,
            "Namaste " + name + ", here is your saved preparation checklist summary (no Aadhaar, bank details, or raw document images are included): " + summaryText,
            rows);
    String text =
        "Namaste " + name + ",\n\nScheme: " + schemeName + "\n"
            + (safePortalUrl.isEmpty() ? "" : "Official Portal: " + safePortalUrl + "\n")
            + "Generated On: " + timeIst + "\n\nSummary:\n" + summaryText + "\n\n— KaamSetu Team";
    return new EmailContent(subject, html, text);
  }

  private EmailContent buildSchemeSyncDigestContent(
      int addedCount, int totalSchemes, String summaryText, String timeIst) {
    String subject =
        sanitizeHeader(
            String.format("[KaamSetu Sync] +%d scheme(s) synced (%d total)", addedCount, totalSchemes),
            "[KaamSetu Sync] Midnight Catalog Digest");
    String rows =
        tableRow("Newly Added Schemes", String.valueOf(addedCount), true)
            + tableRow("Total Catalog Schemes", String.valueOf(totalSchemes), true)
            + tableRow("Completed On", timeIst, false);
    String html =
        wrapHtmlCard(
            "KaamSetu Admin · Automated Scheme Sync",
            "Midnight IST Catalog Sync Report",
            summaryText,
            rows);
    String text =
        "KaamSetu Midnight IST Sync Report\n\nNewly Added: " + addedCount
            + "\nTotal Catalog Schemes: " + totalSchemes
            + "\nCompleted On: " + timeIst + "\n\n" + summaryText;
    return new EmailContent(subject, html, text);
  }

  private EmailContent buildAdminBroadcastContent(
      String name, String subject, String messageBody, String timeIst) {
    String cleanSubject = sanitizeHeader(subject, "KaamSetu Official Update");
    String rows = tableRow("Sent On", timeIst, false);
    String html =
        wrapHtmlCard(
            "KaamSetu · Official Update",
            cleanSubject,
            "Namaste " + name + ", " + messageBody,
            rows);
    String text =
        "Namaste " + name + ",\n\n" + messageBody + "\n\nSent On: " + timeIst + "\n\n— KaamSetu Team";
    return new EmailContent(cleanSubject, html, text);
  }

  private static String tableRow(String label, String value, boolean emphasize) {
    String eLabel = escapeHtml(label);
    String eVal = escapeHtml(value);
    String valStyle = emphasize
        ? "padding:8px 0;text-align:right;font-weight:700;color:#0f5c4d;"
        : "padding:8px 0;text-align:right;color:#17211f;";
    return "<tr><td style=\"padding:8px 0;color:#52605c;\">" + eLabel + "</td><td style=\"" + valStyle + "\">" + eVal + "</td></tr>";
  }

  private static String wrapHtmlCard(String eyebrow, String title, String intro, String rowsHtml) {
    return """
        <!doctype html>
        <html lang="en">
        <body style="margin:0;padding:24px;background:#f7f5f0;font-family:Arial,Helvetica,sans-serif;color:#17211f;">
          <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #d9d6ce;border-radius:16px;padding:28px;">
            <div style="font-size:12px;font-weight:700;color:#0f5c4d;letter-spacing:0.04em;text-transform:uppercase;">%s</div>
            <h1 style="margin:10px 0 8px;font-size:21px;color:#17211f;">%s</h1>
            <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#4a5552;">%s</p>
            <table style="width:100%%;border-collapse:collapse;font-size:13px;border-top:1px solid #e5e2da;border-bottom:1px solid #e5e2da;">
              %s
            </table>
            <p style="margin:18px 0 0;font-size:12px;line-height:1.5;color:#6b7572;">
              KaamSetu is an independent civic preparation assistant and never stores Aadhaar numbers, bank credentials, or OTPs. Notifications are strictly rate-limited to keep your inbox quiet.
            </p>
          </div>
        </body>
        </html>
        """
        .formatted(escapeHtml(eyebrow), escapeHtml(title), escapeHtml(intro), rowsHtml);
  }

  private void deliver(String to, String subject, String htmlBody, String textBody) {
    try {
      if (!resendApiKey.isEmpty()) {
        sendViaResend(to, subject, htmlBody, textBody);
        log.info("Notification email sent via Resend to {} (subject={})", maskEmail(to), subject);
        return;
      }
      if (smtpSender != null) {
        sendViaSmtp(to, subject, htmlBody, textBody);
        log.info("Notification email sent via SMTP to {} (subject={})", maskEmail(to), subject);
        return;
      }
      log.info(
          "[LOG-ONLY EMAIL] to={} | subject={} | provider=unconfigured (set RESEND_API_KEY or SMTP_HOST)",
          maskEmail(to),
          subject);
    } catch (Exception ex) {
      log.error("Failed sending notification email to {}: {}", maskEmail(to), ex.getMessage());
    }
  }

  private void sendViaResend(String to, String subject, String htmlBody, String textBody)
      throws Exception {
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("from", String.format("%s <%s>", fromName, fromAddress));
    body.put("to", List.of(to));
    body.put("subject", subject);
    body.put("html", htmlBody);
    body.put("text", textBody);

    HttpRequest req =
        HttpRequest.newBuilder(URI.create("https://api.resend.com/emails"))
            .timeout(Duration.ofSeconds(12))
            .header("Authorization", "Bearer " + resendApiKey)
            .header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body)))
            .build();

    HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
    if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
      throw new IllegalStateException("Resend HTTP " + resp.statusCode() + ": " + resp.body());
    }
  }

  private void sendViaSmtp(String to, String subject, String htmlBody, String textBody)
      throws Exception {
    MimeMessage msg = smtpSender.createMimeMessage();
    MimeMessageHelper helper = new MimeMessageHelper(msg, true, StandardCharsets.UTF_8.name());
    helper.setFrom(new InternetAddress(fromAddress, fromName));
    helper.setTo(to);
    helper.setSubject(subject);
    helper.setText(textBody, htmlBody);
    smtpSender.send(msg);
  }

  private static String formatPaymentMethod(String mode) {
    if (mode == null) return "Online Payment";
    return switch (mode.trim().toLowerCase()) {
      case "razorpay" -> "Razorpay (UPI / Card / Netbanking)";
      case "test_upi" -> "UPI (Preview Mode)";
      case "test_card" -> "Card (Preview Mode)";
      case "admin_grant" -> "Admin Plan Grant";
      default -> "Online Payment";
    };
  }

  private static String extractBareEmail(String raw) {
    if (raw == null || raw.isBlank()) return "";
    int start = raw.indexOf('<');
    int end = raw.indexOf('>');
    if (start >= 0 && end > start + 1) {
      return raw.substring(start + 1, end).trim();
    }
    return raw.trim();
  }

  private static String sanitizeSafeUrl(String raw) {
    if (raw == null || raw.isBlank()) return "";
    String cleaned = raw.trim();
    if (cleaned.startsWith("https://") || cleaned.startsWith("http://")) {
      return cleaned.length() > 240 ? cleaned.substring(0, 240) : cleaned;
    }
    return "";
  }

  private static String sanitizeHeader(String raw, String fallback) {
    if (raw == null || raw.isBlank()) return fallback;
    return raw.replace("\r", "").replace("\n", "").trim();
  }

  private static String sanitizeText(String raw, String fallback, int maxLen) {
    if (raw == null || raw.isBlank()) return fallback;
    String cleaned = raw.replaceAll("[\\r\\n\\t]+", " ").trim();
    return cleaned.length() > maxLen ? cleaned.substring(0, maxLen) : cleaned;
  }

  private static String escapeHtml(String s) {
    if (s == null) return "";
    return s.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\"", "&quot;")
        .replace("'", "&#39;");
  }

  private static String maskEmail(String email) {
    int at = email.indexOf('@');
    if (at <= 1) return "***";
    return email.substring(0, Math.min(2, at)) + "***" + email.substring(at);
  }
}
