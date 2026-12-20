import { auth } from '../firebase';
import { apiUrl } from './apiBase';
import type { BillingCycle } from './monetization';

export interface PaymentGatewayConfig {
  gateway: 'razorpay';
  liveMode: boolean;
  sandboxEnabled: boolean;
  keyId: string;
  currency: string;
  merchantName: string;
  webhookConfigured: boolean;
  emailMicroservice: string;
  smsProvider?: string;
  smsConfigured?: boolean;
}

export interface CreatedPaymentOrder {
  mode: 'razorpay' | 'sandbox';
  gateway: 'razorpay';
  keyId?: string;
  orderId: string;
  receipt?: string;
  amountInr: number;
  amountPaise: number;
  currency: string;
  merchantName: string;
}

export interface VerifiedPaymentResult {
  verified: boolean;
  mode: 'razorpay' | 'sandbox';
  txId: string;
  orderId: string;
  amountInr: number;
  paymentMode: 'razorpay' | 'test_upi' | 'test_card';
  emailQueued: boolean;
  smsQueued?: boolean;
  smsProvider?: string;
}

export interface RazorpaySuccessPayload {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, handler: (res: { error?: { description?: string } }) => void) => void;
    };
  }
}

export const DEFAULT_PAYMENT_GATEWAY_CONFIG: PaymentGatewayConfig = {
  gateway: 'razorpay',
  liveMode: false,
  sandboxEnabled: true,
  keyId: '',
  currency: 'INR',
  merchantName: 'KaamSetu',
  webhookConfigured: false,
  emailMicroservice: 'not-configured',
  smsProvider: 'log-only',
  smsConfigured: false,
};

export function normalizePaymentGatewayConfig(raw: unknown): PaymentGatewayConfig {
  if (!raw || typeof raw !== 'object') {
    return DEFAULT_PAYMENT_GATEWAY_CONFIG;
  }
  const obj = raw as Record<string, unknown>;
  const liveMode = Boolean(obj.liveMode) && typeof obj.keyId === 'string' && obj.keyId.trim().length > 0;
  return {
    gateway: 'razorpay',
    liveMode,
    sandboxEnabled: typeof obj.sandboxEnabled === 'boolean' ? obj.sandboxEnabled : !liveMode,
    keyId: liveMode ? String(obj.keyId).trim() : '',
    currency: typeof obj.currency === 'string' && obj.currency.trim() ? obj.currency.trim() : 'INR',
    merchantName:
      typeof obj.merchantName === 'string' && obj.merchantName.trim()
        ? obj.merchantName.trim()
        : 'KaamSetu',
    webhookConfigured: Boolean(obj.webhookConfigured),
    emailMicroservice:
      typeof obj.emailMicroservice === 'string' && obj.emailMicroservice.trim()
        ? obj.emailMicroservice.trim()
        : 'not-configured',
    smsProvider:
      typeof obj.smsProvider === 'string' && obj.smsProvider.trim()
        ? obj.smsProvider.trim()
        : 'log-only',
    smsConfigured: Boolean(obj.smsConfigured),
  };
}

export async function fetchPaymentGatewayConfig(): Promise<PaymentGatewayConfig> {
  try {
    const resp = await fetch(apiUrl('/api/payments/config'), {
      headers: { Accept: 'application/json' },
    });
    if (!resp.ok) return DEFAULT_PAYMENT_GATEWAY_CONFIG;
    const data = await resp.json();
    return normalizePaymentGatewayConfig(data);
  } catch {
    return DEFAULT_PAYMENT_GATEWAY_CONFIG;
  }
}

async function paymentHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  try {
    const user = auth.currentUser;
    if (user) {
      const token = await user.getIdToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    }
  } catch {
    // Ignore token lookup errors
  }
  return headers;
}

export async function createPaymentOrder(params: {
  planId: 'plus' | 'csc_partner';
  billingCycle: BillingCycle;
  userId?: string;
  userEmail?: string;
  userName?: string;
}): Promise<CreatedPaymentOrder> {
  const resp = await fetch(apiUrl('/api/payments/create-order'), {
    method: 'POST',
    headers: await paymentHeaders(),
    body: JSON.stringify(params),
  });
  if (!resp.ok) {
    const errBody = await resp.json().catch(() => ({}));
    throw new Error(
      (errBody as { message?: string; error?: string }).message ||
        (errBody as { error?: string }).error ||
        `Unable to initialize payment order (HTTP ${resp.status}).`
    );
  }
  return (await resp.json()) as CreatedPaymentOrder;
}

export async function verifyPaymentOrder(params: {
  mode: 'razorpay' | 'sandbox';
  orderId: string;
  paymentId?: string;
  signature?: string;
  planId: 'plus' | 'csc_partner';
  billingCycle: BillingCycle;
  paymentMode: 'razorpay' | 'test_upi' | 'test_card';
  userEmail?: string;
  userName?: string;
  userPhone?: string;
  smsOptIn?: boolean;
}): Promise<VerifiedPaymentResult> {
  const resp = await fetch(apiUrl('/api/payments/verify'), {
    method: 'POST',
    headers: await paymentHeaders(),
    body: JSON.stringify(params),
  });
  if (!resp.ok) {
    const errBody = await resp.json().catch(() => ({}));
    throw new Error(
      (errBody as { message?: string; error?: string }).message ||
        (errBody as { error?: string }).error ||
        `Payment verification failed (HTTP ${resp.status}).`
    );
  }
  return (await resp.json()) as VerifiedPaymentResult;
}

let razorpayScriptPromise: Promise<void> | null = null;

export function loadRazorpayCheckoutScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Razorpay Checkout requires a browser environment.'));
  }
  if (window.Razorpay) {
    return Promise.resolve();
  }
  if (!razorpayScriptPromise) {
    razorpayScriptPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        razorpayScriptPromise = null;
        reject(new Error('Could not load Razorpay Checkout SDK. Check your internet connection.'));
      };
      document.head.appendChild(script);
    });
  }
  return razorpayScriptPromise;
}

export async function openRazorpayCheckout(params: {
  keyId: string;
  orderId: string;
  amountPaise: number;
  currency: string;
  merchantName: string;
  description: string;
  userName?: string;
  userEmail?: string;
}): Promise<RazorpaySuccessPayload> {
  await loadRazorpayCheckoutScript();
  const RazorpayCtor = window.Razorpay;
  if (!RazorpayCtor) {
    throw new Error('Razorpay Checkout failed to initialize.');
  }

  return new Promise<RazorpaySuccessPayload>((resolve, reject) => {
    const instance = new RazorpayCtor({
      key: params.keyId,
      amount: params.amountPaise,
      currency: params.currency,
      name: params.merchantName,
      description: params.description,
      order_id: params.orderId,
      prefill: {
        name: params.userName || '',
        email: params.userEmail || '',
      },
      theme: {
        color: '#0F5C4D',
      },
      handler: (response: RazorpaySuccessPayload) => {
        resolve(response);
      },
      modal: {
        ondismiss: () => {
          reject(new Error('Payment window was closed before completing checkout.'));
        },
      },
    });
    instance.on('payment.failed', (res) => {
      reject(new Error(res?.error?.description || 'Payment failed. Please try another method.'));
    });
    instance.open();
  });
}
