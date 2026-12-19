"use client";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ShieldCheck, Smartphone } from "lucide-react";
import { api, ApiError } from "@/src/api/client";
import { otpSent, profile } from "@/src/api/contracts";
import { Problem } from "@/src/components/state";
import { useText } from "@/src/components/providers";

export const profileKey = ["session", "profile"] as const;

export function useProfile() {
  return useQuery({
    queryKey: profileKey,
    queryFn: ({ signal }) =>
      api("users/profile", profile, { signal, session: true }),
  });
}

export function isSignedOut(error: unknown) {
  return error instanceof ApiError && error.status === 401;
}

const phoneSchema = z.object({
  phone: z
    .string()
    .trim()
    .transform((val) => normalizePhone(val))
    .refine((val) => /^[6-9]\d{9}$/.test(val), {
      message: "Enter a valid 10-digit Indian mobile number.",
    }),
  otp: z.string().optional(),
});

export function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length > 10 && digits.startsWith("91")) {
    return digits.slice(-10);
  }
  if (digits.length === 11 && digits.startsWith("0")) {
    return digits.slice(1);
  }
  return digits.slice(0, 10);
}

export function SignIn({
  compact = false,
  onSuccess,
}: {
  compact?: boolean;
  onSuccess?: () => void;
}) {
  const t = useText();
  const client = useQueryClient();
  const [stage, setStage] = useState<"phone" | "code">("phone");
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState<unknown>();

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(id);
  }, [cooldown]);

  const {
    register,
    handleSubmit,
    setError: setFieldError,
    setValue,
    setFocus,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof phoneSchema>>({
    resolver: zodResolver(phoneSchema),
    defaultValues: { phone: "", otp: "" },
  });

  const submit = handleSubmit(async ({ phone, otp }) => {
    setError(undefined);
    try {
      if (stage === "phone") {
        const sent = await api("auth/otp/send", otpSent, {
          method: "POST",
          body: { phone },
        });
        setStage("code");
        setCooldown(sent.resendCooldownSeconds ?? 30);
        return;
      }
      const cleanOtp = (otp ?? "").replace(/\D/g, "");
      if (!/^\d{4,6}$/.test(cleanOtp)) {
        setFieldError("otp", { message: "Enter the 4- to 6-digit code." });
        setFocus("otp");
        return;
      }
      await api("auth/otp/verify", z.null(), {
        method: "POST",
        body: { phone, otp: cleanOtp },
      });
      await client.invalidateQueries({ queryKey: ["session"] });
      onSuccess?.();
    } catch (error) {
      if (error instanceof ApiError && error.status === 429 && error.retryAfterSeconds) {
        setCooldown(error.retryAfterSeconds);
      }
      if (
        stage === "code" &&
        error instanceof ApiError &&
        error.status === 401
      ) {
        setFieldError("otp", {
          message:
            "The verification code is incorrect or expired. Check it or request a new one.",
        });
        setFocus("otp");
      } else setError(error);
    }
  });

  const submitRef = useRef(submit);
  useEffect(() => {
    submitRef.current = submit;
  });

  useEffect(() => {
    if (stage !== "code" || typeof navigator === "undefined" || !("credentials" in navigator)) {
      return;
    }
    const controller = new AbortController();
    const getOtp = navigator.credentials.get as (
      options: CredentialRequestOptions & { otp?: { transport: string[] } },
    ) => Promise<(Credential & { code?: string }) | null>;

    getOtp
      .call(navigator.credentials, {
        otp: { transport: ["sms"] },
        signal: controller.signal,
      })
      .then((cred) => {
        const code = cred?.code?.replace(/\D/g, "").slice(0, 6);
        if (code && code.length >= 4) {
          setValue("otp", code, { shouldDirty: true, shouldValidate: true });
          void submitRef.current();
        }
      })
      .catch(() => {
        // WebOTP aborted or unsupported in current browser
      });

    return () => controller.abort();
  }, [stage, setValue]);

  const resend = async () => {
    if (cooldown > 0 || isSubmitting) return;
    setError(undefined);
    try {
      const sent = await api("auth/otp/send", otpSent, {
        method: "POST",
        body: { phone: normalizePhone(getValues("phone")) },
      });
      setCooldown(sent.resendCooldownSeconds ?? 30);
    } catch (err) {
      if (err instanceof ApiError && err.status === 429 && err.retryAfterSeconds) {
        setCooldown(err.retryAfterSeconds);
      }
      setError(err);
    }
  };

  return (
    <section
      className={compact ? "stack" : "panel padded auth-card stack"}
      aria-labelledby="signin-title"
    >
      {!compact && (
        <div className="rb-auth-badge">
          <span className="tile-icon">
            <Smartphone aria-hidden />
          </span>
          <div>
            <span className="rb-eyebrow">
              {t("Login to get exciting offers", "शानदार ऑफ़र के लिए लॉग इन करें")}
            </span>
            <h2 id="signin-title">
              {t("Sign in to AiBus", "AiBus में साइन इन करें")}
            </h2>
          </div>
        </div>
      )}
      {compact && (
        <h2 id="signin-title" className="rb-modal-title">
          {t("Sign in to AiBus", "AiBus में साइन इन करें")}
        </h2>
      )}
      <p className="muted">
        {stage === "phone"
          ? t(
              "What’s your mobile number? Sign in to manage bookings, wallet cash, and saved passengers.",
              "अपनी बुकिंग, वॉलेट और सहेजे गए यात्रियों के लिए मोबाइल नंबर दर्ज करें।",
            )
          : t(
              "Enter the verification code sent to your mobile number.",
              "अपने मोबाइल नंबर पर भेजा गया सत्यापन कोड दर्ज करें।",
            )}
      </p>
      <form className="stack" onSubmit={submit} noValidate>
        <label>
          {t("Mobile number", "मोबाइल नंबर")}
          <span className="phone-input">
            <span className="country-code">+91 (IND)</span>
            <input
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              pattern="[0-9]*"
              maxLength={14}
              enterKeyHint={stage === "phone" ? "send" : "done"}
              placeholder="10-digit mobile number"
              readOnly={stage === "code"}
              aria-invalid={!!errors.phone}
              {...register("phone", {
                onChange: (e) => {
                  const normalized = normalizePhone(e.target.value);
                  if (normalized !== e.target.value) {
                    setValue("phone", normalized, { shouldDirty: true });
                  }
                },
              })}
            />
          </span>
        </label>
        {errors.phone && (
          <small role="alert" className="field-error">
            {errors.phone.message}
          </small>
        )}
        {stage === "code" && (
          <>
            <label>
              {t("Verification code", "सत्यापन कोड")}
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]*"
                maxLength={6}
                enterKeyHint="done"
                placeholder="Enter 6-digit OTP"
                autoFocus
                aria-invalid={!!errors.otp}
                {...register("otp", {
                  onChange: (e) => {
                    const clean = e.target.value.replace(/\D/g, "").slice(0, 6);
                    if (clean !== e.target.value) {
                      setValue("otp", clean, { shouldDirty: true });
                    }
                  },
                })}
                onPaste={(e) => {
                  const pasted = e.clipboardData
                    .getData("text")
                    .replace(/\D/g, "")
                    .slice(0, 6);
                  if (pasted.length >= 4) {
                    e.preventDefault();
                    setValue("otp", pasted, { shouldDirty: true, shouldValidate: true });
                    if (pasted.length === 6) {
                      void submit();
                    }
                  }
                }}
              />
            </label>
            {errors.otp && (
              <small role="alert" className="field-error">
                {errors.otp.message}
              </small>
            )}
          </>
        )}
        {Boolean(error) && <Problem error={error} />}
        <button
          type="submit"
          className="button primary pill-btn full-width"
          disabled={isSubmitting}
        >
          {isSubmitting
            ? t("Please wait…", "कृपया प्रतीक्षा करें…")
            : stage === "phone"
              ? t("Send code", "कोड भेजें")
              : t("Verify and sign in", "सत्यापित करें और साइन इन करें")}
        </button>
        {stage === "code" && (
          <div className="rb-auth-actions">
            <button
              type="button"
              className="text-button"
              disabled={isSubmitting || cooldown > 0}
              onClick={resend}
            >
              {cooldown > 0
                ? t(`Resend in ${cooldown}s`, `${cooldown} सेकंड में फिर भेजें`)
                : t("Resend code", "कोड फिर से भेजें")}
            </button>
            <button
              type="button"
              className="text-button"
              disabled={isSubmitting}
              onClick={() => {
                setStage("phone");
                setCooldown(0);
                setValue("otp", "");
                setError(undefined);
                setFocus("phone");
              }}
            >
              {t("Change number", "नंबर बदलें")}
            </button>
          </div>
        )}
      </form>
      <p className="rb-legal-note">
        <ShieldCheck size={14} aria-hidden />
        <span>
          {t(
            "Secured via encrypted OTP verification. Your session stays safe.",
            "एन्क्रिप्टेड OTP सत्यापन द्वारा सुरक्षित।",
          )}
        </span>
      </p>
    </section>
  );
}
