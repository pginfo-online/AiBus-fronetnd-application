"use client";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  ChevronRight,
  CircleHelp,
  FileText,
  Headphones,
  Languages,
  LogOut,
  Moon,
  Percent,
  Plus,
  QrCode,
  Search,
  ShieldCheck,
  Sun,
  Ticket,
  Trash2,
  UserRound,
  UsersRound,
  Wallet,
} from "lucide-react";
import { api, ApiError } from "@/src/api/client";
import {
  passenger,
  profile,
  supportTicket,
  supportTicketDetail,
  walletSummary,
  walletTopupIntent,
} from "@/src/api/contracts";
import { AccountSkeleton, Problem, Skeleton } from "@/src/components/state";
import { usePreferences, useText, useToast } from "@/src/components/providers";
import { isSignedOut, SignIn, signOutUser, useProfile } from "./auth";
import {
  clearPendingPayment,
  openCashfreeCheckout,
  preloadCashfreeSdk,
  readPendingPayment,
  requestDynamicUpiQr,
  verifyWalletTopupWithRetry,
  type PendingPaymentContext,
} from "./cashfree";
import { UpiQrPaymentModal, type UpiQrTarget } from "./upi-qr-modal";
import { usePassengers } from "./checkout-form";
import { fare, INDIAN_STATES } from "./journey";

const profileForm = z.object({
  firstName: z.string().trim().min(1, "Enter your first name.").max(100),
  lastName: z.string().trim().max(100),
  contactEmail: z.union([z.email("Enter a valid email."), z.literal("")]),
  personalPhone: z.union([
    z
      .string()
      .trim()
      .regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit mobile."),
    z.literal(""),
  ]),
  gender: z.enum(["M", "F", "O", ""]).optional(),
  dateOfBirth: z.union([
    z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format."),
    z.literal(""),
  ]),
  state: z.string().optional(),
});

function AccountUtilitiesPanel() {
  const t = useText();
  const { language, dark, womenOnly, setLanguage, setDark, setWomenOnly } =
    usePreferences();

  const links = [
    {
      href: "/offers",
      label: t("Offers & Coupons", "ऑफ़र और कूपन"),
      Icon: Percent,
    },
    {
      href: "/manage",
      label: t("Track / Print / Cancel Ticket", "टिकट ट्रैक / प्रिंट / रद्द"),
      Icon: Search,
    },
    {
      href: "/cancellation-policy",
      label: t("Cancellation Policy", "रद्दीकरण नीति"),
      Icon: FileText,
    },
    {
      href: "/help",
      label: t("Help & Support", "सहायता केंद्र"),
      Icon: CircleHelp,
    },
  ];

  return (
    <section className="panel padded stack">
      <h2>{t("Quick tools & preferences", "त्वरित टूल्स और प्राथमिकताएं")}</h2>
      <div className="ab-account-tools-grid">
        {links.map(({ href, label, Icon }) => (
          <Link key={href} href={href} className="ab-account-tool-card">
            <span className="tile-icon" aria-hidden>
              <Icon size={18} />
            </span>
            <span>{label}</span>
            <ChevronRight size={16} className="muted" aria-hidden />
          </Link>
        ))}
      </div>
      <div className="ab-account-prefs-row">
        <button
          type="button"
          className="button secondary pill-btn"
          onClick={() => setLanguage(language === "en" ? "hi" : "en")}
        >
          <Languages size={16} aria-hidden />
          {language === "en" ? "Switch to हिंदी" : "Switch to English"}
        </button>
        <button
          type="button"
          className="button secondary pill-btn"
          onClick={() => setDark(!dark)}
        >
          {dark ? (
            <Sun size={16} aria-hidden />
          ) : (
            <Moon size={16} aria-hidden />
          )}
          {dark ? t("Light theme", "लाइट थीम") : t("Dark theme", "डार्क थीम")}
        </button>
        <label className="ab-inline-switch">
          <input
            type="checkbox"
            checked={womenOnly}
            onChange={(e) => setWomenOnly(e.target.checked)}
          />
          <span>{t("Booking for women", "महिलाओं के लिए बुकिंग")}</span>
        </label>
      </div>
    </section>
  );
}

function ProfileEditor({ account }: { account: z.infer<typeof profile> }) {
  const t = useText();
  const client = useQueryClient();
  const [error, setError] = useState<unknown>();
  const [saved, setSaved] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    setError: setField,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<z.infer<typeof profileForm>>({
    resolver: zodResolver(profileForm),
    defaultValues: {
      firstName: account.firstName ?? "",
      lastName: account.lastName ?? "",
      contactEmail: account.contactEmail ?? "",
      personalPhone: account.personalPhone ?? "",
      gender: account.gender ?? "",
      dateOfBirth: account.dateOfBirth ? account.dateOfBirth.slice(0, 10) : "",
      state: account.state ?? "",
    },
  });

  return (
    <form
      className="panel padded stack"
      noValidate
      onSubmit={handleSubmit(async (values) => {
        setError(undefined);
        setSaved(false);
        try {
          await api("users/profile", profile, {
            method: "PATCH",
            session: true,
            body: {
              firstName: values.firstName,
              lastName: values.lastName,
              contactEmail: values.contactEmail || null,
              personalPhone: values.personalPhone || null,
              gender: values.gender || null,
              dateOfBirth: values.dateOfBirth || null,
              state: values.state || null,
            },
          });
          await client.invalidateQueries({ queryKey: ["session", "profile"] });
          reset(values);
          setSaved(true);
        } catch (err) {
          if (err instanceof ApiError) {
            for (const field of err.fields) {
              if (
                field === "firstName" ||
                field === "lastName" ||
                field === "contactEmail" ||
                field === "personalPhone" ||
                field === "dateOfBirth"
              ) {
                setField(field, { message: "Check this field." });
              }
            }
          }
          setError(err);
        }
      })}
    >
      <h2>{t("Personal information", "व्यक्तिगत जानकारी")}</h2>
      <p className="muted">
        {t("Verified mobile:", "सत्यापित मोबाइल:")}{" "}
        <strong>{account.phone ?? "—"}</strong>
        {account.email && !account.email.endsWith("@mobile.aibus.app") && (
          <>
            {" · "}
            {t("Email:", "ईमेल:")} <strong>{account.email}</strong>
          </>
        )}
      </p>
      <div className="two-cols">
        <label>
          {t("First name", "पहला नाम")}
          <input
            autoComplete="given-name"
            {...register("firstName")}
            aria-invalid={!!errors.firstName}
          />
          {errors.firstName && (
            <small className="field-error" role="alert">
              {errors.firstName.message}
            </small>
          )}
        </label>
        <label>
          {t("Last name", "अंतिम नाम")}
          <input autoComplete="family-name" {...register("lastName")} />
        </label>
      </div>
      <div className="two-cols">
        <label>
          {t("Contact email", "संपर्क ईमेल")}
          <input
            type="email"
            autoComplete="email"
            {...register("contactEmail")}
            aria-invalid={!!errors.contactEmail}
          />
          {errors.contactEmail && (
            <small className="field-error" role="alert">
              {errors.contactEmail.message}
            </small>
          )}
        </label>
        <label>
          {t("Alternate mobile", "वैकल्पिक मोबाइल")}
          <input
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            maxLength={14}
            placeholder="10-digit mobile"
            {...register("personalPhone")}
            aria-invalid={!!errors.personalPhone}
          />
          {errors.personalPhone && (
            <small className="field-error" role="alert">
              {errors.personalPhone.message}
            </small>
          )}
        </label>
      </div>
      <div className="three-cols">
        <label>
          {t("Date of birth", "जन्म तिथि")}
          <input type="date" {...register("dateOfBirth")} />
          {errors.dateOfBirth && (
            <small className="field-error" role="alert">
              {errors.dateOfBirth.message}
            </small>
          )}
        </label>
        <label>
          {t("Gender", "लिंग")}
          <select {...register("gender")}>
            <option value="">{t("Prefer not to say", "चुनें")}</option>
            <option value="M">Male</option>
            <option value="F">Female</option>
            <option value="O">Other</option>
          </select>
        </label>
        <label>
          {t("State of residence", "निवास राज्य")}
          <select {...register("state")}>
            <option value="">{t("Select state", "राज्य चुनें")}</option>
            {INDIAN_STATES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </label>
      </div>
      {Boolean(error) && <Problem error={error} />}
      {saved && (
        <p className="notice" role="status">
          {t("Profile saved.", "प्रोफ़ाइल सहेजा गया।")}
        </p>
      )}
      <div>
        <button
          className="button primary pill-btn"
          type="submit"
          disabled={!isDirty || isSubmitting}
        >
          {isSubmitting
            ? t("Saving…", "सहेज रहे हैं…")
            : t("Save changes", "बदलाव सहेजें")}
        </button>
      </div>
    </form>
  );
}

const passengerForm = z
  .object({
    name: z.string().trim().min(2, "Enter the passenger’s full name.").max(100),
    gender: z.enum(["M", "F"]),
    birthOrAge: z.enum(["age", "dob"]),
    age: z.union([z.number().int().min(1).max(120), z.nan()]).optional(),
    dateOfBirth: z.string().optional(),
    mobile: z.union([
      z
        .string()
        .trim()
        .regex(/^[6-9]\d{9}$/),
      z.literal(""),
    ]),
  })
  .superRefine((values, ctx) => {
    if (values.birthOrAge === "age" && !Number.isInteger(values.age))
      ctx.addIssue({
        code: "custom",
        path: ["age"],
        message: "Enter an age between 1 and 120.",
      });
    if (
      values.birthOrAge === "dob" &&
      !/^\d{4}-\d{2}-\d{2}$/.test(values.dateOfBirth ?? "")
    )
      ctx.addIssue({
        code: "custom",
        path: ["dateOfBirth"],
        message: "Select a valid date of birth.",
      });
  });

function PassengerEditor({
  existing,
  done,
}: {
  existing?: z.infer<typeof passenger>;
  done: () => void;
}) {
  const t = useText();
  const client = useQueryClient();
  const [error, setError] = useState<unknown>();
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const {
    control,
    register,
    handleSubmit,
    setError: setField,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof passengerForm>>({
    resolver: zodResolver(passengerForm),
    defaultValues: {
      name: existing?.name ?? "",
      gender: existing?.gender === "F" ? "F" : "M",
      birthOrAge: existing?.dateOfBirth ? "dob" : "age",
      age: existing?.age ?? undefined,
      dateOfBirth: existing?.dateOfBirth?.slice(0, 10) ?? "",
      mobile: existing?.mobile ?? "",
    },
  });
  const mode = useWatch({ control, name: "birthOrAge" });

  return (
    <form
      className="panel padded stack"
      noValidate
      onSubmit={handleSubmit(async (values) => {
        setError(undefined);
        const body = {
          name: values.name,
          gender: values.gender,
          mobile: values.mobile || null,
          age: values.birthOrAge === "age" ? values.age : null,
          dateOfBirth: values.birthOrAge === "dob" ? values.dateOfBirth : null,
        };
        try {
          if (existing) {
            await api("users/passengers/" + existing.id, passenger, {
              method: "PATCH",
              session: true,
              body,
            });
          } else {
            await api("users/passengers", passenger, {
              method: "POST",
              session: true,
              body,
              key: idempotencyKey,
            });
          }
          await client.invalidateQueries({
            queryKey: ["session", "passengers"],
          });
          done();
        } catch (err) {
          if (err instanceof ApiError) {
            for (const field of err.fields) {
              if (
                field === "name" ||
                field === "age" ||
                field === "dateOfBirth" ||
                field === "mobile"
              ) {
                setField(field, { message: "Check this field." });
              }
            }
          }
          setError(err);
        }
      })}
    >
      <h3>
        {existing
          ? t("Edit traveller", "यात्री संपादित करें")
          : t("Add saved traveller", "सहेजे गए यात्री जोड़ें")}
      </h3>
      <div className="two-cols">
        <label>
          {t("Full name", "पूरा नाम")}
          <input {...register("name")} aria-invalid={!!errors.name} />
          {errors.name && (
            <small className="field-error" role="alert">
              {errors.name.message}
            </small>
          )}
        </label>
        <label>
          {t("Gender", "लिंग")}
          <select {...register("gender")}>
            <option value="M">Male</option>
            <option value="F">Female</option>
          </select>
        </label>
      </div>
      <div className="three-cols">
        <label>
          {t("Age or birth date", "उम्र या जन्म तिथि")}
          <select {...register("birthOrAge")}>
            <option value="age">{t("Age", "उम्र")}</option>
            <option value="dob">{t("Date of birth", "जन्म तिथि")}</option>
          </select>
        </label>
        {mode === "age" ? (
          <label>
            {t("Age", "उम्र")}
            <input
              type="number"
              min="1"
              max="120"
              {...register("age", { valueAsNumber: true })}
              aria-invalid={!!errors.age}
            />
            {errors.age && (
              <small className="field-error" role="alert">
                {errors.age.message}
              </small>
            )}
          </label>
        ) : (
          <label>
            {t("Date of birth", "जन्म तिथि")}
            <input
              type="date"
              {...register("dateOfBirth")}
              aria-invalid={!!errors.dateOfBirth}
            />
            {errors.dateOfBirth && (
              <small className="field-error" role="alert">
                {errors.dateOfBirth.message}
              </small>
            )}
          </label>
        )}
        <label>
          {t("Mobile (optional)", "मोबाइल (वैकल्पिक)")}
          <input
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            maxLength={14}
            {...register("mobile")}
            aria-invalid={!!errors.mobile}
          />
          {errors.mobile && (
            <small className="field-error" role="alert">
              Enter a 10-digit mobile number.
            </small>
          )}
        </label>
      </div>
      {Boolean(error) && <Problem error={error} />}
      <div className="two-cols">
        <button
          className="button primary pill-btn"
          type="submit"
          disabled={isSubmitting}
        >
          {isSubmitting
            ? t("Saving…", "सहेजा जा रहा है…")
            : t("Save traveller", "यात्री सहेजें")}
        </button>
        <button
          className="button secondary pill-btn"
          type="button"
          onClick={done}
        >
          {t("Cancel", "रद्द करें")}
        </button>
      </div>
    </form>
  );
}

function SavedPassengersSection() {
  const t = useText();
  const showToast = useToast((s) => s.show);
  const client = useQueryClient();
  const list = usePassengers();
  const [editing, setEditing] = useState<z.infer<typeof passenger> | "new">();
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function removePassenger(id: string) {
    setDeletingId(id);
    try {
      await api(`users/passengers/${id}`, z.null(), {
        method: "DELETE",
        session: true,
      });
      await client.invalidateQueries({ queryKey: ["session", "passengers"] });
      showToast(t("Traveller removed", "यात्री हटाया गया"));
    } catch {
      showToast(
        t("Could not delete traveller.", "यात्री नहीं हटाया जा सका।"),
        "info",
      );
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section className="panel padded stack" id="passengers">
      <div className="section-head">
        <div>
          <h2>{t("Saved co-passengers", "सहेजे गए सह-यात्री")}</h2>
          <p className="muted">
            {t(
              "Save frequent travellers for one-click checkout autofill.",
              "त्वरित चेकआउट के लिए नियमित यात्रियों को सहेजें।",
            )}
          </p>
        </div>
        <button
          type="button"
          className="button primary pill-btn"
          onClick={() => setEditing("new")}
        >
          <Plus size={16} aria-hidden />
          {t("Add traveller", "यात्री जोड़ें")}
        </button>
      </div>

      {editing && (
        <PassengerEditor
          existing={editing === "new" ? undefined : editing}
          done={() => setEditing(undefined)}
        />
      )}

      {list.isPending ? (
        <Skeleton label="Loading saved passengers" rows={2} />
      ) : list.isError ? (
        <Problem error={list.error} retry={() => void list.refetch()} />
      ) : list.data.length ? (
        <div className="stack">
          {list.data.map((person) => (
            <div key={person.id} className="rb-pax-list-row">
              <div className="rb-pax-list-left">
                <span className="tile-icon">
                  <UsersRound size={17} aria-hidden />
                </span>
                <div>
                  <strong>{person.name}</strong>
                  <small className="muted">
                    {person.gender === "M"
                      ? "Male"
                      : person.gender === "F"
                        ? "Female"
                        : "Other"}
                    {person.age
                      ? ` · ${person.age} yrs`
                      : person.dateOfBirth
                        ? ` · ${person.dateOfBirth.slice(0, 10)}`
                        : ""}
                    {person.mobile ? ` · ${person.mobile}` : ""}
                  </small>
                </div>
              </div>
              <div className="rb-pax-list-actions">
                <button
                  type="button"
                  className="button secondary pill-btn"
                  onClick={() => setEditing(person)}
                >
                  {t("Edit", "संपादित करें")}
                </button>
                <button
                  type="button"
                  className="icon-button danger-icon"
                  disabled={deletingId === person.id}
                  onClick={() => void removePassenger(person.id)}
                  aria-label={`Delete ${person.name}`}
                >
                  <Trash2 size={16} aria-hidden />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="muted">
          {t(
            "No saved passengers yet. Add one above for faster bookings.",
            "अभी कोई सहेजा गया यात्री नहीं है।",
          )}
        </p>
      )}
    </section>
  );
}

const TOPUP_PRESETS = [200, 500, 1000, 2000];

function WalletSection() {
  const t = useText();
  const showToast = useToast((s) => s.show);
  const client = useQueryClient();
  const [filter, setFilter] = useState<"ALL" | "CREDIT" | "DEBIT">("ALL");
  const [amount, setAmount] = useState("500");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [qrTarget, setQrTarget] = useState<UpiQrTarget | null>(null);
  const [error, setError] = useState<unknown>();
  const [pendingTopup, setPendingTopup] =
    useState<PendingPaymentContext | null>(null);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const saved = readPendingPayment();
      if (saved?.kind === "wallet") {
        setPendingTopup(saved);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const walletQuery = useQuery({
    queryKey: ["session", "wallet"],
    queryFn: ({ signal }) =>
      api("users/wallet", walletSummary, { session: true, signal }),
  });

  async function completeWalletVerification(
    params: { merchantTxnId: string; gatewayOrderId: string; amount?: number },
    options?: { maxAttempts?: number; intervalMs?: number },
  ) {
    await verifyWalletTopupWithRetry(
      {
        merchantTxnId: params.merchantTxnId,
        gatewayOrderId: params.gatewayOrderId,
      },
      options,
    );
    clearPendingPayment(params.merchantTxnId);
    setPendingTopup(null);
    await client.invalidateQueries({ queryKey: ["session"] });
    showToast(
      params.amount
        ? t(
            `Added ${fare(params.amount)} to AiBus Wallet`,
            `वॉलेट में ${fare(params.amount)} जोड़े गए`,
          )
        : t("Wallet top-up confirmed", "वॉलेट टॉप-अप की पुष्टि हो गई"),
    );
  }

  async function verifyPendingTopupNow() {
    if (!pendingTopup || busy) return;
    setBusy(true);
    setError(undefined);
    setStatusMsg(
      t(
        "Checking pending Cashfree wallet top-up…",
        "लंबित Cashfree वॉलेट टॉप-अप की जाँच हो रही है…",
      ),
    );
    try {
      await completeWalletVerification(
        {
          merchantTxnId: pendingTopup.merchantTxnId,
          gatewayOrderId: pendingTopup.gatewayOrderId,
        },
        { maxAttempts: 4, intervalMs: 1500 },
      );
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
      setStatusMsg(null);
    }
  }

  async function addMoneyViaQr() {
    const num = Number(amount);
    if (!Number.isFinite(num) || num < 10 || num > 50000) {
      showToast(
        t(
          "Enter an amount between ₹10 and ₹50,000",
          "₹10 से ₹50,000 के बीच राशि दर्ज करें",
        ),
        "info",
      );
      return;
    }
    setBusy(true);
    setError(undefined);
    setStatusMsg(t("Generating UPI QR code…", "UPI QR कोड बन रहा है…"));
    try {
      const intent = await api("users/wallet/topup/intent", walletTopupIntent, {
        method: "POST",
        session: true,
        key: crypto.randomUUID(),
        body: { amount: num },
      });
      const qr = await requestDynamicUpiQr({
        kind: "wallet",
        merchantTxnId: intent.merchantTxnId,
      });
      setQrTarget({
        kind: "wallet",
        title: t("Add Money via UPI QR", "UPI QR से वॉलेट में पैसे जोड़ें"),
        subtitle: t(
          "Scan to credit your AiBus Wallet instantly.",
          "अपने AiBus वॉलेट में तुरंत पैसे जोड़ने के लिए स्कैन करें।",
        ),
        qrCode: qr.qrCode,
        amount: qr.amount,
        merchantTxnId: qr.merchantTxnId,
        gatewayOrderId: qr.gatewayOrderId,
      });
      setStatusMsg(null);
    } catch (err) {
      setError(err);
      setStatusMsg(null);
    } finally {
      setBusy(false);
    }
  }

  async function addMoney(e: FormEvent) {
    e.preventDefault();
    preloadCashfreeSdk();
    const num = Number(amount);
    if (!Number.isFinite(num) || num < 10 || num > 50000) {
      showToast(
        t(
          "Enter an amount between ₹10 and ₹50,000",
          "₹10 से ₹50,000 के बीच राशि दर्ज करें",
        ),
        "info",
      );
      return;
    }
    setBusy(true);
    setError(undefined);
    setStatusMsg(
      t("Creating Cashfree payment order…", "Cashfree ऑर्डर बन रहा है…"),
    );
    try {
      const intent = await api("users/wallet/topup/intent", walletTopupIntent, {
        method: "POST",
        session: true,
        key: crypto.randomUUID(),
        body: { amount: num },
      });

      setStatusMsg(t("Opening Cashfree checkout…", "Cashfree चेकआउट खुल रहा है…"));
      const checkoutResult = await openCashfreeCheckout(intent, {
        kind: "wallet",
      });
      const savedPending = readPendingPayment(intent.merchantTxnId);
      if (savedPending?.kind === "wallet") {
        setPendingTopup(savedPending);
      }

      if (checkoutResult.outcome === "redirected") {
        setStatusMsg(
          t("Completing Cashfree verification…", "Cashfree सत्यापन जारी है…"),
        );
        await completeWalletVerification({
          merchantTxnId: intent.merchantTxnId,
          gatewayOrderId: intent.gatewayOrderId,
          amount: num,
        });
        return;
      }

      if (checkoutResult.outcome === "error") {
        setStatusMsg(t("Checking payment status…", "भुगतान स्थिति जाँच रहे हैं…"));
        try {
          await completeWalletVerification(
            {
              merchantTxnId: intent.merchantTxnId,
              gatewayOrderId: intent.gatewayOrderId,
              amount: num,
            },
            { maxAttempts: 2, intervalMs: 1200 },
          );
          return;
        } catch {
          throw new Error(
            checkoutResult.message ||
              t(
                "Wallet top-up did not complete. Please retry.",
                "वॉलेट टॉप-अप पूरा नहीं हुआ। कृपया पुनः प्रयास करें।",
              ),
          );
        }
      }

      if (checkoutResult.outcome === "dismissed") {
        // Verify once in case user closed right after completing UPI payment
        setStatusMsg(t("Checking payment status…", "भुगतान स्थिति जाँच रहे हैं…"));
        try {
          await completeWalletVerification(
            {
              merchantTxnId: intent.merchantTxnId,
              gatewayOrderId: intent.gatewayOrderId,
              amount: num,
            },
            { maxAttempts: 2, intervalMs: 1200 },
          );
        } catch {
          showToast(
            t(
              "Wallet top-up cancelled before completion.",
              "टॉप-अप पूरा नहीं हुआ।",
            ),
            "info",
          );
        }
        return;
      }

      setStatusMsg(
        t(
          "Confirming payment with Cashfree… This can take a few seconds.",
          "Cashfree से भुगतान की पुष्टि हो रही है…",
        ),
      );
      await completeWalletVerification({
        merchantTxnId: intent.merchantTxnId,
        gatewayOrderId: intent.gatewayOrderId,
        amount: num,
      });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
      setStatusMsg(null);
    }
  }

  const txns = walletQuery.data?.transactions ?? [];
  const filteredTxns =
    filter === "ALL"
      ? txns
      : filter === "CREDIT"
        ? txns.filter((x) => x.type === "CREDIT" || x.type === "REFUND")
        : txns.filter((x) => x.type === "DEBIT");

  return (
    <section className="stack" id="wallet">
      <div className="panel padded rb-wallet-hero">
        <div className="stack">
          <div>
            <span className="rb-eyebrow">
              {t("AiBus Wallet Balance", "AiBus वॉलेट बैलेंस")}
            </span>
            <h2>
              {walletQuery.data ? fare(walletQuery.data.walletBalance) : "—"}
            </h2>
            <p className="muted">
              {t(
                "Use wallet balance for instant ticket checkout and automatic refunds.",
                "तुरंत टिकट भुगतान और ऑटो रिफंड के लिए वॉलेट का उपयोग करें।",
              )}
            </p>
          </div>
          <div className="ab-wallet-presets">
            {TOPUP_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                className={
                  Number(amount) === preset
                    ? "rb-pill-tab active"
                    : "rb-pill-tab"
                }
                disabled={busy}
                onClick={() => setAmount(String(preset))}
              >
                +{fare(preset)}
              </button>
            ))}
          </div>
        </div>
        <form className="rb-topup-form" onSubmit={addMoney}>
          <label>
            <span className="sr-only">{t("Top-up amount", "टॉप-अप राशि")}</span>
            <input
              type="number"
              min={10}
              max={50000}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              disabled={busy}
            />
          </label>
          <button
            type="submit"
            className="button primary pill-btn"
            disabled={busy}
          >
            {busy
              ? t("Processing…", "प्रोसेस हो रहा है…")
              : t("Add via Cashfree", "Cashfree से जोड़ें")}
          </button>
          <button
            type="button"
            className="button secondary pill-btn"
            disabled={busy}
            onClick={() => void addMoneyViaQr()}
          >
            <QrCode size={16} aria-hidden />
            {t("Add via UPI QR", "UPI QR से जोड़ें")}
          </button>
        </form>
        <UpiQrPaymentModal
          target={qrTarget}
          onClose={() => {
            const current = qrTarget;
            setQrTarget(null);
            if (current) {
              const saved = readPendingPayment(current.merchantTxnId);
              if (saved?.kind === "wallet") setPendingTopup(saved);
            }
          }}
          onVerified={async () => {
            const current = qrTarget;
            setQrTarget(null);
            if (current) {
              clearPendingPayment(current.merchantTxnId);
            }
            setPendingTopup(null);
            await client.invalidateQueries({ queryKey: ["session"] });
            showToast(
              current
                ? t(
                    `Added ${fare(current.amount)} to AiBus Wallet`,
                    `वॉलेट में ${fare(current.amount)} जोड़े गए`,
                  )
                : t("Wallet top-up confirmed", "वॉलेट टॉप-अप की पुष्टि हो गई"),
            );
          }}
        />
      </div>

      {pendingTopup && !busy && (
        <div className="notice" role="status">
          <ShieldCheck size={17} aria-hidden />
          <span>
            {t(
              `Pending Cashfree top-up (${pendingTopup.merchantTxnId})`,
              `लंबित Cashfree टॉप-अप (${pendingTopup.merchantTxnId})`,
            )}
          </span>
          <button
            type="button"
            className="button secondary pill-btn"
            onClick={() => void verifyPendingTopupNow()}
          >
            {t("Verify status", "स्थिति जांचें")}
          </button>
          <button
            type="button"
            className="rb-pill-tab"
            onClick={() => {
              clearPendingPayment(pendingTopup.merchantTxnId);
              setPendingTopup(null);
            }}
          >
            {t("Dismiss", "हटाएं")}
          </button>
        </div>
      )}

      {statusMsg && (
        <p className="notice" role="status">
          <ShieldCheck size={17} aria-hidden />
          {statusMsg}
        </p>
      )}
      {Boolean(error) && <Problem error={error} />}

      <div className="panel padded stack">
        <div className="section-head">
          <h3>{t("Recent activity", "हाल की गतिविधि")}</h3>
          <div className="rb-filter-pills">
            {(["ALL", "CREDIT", "DEBIT"] as const).map((key) => (
              <button
                key={key}
                type="button"
                className={
                  filter === key ? "rb-pill-tab active" : "rb-pill-tab"
                }
                onClick={() => setFilter(key)}
              >
                {key === "ALL"
                  ? t("All", "सभी")
                  : key === "CREDIT"
                    ? t("Added / Refunds", "जमा / रिफंड")
                    : t("Deducted", "कटे")}
              </button>
            ))}
          </div>
        </div>
        {walletQuery.isPending ? (
          <Skeleton label="Loading wallet transactions" rows={2} />
        ) : walletQuery.isError ? (
          <Problem
            error={walletQuery.error}
            retry={() => void walletQuery.refetch()}
          />
        ) : filteredTxns.length ? (
          <div className="stack">
            {filteredTxns.map((tx) => {
              const isCredit = tx.type === "CREDIT" || tx.type === "REFUND";
              return (
                <div key={tx.id} className="rb-wallet-tx">
                  <div>
                    <strong>{tx.description || tx.type}</strong>
                    <small className="muted">
                      {new Date(tx.createdAt).toLocaleString("en-IN")} · Bal{" "}
                      {fare(tx.balanceAfter)}
                    </small>
                  </div>
                  <strong className={isCredit ? "rb-tx-credit" : "rb-tx-debit"}>
                    {isCredit ? "+" : "-"}
                    {fare(tx.amount)}
                  </strong>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="muted">
            {t("No wallet transactions yet.", "अभी तक कोई वॉलेट लेनदेन नहीं है।")}
          </p>
        )}
      </div>
    </section>
  );
}

function SupportTicketsSection() {
  const t = useText();
  const showToast = useToast((s) => s.show);
  const client = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);

  const list = useQuery({
    queryKey: ["session", "support-tickets"],
    queryFn: ({ signal }) =>
      api("support/tickets", z.array(supportTicket), { session: true, signal }),
  });

  const detail = useQuery({
    queryKey: ["session", "support-ticket", selectedId],
    enabled: Boolean(selectedId),
    queryFn: ({ signal }) =>
      api(`support/tickets/${selectedId}`, supportTicketDetail, {
        session: true,
        signal,
      }),
  });

  async function sendReply(e: FormEvent) {
    e.preventDefault();
    if (!selectedId || replyText.trim().length < 2) return;
    setSending(true);
    try {
      await api(`support/tickets/${selectedId}/reply`, z.unknown(), {
        method: "POST",
        session: true,
        body: { message: replyText.trim() },
      });
      setReplyText("");
      await client.invalidateQueries({
        queryKey: ["session", "support-ticket", selectedId],
      });
      showToast(t("Reply sent", "उत्तर भेजा गया"));
    } catch {
      showToast(t("Failed to send reply.", "उत्तर नहीं भेजा जा सका।"), "info");
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="panel padded stack" id="support">
      <div className="section-head">
        <div>
          <h2>{t("My support tickets", "मेरे सहायता टिकट")}</h2>
          <p className="muted">
            {t(
              "Track replies from AiBus 24×7 support.",
              "AiBus सहायता टीम के उत्तर देखें।",
            )}
          </p>
        </div>
        <Link href="/help" className="button primary pill-btn">
          {t("New ticket", "नया टिकट")}
        </Link>
      </div>

      {list.isPending ? (
        <Skeleton label="Loading support tickets" rows={2} />
      ) : list.isError ? (
        <Problem error={list.error} retry={() => void list.refetch()} />
      ) : list.data.length ? (
        <div className="stack">
          {list.data.map((ticket) => (
            <button
              key={ticket.id}
              type="button"
              className={
                selectedId === ticket.id
                  ? "rb-ticket-row active"
                  : "rb-ticket-row"
              }
              onClick={() => setSelectedId(ticket.id)}
            >
              <div>
                <strong>{ticket.subject}</strong>
                <small className="muted">
                  {ticket.ticketNumber} · {ticket.category}
                </small>
              </div>
              <span className="status-pill" data-status={ticket.status}>
                {ticket.status.toLowerCase()}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <p className="muted">
          {t(
            "You haven't raised any support tickets yet.",
            "आपने अभी तक कोई सहायता टिकट नहीं बनाया है।",
          )}
        </p>
      )}

      {detail.data && (
        <div className="rb-ticket-thread stack">
          <h3>{detail.data.subject}</h3>
          <p className="muted">{detail.data.description}</p>
          {detail.data.replies.map((r) => (
            <div key={r.id} className="rb-reply-bubble">
              <small className="muted">{r.authorType}</small>
              <p>{r.message}</p>
            </div>
          ))}
          {detail.data.status !== "CLOSED" && (
            <form className="rb-coupon-row" onSubmit={sendReply}>
              <input
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder={t("Write a follow-up reply…", "उत्तर लिखें…")}
                disabled={sending}
              />
              <button
                type="submit"
                className="button primary pill-btn"
                disabled={sending || replyText.trim().length < 2}
              >
                {t("Send", "भेजें")}
              </button>
            </form>
          )}
        </div>
      )}
    </section>
  );
}

export function Account() {
  const t = useText();
  const client = useQueryClient();
  const profileQuery = useProfile();
  const [section, setSection] = useState<
    "profile" | "passengers" | "wallet" | "support"
  >("profile");

  useEffect(() => {
    const syncHash = () => {
      const h = window.location.hash;
      if (h === "#wallet") setSection("wallet");
      else if (h === "#passengers") setSection("passengers");
      else if (h === "#support") setSection("support");
      else if (h === "#profile") setSection("profile");
    };
    syncHash();
    window.addEventListener("hashchange", syncHash);
    return () => window.removeEventListener("hashchange", syncHash);
  }, []);

  if (profileQuery.isPending) {
    return (
      <AccountSkeleton label={t("Loading account", "खाता लोड हो रहा है")} />
    );
  }
  if (profileQuery.isError) {
    return isSignedOut(profileQuery.error) ? (
      <div className="stack-lg">
        <SignIn />
        <AccountUtilitiesPanel />
      </div>
    ) : (
      <Problem
        error={profileQuery.error}
        retry={() => void profileQuery.refetch()}
      />
    );
  }

  const user = profileQuery.data;
  const fullName =
    [user.firstName, user.lastName].filter(Boolean).join(" ") ||
    user.phone ||
    "AiBus Traveller";

  return (
    <div className="rb-account-shell">
      <aside className="rb-account-sidebar stack">
        <div className="rb-profile-banner">
          <div className="rb-profile-art">
            <span className="rb-profile-avatar" aria-hidden>
              {fullName[0].toUpperCase()}
            </span>
          </div>
          <div className="rb-profile-meta">
            <strong>{fullName}</strong>
            <small className="muted">
              {user.phone
                ? `+91 ${user.phone}`
                : user.contactEmail || user.email}
            </small>
          </div>
          {user.walletBalance !== undefined && (
            <div className="rb-profile-wallet-strip">
              <span>{t("AiBus Wallet", "वॉलेट")}</span>
              <strong>{fare(user.walletBalance)}</strong>
            </div>
          )}
        </div>

        <nav
          className="panel rb-account-nav"
          aria-label={t("Account sections", "खाता अनुभाग")}
        >
          <button
            type="button"
            className={
              section === "profile"
                ? "rb-account-nav-item active"
                : "rb-account-nav-item"
            }
            onClick={() => setSection("profile")}
          >
            <UserRound size={17} aria-hidden />
            <span>{t("Personal information", "व्यक्तिगत जानकारी")}</span>
            <ChevronRight size={15} aria-hidden />
          </button>
          <button
            type="button"
            className={
              section === "passengers"
                ? "rb-account-nav-item active"
                : "rb-account-nav-item"
            }
            onClick={() => setSection("passengers")}
          >
            <UsersRound size={17} aria-hidden />
            <span>{t("Co-passengers", "सह-यात्री")}</span>
            <ChevronRight size={15} aria-hidden />
          </button>
          <button
            type="button"
            className={
              section === "wallet"
                ? "rb-account-nav-item active"
                : "rb-account-nav-item"
            }
            onClick={() => setSection("wallet")}
          >
            <Wallet size={17} aria-hidden />
            <span>{t("AiBus Wallet", "AiBus वॉलेट")}</span>
            <ChevronRight size={15} aria-hidden />
          </button>
          <button
            type="button"
            className={
              section === "support"
                ? "rb-account-nav-item active"
                : "rb-account-nav-item"
            }
            onClick={() => setSection("support")}
          >
            <Headphones size={17} aria-hidden />
            <span>{t("Support tickets", "सहायता टिकट")}</span>
            <ChevronRight size={15} aria-hidden />
          </button>
          <Link href="/bookings" className="rb-account-nav-item">
            <Ticket size={17} aria-hidden />
            <span>{t("My bookings", "मेरी बुकिंग")}</span>
            <ChevronRight size={15} aria-hidden />
          </Link>
          <button
            type="button"
            className="rb-account-nav-item danger-row"
            onClick={() => void signOutUser(client)}
          >
            <LogOut size={17} aria-hidden />
            <span>{t("Sign out", "साइन आउट")}</span>
          </button>
        </nav>
      </aside>

      <div className="stack">
        {section === "profile" && <ProfileEditor account={user} />}
        {section === "passengers" && <SavedPassengersSection />}
        {section === "wallet" && <WalletSection />}
        {section === "support" && <SupportTicketsSection />}
        <AccountUtilitiesPanel />
      </div>
    </div>
  );
}
