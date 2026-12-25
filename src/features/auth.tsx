"use client";
import { useEffect, useRef, useState } from "react";
import {
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
  Smartphone,
  UserPlus,
} from "lucide-react";
import {
  api,
  ApiError,
  resetSessionRefreshState,
  setClientSessionActive,
} from "@/src/api/client";
import { otpSent, profile } from "@/src/api/contracts";
import { Problem } from "@/src/components/state";
import { useText } from "@/src/components/providers";

export const profileKey = ["session", "profile"] as const;

export function useProfile() {
  const query = useQuery({
    queryKey: profileKey,
    queryFn: ({ signal }) =>
      api("users/profile", profile, { signal, session: true }),
  });

  useEffect(() => {
    setClientSessionActive(Boolean(query.data));
  }, [query.data]);

  return query;
}

export function isSignedOut(error: unknown) {
  return error instanceof ApiError && error.status === 401;
}

export async function signOutUser(client: QueryClient) {
  try {
    await api("auth/logout", z.null(), { method: "POST", body: {} });
  } finally {
    if (typeof window !== "undefined") {
      for (const store of [window.sessionStorage, window.localStorage]) {
        try {
          for (let i = store.length - 1; i >= 0; i--) {
            const k = store.key(i);
            if (k && k.startsWith("aibus:contact:")) {
              store.removeItem(k);
            }
          }
        } catch {}
      }
    }
    resetSessionRefreshState();
    await client.resetQueries({ queryKey: ["session"] });
  }
}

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

const otpFormSchema = z.object({
  phone: z
    .string()
    .trim()
    .transform((val) => normalizePhone(val))
    .refine((val) => /^[6-9]\d{9}$/.test(val), {
      message: "Enter a valid 10-digit Indian mobile number.",
    }),
  otp: z.string().optional(),
});

const emailLoginSchema = z.object({
  email: z
    .email("Enter a valid email address.")
    .trim()
    .toLowerCase()
    .refine(
      (v) => !v.endsWith("@mobile.aibus.app"),
      "Sign in with Mobile OTP for phone-only accounts.",
    ),
  password: z.string().min(1, "Enter your password."),
});

const emailRegisterSchema = z.object({
  firstName: z
    .string()
    .trim()
    .min(2, "First name must be at least 2 characters."),
  lastName: z.string().trim().min(1, "Enter your last name."),
  email: z
    .email("Enter a valid email address.")
    .trim()
    .toLowerCase()
    .refine(
      (v) => !v.endsWith("@mobile.aibus.app"),
      "Use a personal email address.",
    ),
  phone: z
    .string()
    .trim()
    .transform((val) => (val ? normalizePhone(val) : ""))
    .refine(
      (val) => val === "" || /^[6-9]\d{9}$/.test(val),
      "Enter a valid 10-digit Indian mobile number.",
    ),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .regex(/[A-Z]/, "Include at least one uppercase letter.")
    .regex(/[a-z]/, "Include at least one lowercase letter.")
    .regex(/[0-9]/, "Include at least one number."),
});

function MobileOtpForm({
  onSuccess,
  titleId,
}: {
  onSuccess?: () => void;
  titleId: string;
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
  } = useForm<z.infer<typeof otpFormSchema>>({
    resolver: zodResolver(otpFormSchema),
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
      setClientSessionActive(true);
      await client.invalidateQueries({ queryKey: ["session"] });
      onSuccess?.();
    } catch (err) {
      if (
        err instanceof ApiError &&
        err.status === 429 &&
        err.retryAfterSeconds
      ) {
        setCooldown(err.retryAfterSeconds);
      }
      if (stage === "code" && err instanceof ApiError && err.status === 401) {
        setFieldError("otp", {
          message:
            err.message ||
            "The verification code is incorrect or expired. Check it or request a new one.",
        });
        setFocus("otp");
      } else {
        setError(err);
      }
    }
  });

  const submitRef = useRef(submit);
  useEffect(() => {
    submitRef.current = submit;
  });

  useEffect(() => {
    if (
      stage !== "code" ||
      typeof navigator === "undefined" ||
      !("credentials" in navigator)
    ) {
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
      .catch(() => {});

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
      if (
        err instanceof ApiError &&
        err.status === 429 &&
        err.retryAfterSeconds
      ) {
        setCooldown(err.retryAfterSeconds);
      }
      setError(err);
    }
  };

  return (
    <form
      className="stack"
      onSubmit={submit}
      noValidate
      aria-labelledby={titleId}
    >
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
              className="ab-otp-input"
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
                  setValue("otp", pasted, {
                    shouldDirty: true,
                    shouldValidate: true,
                  });
                  if (pasted.length === 6) {
                    requestAnimationFrame(() => void submitRef.current());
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
  );
}

function EmailAuthForm({ onSuccess }: { onSuccess?: () => void }) {
  const t = useText();
  const client = useQueryClient();
  const [subMode, setSubMode] = useState<"login" | "register">("login");
  const [showPwd, setShowPwd] = useState(false);
  const [error, setError] = useState<unknown>();

  const loginForm = useForm<z.infer<typeof emailLoginSchema>>({
    resolver: zodResolver(emailLoginSchema),
    defaultValues: { email: "", password: "" },
  });

  const registerForm = useForm<z.infer<typeof emailRegisterSchema>>({
    resolver: zodResolver(emailRegisterSchema),
    defaultValues: {
      firstName: "",
      lastName: "",
      email: "",
      phone: "",
      password: "",
    },
  });

  const onLogin = loginForm.handleSubmit(async (values) => {
    setError(undefined);
    try {
      await api("auth/login", z.null(), { method: "POST", body: values });
      setClientSessionActive(true);
      await client.invalidateQueries({ queryKey: ["session"] });
      onSuccess?.();
    } catch (err) {
      setError(err);
    }
  });

  const onRegister = registerForm.handleSubmit(async (values) => {
    setError(undefined);
    try {
      await api("auth/register", z.null(), {
        method: "POST",
        body: {
          firstName: values.firstName,
          lastName: values.lastName,
          email: values.email,
          password: values.password,
          ...(values.phone ? { phone: values.phone } : {}),
        },
      });
      setClientSessionActive(true);
      await client.invalidateQueries({ queryKey: ["session"] });
      onSuccess?.();
    } catch (err) {
      setError(err);
    }
  });

  return (
    <div className="stack">
      <div className="ab-auth-subtabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={subMode === "login"}
          className={
            subMode === "login" ? "ab-auth-subtab active" : "ab-auth-subtab"
          }
          onClick={() => {
            setSubMode("login");
            setError(undefined);
          }}
        >
          <Lock size={14} aria-hidden />
          {t("Sign in", "साइन इन")}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subMode === "register"}
          className={
            subMode === "register" ? "ab-auth-subtab active" : "ab-auth-subtab"
          }
          onClick={() => {
            setSubMode("register");
            setError(undefined);
          }}
        >
          <UserPlus size={14} aria-hidden />
          {t("Create account", "नया खाता बनाएं")}
        </button>
      </div>

      {subMode === "login" ? (
        <form className="stack" onSubmit={onLogin} noValidate>
          <label>
            {t("Email address", "ईमेल पता")}
            <input
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              aria-invalid={!!loginForm.formState.errors.email}
              {...loginForm.register("email")}
            />
            {loginForm.formState.errors.email && (
              <small role="alert" className="field-error">
                {loginForm.formState.errors.email.message}
              </small>
            )}
          </label>
          <label>
            {t("Password", "पासवर्ड")}
            <span className="ab-pwd-wrap">
              <input
                type={showPwd ? "text" : "password"}
                autoComplete="current-password"
                placeholder="Enter password"
                aria-invalid={!!loginForm.formState.errors.password}
                {...loginForm.register("password")}
              />
              <button
                type="button"
                className="ab-pwd-toggle"
                onClick={() => setShowPwd((v) => !v)}
                aria-label={showPwd ? "Hide password" : "Show password"}
              >
                {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </span>
            {loginForm.formState.errors.password && (
              <small role="alert" className="field-error">
                {loginForm.formState.errors.password.message}
              </small>
            )}
          </label>
          {Boolean(error) && <Problem error={error} />}
          <button
            type="submit"
            className="button primary pill-btn full-width"
            disabled={loginForm.formState.isSubmitting}
          >
            {loginForm.formState.isSubmitting
              ? t("Signing in…", "साइन इन हो रहा है…")
              : t("Sign in with email", "ईमेल से साइन इन करें")}
          </button>
        </form>
      ) : (
        <form className="stack" onSubmit={onRegister} noValidate>
          <div className="two-cols">
            <label>
              {t("First name", "पहला नाम")}
              <input
                autoComplete="given-name"
                placeholder="Asha"
                aria-invalid={!!registerForm.formState.errors.firstName}
                {...registerForm.register("firstName")}
              />
              {registerForm.formState.errors.firstName && (
                <small role="alert" className="field-error">
                  {registerForm.formState.errors.firstName.message}
                </small>
              )}
            </label>
            <label>
              {t("Last name", "अंतिम नाम")}
              <input
                autoComplete="family-name"
                placeholder="Rao"
                aria-invalid={!!registerForm.formState.errors.lastName}
                {...registerForm.register("lastName")}
              />
              {registerForm.formState.errors.lastName && (
                <small role="alert" className="field-error">
                  {registerForm.formState.errors.lastName.message}
                </small>
              )}
            </label>
          </div>
          <label>
            {t("Email address", "ईमेल पता")}
            <input
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              aria-invalid={!!registerForm.formState.errors.email}
              {...registerForm.register("email")}
            />
            {registerForm.formState.errors.email && (
              <small role="alert" className="field-error">
                {registerForm.formState.errors.email.message}
              </small>
            )}
          </label>
          <label>
            {t("Mobile number (for UPI/Wallet)", "मोबाइल नंबर")}
            <span className="phone-input">
              <span className="country-code">+91</span>
              <input
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                maxLength={14}
                placeholder="10-digit mobile"
                aria-invalid={!!registerForm.formState.errors.phone}
                {...registerForm.register("phone")}
              />
            </span>
            {registerForm.formState.errors.phone && (
              <small role="alert" className="field-error">
                {registerForm.formState.errors.phone.message}
              </small>
            )}
          </label>
          <label>
            {t("Password", "पासवर्ड")}
            <span className="ab-pwd-wrap">
              <input
                type={showPwd ? "text" : "password"}
                autoComplete="new-password"
                placeholder="Min 8 chars, upper, lower & number"
                aria-invalid={!!registerForm.formState.errors.password}
                {...registerForm.register("password")}
              />
              <button
                type="button"
                className="ab-pwd-toggle"
                onClick={() => setShowPwd((v) => !v)}
                aria-label={showPwd ? "Hide password" : "Show password"}
              >
                {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </span>
            {registerForm.formState.errors.password && (
              <small role="alert" className="field-error">
                {registerForm.formState.errors.password.message}
              </small>
            )}
          </label>
          {Boolean(error) && <Problem error={error} />}
          <button
            type="submit"
            className="button primary pill-btn full-width"
            disabled={registerForm.formState.isSubmitting}
          >
            {registerForm.formState.isSubmitting
              ? t("Creating account…", "खाता बन रहा है…")
              : t("Create AiBus account", "AiBus खाता बनाएं")}
          </button>
        </form>
      )}
    </div>
  );
}

export function SignIn({
  compact = false,
  onSuccess,
}: {
  compact?: boolean;
  onSuccess?: () => void;
}) {
  const t = useText();
  const [method, setMethod] = useState<"otp" | "email">("otp");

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

      <div
        className="ab-auth-method-switch"
        role="tablist"
        aria-label={t("Sign in method", "साइन इन विकल्प")}
      >
        <button
          type="button"
          role="tab"
          aria-selected={method === "otp"}
          className={
            method === "otp" ? "ab-method-pill active" : "ab-method-pill"
          }
          onClick={() => setMethod("otp")}
        >
          <Smartphone size={15} aria-hidden />
          {t("Mobile OTP", "मोबाइल OTP")}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={method === "email"}
          className={
            method === "email" ? "ab-method-pill active" : "ab-method-pill"
          }
          onClick={() => setMethod("email")}
        >
          <Mail size={15} aria-hidden />
          {t("Email & Password", "ईमेल और पासवर्ड")}
        </button>
      </div>

      {method === "otp" ? (
        <MobileOtpForm onSuccess={onSuccess} titleId="signin-title" />
      ) : (
        <EmailAuthForm onSuccess={onSuccess} />
      )}

      <p className="rb-legal-note">
        <ShieldCheck size={14} aria-hidden />
        <span>
          {t(
            "Secured via HttpOnly encrypted session cookies.",
            "HttpOnly एन्क्रिप्टेड सेशन कुकीज़ द्वारा सुरक्षित।",
          )}
        </span>
      </p>
    </section>
  );
}
