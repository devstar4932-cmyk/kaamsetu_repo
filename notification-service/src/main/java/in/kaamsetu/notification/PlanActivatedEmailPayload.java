package in.kaamsetu.notification;

public record PlanActivatedEmailPayload(
    String toEmail,
    String customerName,
    String planId,
    String billingCycle,
    int amountInr,
    String paymentMode,
    String transactionId,
    String orderId) {}
