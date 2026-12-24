import type { z } from "zod";
import { api, ApiError } from "@/src/api/client";
import {
  verifyPaymentResult,
  walletSummary,
  type cashfreePaymentIntent,
  type walletTopupIntent,
} from "@/src/api/contracts";

const CASHFREE_SDK_SRC = "https://sdk.cashfree.com/js/v3/cashfree.js";
const PENDING_PREFIX = "aibus:pending-pay:";
const LAST_PENDING_KEY = "aibus:pending-pay:latest";

export type CashfreeIntent =
  z.infer<typeof cashfreePaymentIntent> | z.infer<typeof walletTopupIntent>;

export interface PendingPaymentContext {
  kind: "booking" | "wallet";
  bookingId?: string;
  merchantTxnId: string;
  gatewayOrderId: string;
  amount: number;
  createdAt: number;
}

type CashfreeCheckoutResult = {
  error?: { message?: string; code?: string };
  redirect?: boolean;
  paymentDetails?: { paymentMessage?: string };
};

type CashfreeSdkInstance = {
  checkout: (options: {
    paymentSessionId: string;
    redirectTarget?: "_modal" | "_self" | "_blank" | "_top" | HTMLElement;
  }) => Promise<CashfreeCheckoutResult>;
};

type CashfreeFactory = (config: {
  mode: "sandbox" | "production";
}) => CashfreeSdkInstance;

declare global {
  interface Window {
    Cashfree?: CashfreeFactory;
  }
}

let sdkLoadPromise: Promise<void> | undefined;

export function savePendingPayment(ctx: PendingPaymentContext) {
  if (typeof window === "undefined") return;
  try {
    const serialized = JSON.stringify(ctx);
    window.sessionStorage.setItem(
      PENDING_PREFIX + ctx.merchantTxnId,
      serialized,
    );
    window.sessionStorage.setItem(LAST_PENDING_KEY, serialized);
  } catch {}
}

export function readPendingPayment(
  orderId?: string | null,
): PendingPaymentContext | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = orderId
      ? window.sessionStorage.getItem(PENDING_PREFIX + orderId) ||
        window.sessionStorage.getItem(LAST_PENDING_KEY)
      : window.sessionStorage.getItem(LAST_PENDING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingPaymentContext;
    if (
      orderId &&
      parsed.merchantTxnId !== orderId &&
      parsed.gatewayOrderId !== orderId
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearPendingPayment(orderId?: string | null) {
  if (typeof window === "undefined") return;
  try {
    if (orderId) {
      window.sessionStorage.removeItem(PENDING_PREFIX + orderId);
    }
    const last = window.sessionStorage.getItem(LAST_PENDING_KEY);
    if (last) {
      const parsed = JSON.parse(last) as PendingPaymentContext;
      if (!orderId || parsed.merchantTxnId === orderId) {
        window.sessionStorage.removeItem(LAST_PENDING_KEY);
      }
    }
  } catch {}
}

async function ensureCashfreeSdk(): Promise<CashfreeFactory> {
  if (window.Cashfree) return window.Cashfree;
  sdkLoadPromise ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    const timer = window.setTimeout(fail, 15_000);
    function fail() {
      clearTimeout(timer);
      script.remove();
      reject(
        new Error(
          "Cashfree checkout SDK could not load. Check your network and try again.",
        ),
      );
    }
    script.src = CASHFREE_SDK_SRC;
    script.async = true;
    script.onload = () => {
      clearTimeout(timer);
      resolve();
    };
    script.onerror = fail;
    document.head.appendChild(script);
  }).finally(() => {
    sdkLoadPromise = undefined;
  });

  await sdkLoadPromise;
  if (!window.Cashfree) {
    throw new Error("Cashfree checkout SDK is unavailable.");
  }
  return window.Cashfree;
}

export async function openCashfreeCheckout(
  intent: CashfreeIntent,
  context: Omit<
    PendingPaymentContext,
    "merchantTxnId" | "gatewayOrderId" | "amount" | "createdAt"
  >,
): Promise<{
  outcome: "completed" | "redirected" | "dismissed" | "error";
  message?: string;
}> {
  if (intent.gateway !== "CASHFREE" || !intent.sdkPayload?.paymentSessionId) {
    throw new Error("Invalid Cashfree payment session payload.");
  }

  savePendingPayment({
    ...context,
    merchantTxnId: intent.merchantTxnId,
    gatewayOrderId: intent.gatewayOrderId,
    amount: intent.amount,
    createdAt: Date.now(),
  });

  const Cashfree = await ensureCashfreeSdk();
  const instance = Cashfree({ mode: intent.sdkPayload.environment });
  const result = await instance.checkout({
    paymentSessionId: intent.sdkPayload.paymentSessionId,
    redirectTarget: "_modal",
  });

  if (result?.redirect) {
    return { outcome: "redirected" };
  }
  if (result?.paymentDetails) {
    return {
      outcome: "completed",
      message: result.paymentDetails.paymentMessage,
    };
  }
  if (result?.error) {
    const msg = result.error.message || "";
    const looksDismissed =
      /cancel|close|abort|dismiss/i.test(msg) ||
      result.error.code === "action_cancelled";
    return {
      outcome: looksDismissed ? "dismissed" : "error",
      message: msg || "Checkout was closed before payment completed.",
    };
  }
  return { outcome: "dismissed" };
}

/**
 * Verifies a Cashfree booking payment against the backend.
 * In sandbox or real UPI flows, Cashfree can remain PENDING for several seconds
 * after modal completion, so this polls gracefully when requested.
 */
export async function verifyBookingPayment(
  params: {
    bookingId: string;
    merchantTxnId: string;
    gatewayOrderId?: string;
  },
  options?: { maxAttempts?: number; intervalMs?: number; signal?: AbortSignal },
) {
  const maxAttempts = options?.maxAttempts ?? 12;
  const intervalMs = options?.intervalMs ?? 2500;
  let lastResult: z.infer<typeof verifyPaymentResult> | undefined;

  for (let i = 0; i < maxAttempts; i++) {
    if (options?.signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    lastResult = await api("payments/verify", verifyPaymentResult, {
      method: "POST",
      session: true,
      signal: options?.signal,
      body: params,
    });
    if (lastResult.status !== "PENDING") {
      clearPendingPayment(params.merchantTxnId);
      return lastResult;
    }
    if (i < maxAttempts - 1) {
      await new Promise((r) => setTimeout(r, intervalMs));
    }
  }
  return lastResult!;
}

/**
 * Verifies a Cashfree wallet top-up order against the backend, retrying while
 * Cashfree sandbox/UPI finishes settling the order.
 */
export async function verifyWalletTopupWithRetry(
  params: {
    merchantTxnId: string;
    gatewayOrderId: string;
  },
  options?: { maxAttempts?: number; intervalMs?: number; signal?: AbortSignal },
) {
  const maxAttempts = options?.maxAttempts ?? 14;
  const intervalMs = options?.intervalMs ?? 2500;
  const idempotencyKey = crypto.randomUUID();

  for (let i = 0; i < maxAttempts; i++) {
    if (options?.signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    try {
      const wallet = await api("users/wallet/topup/verify", walletSummary, {
        method: "POST",
        session: true,
        signal: options?.signal,
        key: idempotencyKey,
        body: params,
      });
      clearPendingPayment(params.merchantTxnId);
      return wallet;
    } catch (err) {
      const stillPending =
        err instanceof ApiError &&
        err.status === 400 &&
        /not confirmed/i.test(err.message);
      if (!stillPending || i === maxAttempts - 1) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, intervalMs));
    }
  }
  throw new Error("Wallet top-up verification timed out.");
}
