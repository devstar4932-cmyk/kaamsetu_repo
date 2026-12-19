package in.kaamsetu.util;

import java.util.regex.Pattern;

public final class PrivacyGuard {

  private static final Pattern AADHAAR_SPACED = Pattern.compile("\\b\\d{4}[\\s-]?\\d{4}[\\s-]?\\d{4}\\b");
  private static final Pattern LONG_ACCOUNT = Pattern.compile("\\b\\d{11,18}\\b");
  private static final Pattern OTP_PATTERN =
      Pattern.compile("(?i)(otp|one\\s*time\\s*password)\\s*[:=-]?\\s*\\d{4,6}\\b");
  private static final Pattern TWELVE_DIGITS = Pattern.compile("\\b\\d{12}\\b");
  private static final Pattern BANK_DIGITS = Pattern.compile("\\b\\d{13,18}\\b");

  private PrivacyGuard() {}

  public static String redactPii(String input) {
    if (input == null || input.isBlank()) {
      return "";
    }
    String result = AADHAAR_SPACED.matcher(input).replaceAll("[REDACTED-ID]");
    result = LONG_ACCOUNT.matcher(result).replaceAll("[REDACTED-NUMBER]");
    result = OTP_PATTERN.matcher(result).replaceAll("$1 [REDACTED]");
    return result;
  }

  public static String detectWarning(String input) {
    if (input == null || input.isBlank()) {
      return null;
    }
    String compact = input.replaceAll("[\\s-]", "");
    if (TWELVE_DIGITS.matcher(compact).find()) {
      return "Aadhaar-length number was automatically redacted before processing. KaamSetu never needs or stores Aadhaar numbers.";
    }
    if (OTP_PATTERN.matcher(input).find()) {
      return "OTP digits were automatically redacted. Never share OTPs with any assistant.";
    }
    if (BANK_DIGITS.matcher(compact).find()) {
      return "Bank account-length number was automatically redacted. Share only whether DBT seeding is active.";
    }
    return null;
  }
}
