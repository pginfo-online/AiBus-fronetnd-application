import type { z } from "zod";
import { api, ApiError } from "@/src/api/client";
import {
  dynamicQrResponse,
  verifyPaymentResult,
  walletSummary,
  type cashfreePaymentIntent,
  type walletTopupIntent,
} from "@/src/api/contracts";

const CASHFREE_SDK_SRC = "https://sdk.cashfree.com/js/v3/cashfree.js";
const PENDING_PREFIX = "aibus:pending-pay:";
const LAST_PENDING_KEY = "aibus:pending-pay:latest";
const PENDING_TTL_MS = 2 * 60 * 60 * 1000;

export class CashfreeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CashfreeError";
  }
}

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
  error?: { message?: string; code?: string; type?: string };
  redirect?: boolean;
  paymentDetails?: { paymentMessage?: string };
};

export type CashfreeUpiQrComponent = {
  mount: (selectorOrElement: string | HTMLElement) => void;
  unmount?: () => void;
  destroy?: () => void;
  isComplete?: () => boolean;
  on?: (event: "ready" | "loaderror" | "change", cb: (ev?: unknown) => void) => void;
};

type CashfreeSdkInstance = {
  checkout: (options: {
    paymentSessionId: string;
    redirectTarget?: "_modal" | "_self" | "_blank" | "_top" | HTMLElement;
  }) => Promise<CashfreeCheckoutResult>;
  create?: (
    component: "upiQr",
    options?: { values?: { size?: string } },
  ) => CashfreeUpiQrComponent;
  pay?: (options: {
    paymentMethod: CashfreeUpiQrComponent;
    paymentSessionId: string;
    returnUrl?: string;
    savePaymentInstrument?: boolean;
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
let cachedFactory: CashfreeFactory | undefined;
const sdkInstances = new Map<"sandbox" | "production", CashfreeSdkInstance>();

export function cleanupCashfreeOverlays() {
  if (typeof document === "undefined") return;
  const selectors = [
    "#cashfree-modal-iframe",
    ".cashfree-modal-container",
    "[id^='loaderfull-global']",
    "iframe[id^='cashfree-modal']",
  ];
  for (const selector of selectors) {
    document.querySelectorAll(selector).forEach((el) => {
      try {
        el.remove();
      } catch {}
    });
  }
  try {
    if (document.documentElement.style.overflow === "hidden") {
      document.documentElement.style.overflow = "";
    }
    if (document.body?.style?.overflow === "hidden") {
      document.body.style.overflow = "";
    }
  } catch {}
}

export function resolveHostedCheckoutUrl(
  paymentUrl?: string | null,
): string | undefined {
  if (!paymentUrl) return undefined;
  const normalized = paymentUrl.trim();
  if (!normalized) return undefined;
  if (normalized.startsWith("/api/v1/")) {
    return "/api/aibus/" + normalized.slice("/api/v1/".length);
  }
  if (normalized.startsWith("/api/aibus/")) {
    return normalized;
  }
  return undefined;
}

function getStores(): Storage[] {
  if (typeof window === "undefined") return [];
  const stores: Storage[] = [];
  try {
    stores.push(window.sessionStorage);
  } catch {}
  try {
    stores.push(window.localStorage);
  } catch {}
  return stores;
}

function isFreshPending(
  parsed: unknown,
  orderId?: string | null,
): parsed is PendingPaymentContext {
  if (!parsed || typeof parsed !== "object") return false;
  const ctx = parsed as PendingPaymentContext;
  if (
    (ctx.kind !== "booking" && ctx.kind !== "wallet") ||
    typeof ctx.merchantTxnId !== "string" ||
    typeof ctx.gatewayOrderId !== "string" ||
    typeof ctx.createdAt !== "number"
  ) {
    return false;
  }
  if (Date.now() - ctx.createdAt > PENDING_TTL_MS) return false;
  if (
    orderId &&
    ctx.merchantTxnId !== orderId &&
    ctx.gatewayOrderId !== orderId
  ) {
    return false;
  }
  return true;
}

export function savePendingPayment(ctx: PendingPaymentContext) {
  const serialized = JSON.stringify(ctx);
  for (const store of getStores()) {
    try {
      store.setItem(PENDING_PREFIX + ctx.merchantTxnId, serialized);
      store.setItem(LAST_PENDING_KEY, serialized);
    } catch {}
  }
}

export function readPendingPayment(
  orderId?: string | null,
): PendingPaymentContext | null {
  for (const store of getStores()) {
    try {
      const raw = orderId
        ? store.getItem(PENDING_PREFIX + orderId) ||
          store.getItem(LAST_PENDING_KEY)
        : store.getItem(LAST_PENDING_KEY);
      if (!raw) continue;
      const parsed: unknown = JSON.parse(raw);
      if (isFreshPending(parsed, orderId)) return parsed;
    } catch {}
  }
  return null;
}

export function listRecentPendingPayments(): PendingPaymentContext[] {
  const byTxn = new Map<string, PendingPaymentContext>();
  for (const store of getStores()) {
    try {
      for (let i = 0; i < store.length; i++) {
        const key = store.key(i);
        if (!key || !key.startsWith(PENDING_PREFIX)) continue;
        const raw = store.getItem(key);
        if (!raw) continue;
        const parsed: unknown = JSON.parse(raw);
        if (isFreshPending(parsed)) {
          byTxn.set(parsed.merchantTxnId, parsed);
        }
      }
    } catch {}
  }
  return [...byTxn.values()].sort((a, b) => b.createdAt - a.createdAt);
}

export function clearPendingPayment(orderId?: string | null) {
  for (const store of getStores()) {
    try {
      if (orderId) {
        store.removeItem(PENDING_PREFIX + orderId);
      }
      const last = store.getItem(LAST_PENDING_KEY);
      if (last) {
        const parsed = JSON.parse(last) as PendingPaymentContext;
        if (
          !orderId ||
          parsed.merchantTxnId === orderId ||
          parsed.gatewayOrderId === orderId
        ) {
          store.removeItem(LAST_PENDING_KEY);
        }
      }
    } catch {}
  }
}

async function ensureCashfreeSdk(): Promise<CashfreeFactory> {
  if (window.Cashfree) return window.Cashfree;
  sdkLoadPromise ??= new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src^="${CASHFREE_SDK_SRC}"]`,
    );
    if (existing && existing.dataset.cfFailed === "1") {
      existing.remove();
    } else if (existing) {
      const waitTimer = window.setTimeout(() => {
        if (window.Cashfree) {
          resolve();
        } else {
          existing.dataset.cfFailed = "1";
          existing.remove();
          reject(
            new CashfreeError(
              "Cashfree checkout SDK timed out. Check your network and try again.",
            ),
          );
        }
      }, 15_000);
      existing.addEventListener(
        "load",
        () => {
          clearTimeout(waitTimer);
          resolve();
        },
        { once: true },
      );
      existing.addEventListener(
        "error",
        () => {
          clearTimeout(waitTimer);
          existing.dataset.cfFailed = "1";
          existing.remove();
          reject(
            new CashfreeError(
              "Cashfree checkout SDK could not load. Check your network and try again.",
            ),
          );
        },
        { once: true },
      );
      return;
    }

    const script = document.createElement("script");
    const timer = window.setTimeout(fail, 15_000);
    function fail() {
      clearTimeout(timer);
      script.dataset.cfFailed = "1";
      script.remove();
      reject(
        new CashfreeError(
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
    throw new CashfreeError("Cashfree checkout SDK is unavailable.");
  }
  return window.Cashfree;
}

export function preloadCashfreeSdk() {
  if (typeof window === "undefined") return;
  void ensureCashfreeSdk().catch(() => {});
}

function getCashfreeInstance(
  Cashfree: CashfreeFactory,
  mode: "sandbox" | "production",
): CashfreeSdkInstance {
  if (cachedFactory !== Cashfree) {
    cachedFactory = Cashfree;
    sdkInstances.clear();
  }
  const existing = sdkInstances.get(mode);
  if (existing) return existing;
  const created = Cashfree({ mode });
  sdkInstances.set(mode, created);
  return created;
}

export async function openCashfreeCheckout(
  intent: CashfreeIntent,
  context: Omit<
    PendingPaymentContext,
    "merchantTxnId" | "gatewayOrderId" | "amount" | "createdAt"
  >,
  options?: { redirectTarget?: "_modal" | "_self" },
): Promise<{
  outcome: "completed" | "redirected" | "dismissed" | "error";
  message?: string;
}> {
  if (
    intent.gateway !== "CASHFREE" ||
    !intent.sdkPayload?.paymentSessionId ||
    (intent.sdkPayload.environment !== "sandbox" &&
      intent.sdkPayload.environment !== "production")
  ) {
    throw new CashfreeError("Invalid Cashfree payment session payload.");
  }

  savePendingPayment({
    ...context,
    merchantTxnId: intent.merchantTxnId,
    gatewayOrderId: intent.gatewayOrderId,
    amount: intent.amount,
    createdAt: Date.now(),
  });

  cleanupCashfreeOverlays();
  const Cashfree = await ensureCashfreeSdk();
  const preferredTarget = options?.redirectTarget ?? "_modal";
  let result: CashfreeCheckoutResult;
  try {
    const instance = getCashfreeInstance(
      Cashfree,
      intent.sdkPayload.environment,
    );
    result = await instance.checkout({
      paymentSessionId: intent.sdkPayload.paymentSessionId,
      redirectTarget: preferredTarget,
    });

    if (
      preferredTarget === "_modal" &&
      (result?.error?.type === "atom_load_error" ||
        result?.error?.code === "atom_load_error")
    ) {
      cleanupCashfreeOverlays();
      result = await instance.checkout({
        paymentSessionId: intent.sdkPayload.paymentSessionId,
        redirectTarget: "_self",
      });
    }
  } catch (err) {
    cleanupCashfreeOverlays();
    if (preferredTarget === "_modal") {
      try {
        const instance = getCashfreeInstance(
          Cashfree,
          intent.sdkPayload.environment,
        );
        result = await instance.checkout({
          paymentSessionId: intent.sdkPayload.paymentSessionId,
          redirectTarget: "_self",
        });
        if (result?.redirect) {
          return { outcome: "redirected" };
        }
      } catch {
        // Surface original failure below
      }
    }
    throw new CashfreeError(
      err instanceof Error && err.message
        ? err.message
        : "Cashfree checkout could not be initialized.",
    );
  }

  if (result?.redirect) {
    return { outcome: "redirected" };
  }
  cleanupCashfreeOverlays();
  if (result?.paymentDetails) {
    return {
      outcome: "completed",
      message: result.paymentDetails.paymentMessage,
    };
  }
  if (result?.error) {
    const msg = result.error.message || "";
    const code = result.error.code || "";
    const type = result.error.type || "";
    const looksDismissed =
      type === "user_dropped_error" ||
      code === "payment_aborted" ||
      code === "action_cancelled" ||
      /cancel|close|abort|dismiss/i.test(msg);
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
  let lastError: unknown;

  for (let i = 0; i < maxAttempts; i++) {
    if (options?.signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    try {
      lastResult = await api("payments/verify", verifyPaymentResult, {
        method: "POST",
        session: true,
        signal: options?.signal,
        body: params,
      });
      lastError = undefined;
      if (lastResult.status !== "PENDING") {
        clearPendingPayment(params.merchantTxnId);
        return lastResult;
      }
    } catch (err) {
      if (options?.signal?.aborted) {
        throw err;
      }
      const transient = err instanceof ApiError && err.retryable;
      if (!transient || i === maxAttempts - 1) {
        if (lastResult) return lastResult;
        throw err;
      }
      lastError = err;
    }
    if (i < maxAttempts - 1) {
      await new Promise((r) => setTimeout(r, intervalMs));
    }
  }
  if (lastResult) return lastResult;
  throw lastError ?? new CashfreeError("Payment verification timed out.");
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
        (err.retryable ||
          (err.status === 400 && /not confirmed/i.test(err.message)));
      if (!stillPending || i === maxAttempts - 1) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, intervalMs));
    }
  }
  throw new CashfreeError("Wallet top-up verification timed out.");
}

export function detectCashfreeClientHints(): {
  clientDevice: "desktop" | "mobile";
  clientOs?: string;
  clientBrowser?: string;
} {
  if (typeof navigator === "undefined") {
    return { clientDevice: "desktop" };
  }
  const ua = navigator.userAgent || "";
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  let clientOs: string | undefined;
  if (/Android/i.test(ua)) clientOs = "Android";
  else if (/iPhone|iPad|iPod/i.test(ua)) clientOs = "iOS";
  else if (/Mac OS X|Macintosh/i.test(ua)) clientOs = "macOS";
  else if (/Windows/i.test(ua)) clientOs = "Windows";
  else if (/Linux/i.test(ua)) clientOs = "Linux";

  let clientBrowser: string | undefined;
  if (/Edg\//i.test(ua)) clientBrowser = "Edge";
  else if (/Chrome\//i.test(ua)) clientBrowser = "Chrome";
  else if (/Firefox\//i.test(ua)) clientBrowser = "Firefox";
  else if (/Safari\//i.test(ua)) clientBrowser = "Safari";

  return {
    clientDevice: isMobile ? "mobile" : "desktop",
    clientOs,
    clientBrowser,
  };
}

export async function requestDynamicUpiQr(params: {
  kind: "booking" | "wallet";
  bookingId?: string;
  merchantTxnId?: string;
  gatewayOrderId?: string;
}): Promise<z.infer<typeof dynamicQrResponse>> {
  const hints = detectCashfreeClientHints();
  const qr = await api("payments/qr", dynamicQrResponse, {
    method: "POST",
    session: true,
    body: {
      ...params,
      ...hints,
    },
  });
  savePendingPayment({
    kind: qr.kind,
    bookingId: qr.bookingId ?? params.bookingId,
    merchantTxnId: qr.merchantTxnId,
    gatewayOrderId: qr.gatewayOrderId,
    amount: qr.amount,
    createdAt: Date.now(),
  });
  return qr;
}
