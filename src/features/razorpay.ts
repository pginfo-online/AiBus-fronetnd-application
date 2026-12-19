import type { z } from "zod";
import type { checkout } from "@/src/api/contracts";

const source = "https://checkout.razorpay.com/v1/checkout.js";
export type PaymentIntent = NonNullable<
  z.infer<typeof checkout>["paymentIntent"]
>;
export type PaymentReceipt = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};
export type PaymentFailure = {
  code?: string;
  description?: string;
  reason?: string;
};
type CheckoutOptions = PaymentIntent["sdkPayload"] & {
  handler: (receipt: PaymentReceipt) => void;
  modal: { ondismiss: () => void; confirm_close: boolean };
  theme?: { color?: string };
};
type RazorpayInstance = {
  open: () => void;
  on?: (event: string, cb: (payload: { error?: PaymentFailure }) => void) => void;
};
type Razorpay = new (settings: CheckoutOptions) => RazorpayInstance;
declare global {
  interface Window {
    Razorpay?: Razorpay;
  }
}
let load: Promise<void> | undefined;

export async function openCheckout(
  intent: PaymentIntent,
  handler: (receipt: PaymentReceipt) => void,
  dismiss: () => void,
  onFailed?: (failure: PaymentFailure) => void,
) {
  if (
    !/^rzp_(test|live)_[A-Za-z0-9]+$/.test(intent.sdkPayload.key) ||
    intent.sdkPayload.order_id !== intent.gatewayOrderId
  ) {
    throw new Error("Checkout requires a valid Razorpay order.");
  }
  if (!window.Razorpay) {
    load ??= new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      const timer = window.setTimeout(fail, 12_000);
      function fail() {
        clearTimeout(timer);
        script.remove();
        reject(new Error("Razorpay checkout could not load."));
      }
      script.src = source;
      script.async = true;
      script.onload = () => {
        clearTimeout(timer);
        resolve();
      };
      script.onerror = fail;
      document.head.appendChild(script);
    }).finally(() => {
      load = undefined;
    });
    await load;
  }
  if (!window.Razorpay) throw new Error("Razorpay checkout could not load.");
  const instance = new window.Razorpay({
    ...intent.sdkPayload,
    theme: { color: "#D84E55" },
    handler,
    modal: { ondismiss: dismiss, confirm_close: true },
  });
  if (onFailed && typeof instance.on === "function") {
    instance.on("payment.failed", (payload) => {
      onFailed(
        payload?.error ?? {
          description: "Payment was declined. You can retry with another method.",
        },
      );
    });
  }
  instance.open();
}
