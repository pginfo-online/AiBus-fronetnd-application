"use client";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  BadgePercent,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  Ticket,
  Wallet,
  X,
} from "lucide-react";
import { api, ApiError } from "@/src/api/client";
import {
  couponValidation,
  offer,
  passenger,
  type Bus,
  type profile,
  type Seat,
} from "@/src/api/contracts";
import { Problem } from "@/src/components/state";
import { useText } from "@/src/components/providers";
import { normalizePhone } from "./auth";
import {
  daysAhead,
  fare,
  INDIAN_STATES,
  sumFares,
  type Journey,
} from "./journey";

const gstinRegex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

const contact = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Enter a valid contact name (letters only).")
      .max(100)
      .refine((v) => !/\d/.test(v), "Contact name cannot contain numbers."),
    email: z.email("Enter a valid email address.").trim().max(254),
    phone: z
      .string()
      .trim()
      .transform((v) => normalizePhone(v))
      .refine(
        (v) => /^[6-9]\d{9}$/.test(v),
        "Enter a valid 10-digit mobile number.",
      ),
    state: z.string().optional(),
    couponCode: z.string().trim().max(100),
    useWallet: z.boolean().optional(),
    hasGst: z.boolean().optional(),
    gstin: z.string().trim().max(15).optional(),
    gstCompany: z.string().trim().max(100).optional(),
    passengers: z.array(
      z.object({
        name: z
          .string()
          .trim()
          .min(2, "Enter the passenger’s full name.")
          .max(100)
          .refine(
            (v) => !/\d/.test(v),
            "Passenger name cannot contain numbers.",
          ),
        age: z
          .number()
          .int()
          .min(1, "Enter an age between 1 and 120.")
          .max(120),
        gender: z.enum(["M", "F"]),
      }),
    ),
  })
  .superRefine((val, ctx) => {
    if (val.hasGst) {
      if (!val.gstin || !gstinRegex.test(val.gstin.toUpperCase())) {
        ctx.addIssue({
          code: "custom",
          path: ["gstin"],
          message: "Enter a valid 15-character GSTIN.",
        });
      }
      if (!val.gstCompany || val.gstCompany.trim().length < 2) {
        ctx.addIssue({
          code: "custom",
          path: ["gstCompany"],
          message: "Enter the registered company name.",
        });
      }
    }
  });

export type ContactData = z.infer<typeof contact>;

const passengerGenders = ["M", "F"] as const;
const genderLabels: Record<(typeof passengerGenders)[number], string> = {
  M: "Male",
  F: "Female",
};

function ageOf(dob: string | null | undefined, age: number | null | undefined) {
  if (!dob) return age ?? NaN;
  const today = daysAhead(0);
  return (
    Number(today.slice(0, 4)) -
    Number(dob.slice(0, 4)) -
    Number(today.slice(5) < dob.slice(5, 10))
  );
}

export function usePassengers(enabled = true) {
  return useQuery({
    queryKey: ["session", "passengers"],
    enabled,
    queryFn: ({ signal }) =>
      api("users/passengers", z.array(passenger), { session: true, signal }),
  });
}

export function CheckoutForm({
  bus,
  trip,
  seats,
  account,
  submit,
  disabled,
  onPricingChange,
}: {
  bus: Bus;
  trip: Journey;
  seats: Seat[];
  account: z.infer<typeof profile>;
  submit: (values: ContactData, expectedPayable: number) => Promise<void>;
  disabled: boolean;
  onPricingChange?: (summary: {
    totalFare: number;
    discount: number;
    walletUsed: number;
    payable: number;
  }) => void;
}) {
  const t = useText();
  const saved = usePassengers();
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    discountAmount: number;
    finalPayableAmount: number;
  } | null>(null);
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponError, setCouponError] = useState<string | null>(null);

  const offersQuery = useQuery({
    queryKey: ["offers", "checkout", 6],
    staleTime: 60_000,
    queryFn: ({ signal }) =>
      api("offers", z.array(offer), {
        signal,
        query: { category: "Bus", limit: 6, page: 1 },
      }),
  });

  const totalSeatFare = sumFares(seats.map((s) => s.total_fare));
  const walletBalance = Number(account.walletBalance ?? 0);

  const schema = contact.superRefine(({ passengers }, ctx) => {
    seats.forEach((seat, i) => {
      const restriction =
        seat.seat_status === 2 ? "M" : seat.seat_status === 3 ? "F" : undefined;
      if (restriction && passengers[i]?.gender !== restriction)
        ctx.addIssue({
          code: "custom",
          path: ["passengers", i, "gender"],
          message:
            restriction === "F"
              ? "This seat is reserved for female travellers."
              : "This seat is reserved for male travellers.",
        });
    });
  });

  const {
    control,
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<ContactData>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: [account.firstName, account.lastName].filter(Boolean).join(" "),
      email:
        account.contactEmail ||
        (account.email && !account.email.endsWith("@mobile.aibus.app")
          ? account.email
          : ""),
      phone: normalizePhone(account.phone ?? account.personalPhone ?? ""),
      state: account.state ?? "",
      couponCode: "",
      useWallet: false,
      hasGst: false,
      gstin: "",
      gstCompany: "",
      passengers: seats.map((s) => ({
        name: "",
        age: undefined,
        gender:
          s.seat_status === 3
            ? "F"
            : s.seat_status === 2
              ? "M"
              : ("" as unknown as "M" | "F"),
      })),
    },
  });

  const useWallet = useWatch({ control, name: "useWallet" });
  const hasGst = useWatch({ control, name: "hasGst" });
  const watchedPassengers = useWatch({ control, name: "passengers" });

  const discount = appliedCoupon?.discountAmount ?? 0;
  const afterCoupon = Math.max(
    0,
    Math.round((totalSeatFare - discount) * 100) / 100,
  );
  let walletUsed = 0;
  if (useWallet && walletBalance > 0) {
    walletUsed = Math.min(walletBalance, afterCoupon);
    if (afterCoupon - walletUsed > 0 && afterCoupon - walletUsed < 1) {
      walletUsed = Math.max(0, afterCoupon - 1);
    }
    walletUsed = Math.round(walletUsed * 100) / 100;
  }
  const payable = Math.max(
    0,
    Math.round((afterCoupon - walletUsed) * 100) / 100,
  );

  useEffect(() => {
    onPricingChange?.({
      totalFare: totalSeatFare,
      discount,
      walletUsed,
      payable: afterCoupon,
    });
  }, [totalSeatFare, discount, walletUsed, afterCoupon, onPricingChange]);

  async function applyCoupon(codeOverride?: string) {
    const code = (codeOverride ?? couponInput).trim().toUpperCase();
    if (!code) return;
    setCouponInput(code);
    setCouponBusy(true);
    setCouponError(null);
    try {
      const res = await api("coupons/validate", couponValidation, {
        method: "POST",
        body: {
          code,
          totalFare: totalSeatFare,
          operatorName: bus.CompanyName,
          fromCityId: trip.fromCityId,
          toCityId: trip.toCityId,
          busId: bus.RouteBusId,
        },
      });
      setAppliedCoupon({
        code: res.coupon.code,
        discountAmount: res.discountAmount,
        finalPayableAmount: res.finalPayableAmount,
      });
      setValue("couponCode", res.coupon.code);
    } catch (err) {
      setAppliedCoupon(null);
      setValue("couponCode", "");
      setCouponError(
        err instanceof ApiError
          ? err.message ||
              t(
                "Coupon is invalid or not eligible for this trip.",
                "यह कूपन इस यात्रा के लिए मान्य नहीं है।",
              )
          : t("Could not verify coupon right now.", "कूपन सत्यापित नहीं हो सका।"),
      );
    } finally {
      setCouponBusy(false);
    }
  }

  function removeCoupon() {
    setAppliedCoupon(null);
    setCouponInput("");
    setCouponError(null);
    setValue("couponCode", "");
  }

  const availableOffers = offersQuery.data ?? [];

  return (
    <form
      id="checkout-form"
      onSubmit={handleSubmit((values) => submit(values, afterCoupon))}
      className="stack checkout-form"
      noValidate
    >
      <div className="rb-trust-strip">
        <span>
          <ShieldCheck size={15} aria-hidden />
          {t("Cashfree Secured", "Cashfree सुरक्षित")}
        </span>
        <span>
          <Ticket size={15} aria-hidden />
          {t("Instant GST e-Ticket", "तुरंत जीएसटी ई-टिकट")}
        </span>
        <span>
          <CheckCircle2 size={15} aria-hidden />
          {t("Verified Operator", "सत्यापित ऑपरेटर")}
        </span>
      </div>

      {/* Contact Details */}
      <fieldset disabled={disabled} className="rb-form-card stack">
        <legend>{t("Contact details", "संपर्क विवरण")}</legend>
        <p className="muted rb-card-sub">
          {t(
            "Your e-ticket and live boarding updates will be sent here.",
            "आपका टिकट और लाइव अपडेट यहाँ भेजे जाएंगे।",
          )}
        </p>
        <div className="two-cols">
          <label>
            {t("Contact name", "संपर्क नाम")}
            <input
              autoComplete="name"
              placeholder="e.g. Rahul Sharma"
              {...register("name")}
              aria-invalid={!!errors.name}
            />
            {errors.name && (
              <small className="field-error" role="alert">
                {errors.name.message}
              </small>
            )}
          </label>
          <label>
            {t("Email ID", "ईमेल आईडी")}
            <input
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              {...register("email")}
              aria-invalid={!!errors.email}
            />
            {errors.email && (
              <small className="field-error" role="alert">
                {errors.email.message}
              </small>
            )}
          </label>
        </div>
        <div className="two-cols">
          <label>
            {t("Mobile number", "मोबाइल नंबर")}
            <input
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              placeholder="9876543210"
              {...register("phone", {
                onChange: (e) => {
                  const clean = normalizePhone(e.target.value);
                  if (clean !== e.target.value && e.target.value.length > 10) {
                    setValue("phone", clean, { shouldDirty: true });
                  }
                },
              })}
              aria-invalid={!!errors.phone}
            />
            {errors.phone && (
              <small className="field-error" role="alert">
                {errors.phone.message}
              </small>
            )}
          </label>
          <label>
            {t("State of residence", "निवास राज्य")}{" "}
            <span className="muted">
              ({t("For GST invoice", "जीएसटी के लिए")})
            </span>
            <select {...register("state")}>
              <option value="">
                {t("Select state (optional)", "राज्य चुनें (वैकल्पिक)")}
              </option>
              {INDIAN_STATES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </label>
        </div>
      </fieldset>

      {saved.isError && (
        <Problem error={saved.error} retry={() => void saved.refetch()} />
      )}

      {/* Passenger Details */}
      {seats.map((seat, i) => {
        const issues = errors.passengers?.[i];
        const restrictedGender =
          seat.seat_status === 3 ? "F" : seat.seat_status === 2 ? "M" : null;
        const currentGender = watchedPassengers?.[i]?.gender;

        return (
          <fieldset
            className="rb-form-card stack"
            key={seat.seat_no}
            disabled={disabled}
          >
            <legend>
              {t(`Passenger ${i + 1}`, `यात्री ${i + 1}`)} ·{" "}
              <span className="rb-seat-pill">
                {t("Seat", "सीट")} {seat.seat_no}
              </span>{" "}
              · {fare(seat.total_fare)}
              {restrictedGender && (
                <span
                  className={
                    restrictedGender === "F"
                      ? "rb-badge women"
                      : "rb-badge neutral"
                  }
                >
                  {restrictedGender === "F"
                    ? t("Women only", "केवल महिला")
                    : t("Men only", "केवल पुरुष")}
                </span>
              )}
            </legend>

            {!!saved.data?.length && (
              <div className="ab-saved-pax-row">
                <label>
                  {t("Use a saved passenger", "सहेजे गए यात्री चुनें")}
                  <select
                    aria-label={"Saved passenger for " + seat.seat_no}
                    value=""
                    onChange={(event) => {
                      const person = saved.data.find(
                        (row) => row.id === event.target.value,
                      );
                      if (!person) return;
                      setValue(
                        `passengers.${i}`,
                        {
                          name: person.name,
                          gender:
                            person.gender === "M" || person.gender === "F"
                              ? person.gender
                              : ("" as unknown as "M" | "F"),
                          age: ageOf(person.dateOfBirth, person.age),
                        },
                        { shouldValidate: true, shouldDirty: true },
                      );
                    }}
                  >
                    <option value="">
                      {t("Choose saved traveller", "यात्री चुनें")}
                    </option>
                    {saved.data.map((person) => (
                      <option value={person.id} key={person.id}>
                        {person.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}

            <div className="three-cols">
              <label>
                {t("Name", "नाम")}
                <input
                  placeholder="Full name"
                  {...register(`passengers.${i}.name`)}
                  aria-invalid={!!issues?.name}
                />
                {issues?.name && (
                  <small className="field-error" role="alert">
                    {issues.name.message}
                  </small>
                )}
              </label>
              <label>
                {t("Age", "उम्र")}
                <input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="120"
                  placeholder="Age"
                  {...register(`passengers.${i}.age`, { valueAsNumber: true })}
                  aria-invalid={!!issues?.age}
                />
                {issues?.age && (
                  <small className="field-error" role="alert">
                    Enter an age between 1 and 120.
                  </small>
                )}
              </label>
              <div className="ab-gender-field">
                <span className="ab-field-title">{t("Gender", "लिंग")}</span>
                <div
                  className="ab-gender-pills"
                  role="group"
                  aria-label={t("Gender", "लिंग")}
                >
                  {passengerGenders.map((key) => {
                    const checked = currentGender === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={checked}
                        className={
                          checked ? "ab-gender-pill active" : "ab-gender-pill"
                        }
                        onClick={() =>
                          setValue(`passengers.${i}.gender`, key, {
                            shouldValidate: true,
                            shouldDirty: true,
                          })
                        }
                      >
                        {genderLabels[key]}
                      </button>
                    );
                  })}
                </div>
                {issues?.gender && (
                  <small className="field-error" role="alert">
                    {issues.gender.type === "custom"
                      ? issues.gender.message
                      : "Select a gender."}
                  </small>
                )}
              </div>
            </div>
          </fieldset>
        );
      })}

      {/* Coupon Code & Available Offers */}
      <div className="rb-form-card stack">
        <div className="rb-coupon-head">
          <BadgePercent size={18} aria-hidden />
          <strong>{t("Have a coupon code?", "क्या आपके पास कूपन कोड है?")}</strong>
        </div>
        {appliedCoupon ? (
          <div className="rb-coupon-applied">
            <div>
              <strong>{appliedCoupon.code}</strong>
              <small>
                {t(
                  `Saved ${fare(appliedCoupon.discountAmount)} on this booking`,
                  `${fare(appliedCoupon.discountAmount)} की बचत`,
                )}
              </small>
            </div>
            <button
              type="button"
              className="icon-button"
              onClick={removeCoupon}
              aria-label="Remove coupon"
            >
              <X size={15} aria-hidden />
            </button>
          </div>
        ) : (
          <>
            <div className="rb-coupon-row">
              <input
                value={couponInput}
                onChange={(e) => {
                  const val = e.target.value.toUpperCase();
                  setCouponInput(val);
                  setCouponError(null);
                }}
                placeholder={t("Enter coupon code", "कूपन कोड दर्ज करें")}
                maxLength={40}
                disabled={disabled || couponBusy}
              />
              <button
                type="button"
                className="button secondary pill-btn"
                disabled={disabled || couponBusy || !couponInput.trim()}
                onClick={() => void applyCoupon()}
              >
                {couponBusy ? t("Checking…", "जांच…") : t("Apply", "लागू करें")}
              </button>
            </div>

            {availableOffers.length > 0 && (
              <div className="ab-checkout-offers">
                <small className="muted">
                  <Sparkles size={12} aria-hidden />{" "}
                  {t("Available offers:", "उपलब्ध ऑफ़र:")}
                </small>
                <div className="ab-checkout-offer-chips">
                  {availableOffers.map((item) => (
                    <button
                      key={item.code}
                      type="button"
                      className="ab-offer-quick-chip"
                      disabled={disabled || couponBusy}
                      onClick={() => void applyCoupon(item.code)}
                      title={item.title}
                    >
                      <strong>{item.code}</strong>
                      <span>{item.discountBadge}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
        {couponError && (
          <small className="field-error" role="alert">
            {couponError}
          </small>
        )}
        {!appliedCoupon && couponInput.trim().length > 0 && !couponError && (
          <small className="muted">
            {t(
              "Tap Apply to activate this coupon before continuing.",
              "जारी रखने से पहले इस कूपन को लागू करने के लिए Apply दबाएं।",
            )}
          </small>
        )}
      </div>

      {walletBalance > 0 && (
        <label className="rb-wallet-toggle-card">
          <div className="rb-wallet-toggle-left">
            <Wallet size={18} aria-hidden />
            <div>
              <strong>{t("Use AiBus Wallet", "AiBus वॉलेट उपयोग करें")}</strong>
              <small className="muted">
                {t(
                  `Available balance: ${fare(walletBalance)}`,
                  `उपलब्ध बैलेंस: ${fare(walletBalance)}`,
                )}
                {useWallet && walletUsed > 0
                  ? ` · Using ${fare(walletUsed)}`
                  : ""}
              </small>
            </div>
          </div>
          <input
            type="checkbox"
            {...register("useWallet")}
            disabled={disabled}
          />
        </label>
      )}

      {/* GST Details */}
      <div className="rb-form-card stack">
        <label className="rb-gst-toggle">
          <input type="checkbox" {...register("hasGst")} disabled={disabled} />
          <span>
            {t(
              "I have a GST number (Optional)",
              "मेरे पास जीएसटी नंबर है (वैकल्पिक)",
            )}
          </span>
        </label>
        {hasGst && (
          <div className="two-cols">
            <label>
              GSTIN
              <input
                placeholder="22AAAAA0000A1Z5"
                maxLength={15}
                {...register("gstin")}
                aria-invalid={!!errors.gstin}
              />
              {errors.gstin && (
                <small className="field-error" role="alert">
                  {errors.gstin.message}
                </small>
              )}
            </label>
            <label>
              {t("Company name", "कंपनी का नाम")}
              <input
                placeholder="Registered legal name"
                {...register("gstCompany")}
                aria-invalid={!!errors.gstCompany}
              />
              {errors.gstCompany && (
                <small className="field-error" role="alert">
                  {errors.gstCompany.message}
                </small>
              )}
            </label>
          </div>
        )}
      </div>

      <div className="rb-fare-summary-box">
        <div className="rb-fare-line">
          <span>{t("Ticket fare", "टिकट किराया")}</span>
          <span>{fare(totalSeatFare)}</span>
        </div>
        {discount > 0 && (
          <div className="rb-fare-line green">
            <span>{t("Coupon discount", "कूपन छूट")}</span>
            <span>-{fare(discount)}</span>
          </div>
        )}
        {walletUsed > 0 && (
          <div className="rb-fare-line green">
            <span>{t("AiBus Wallet", "AiBus वॉलेट")}</span>
            <span>-{fare(walletUsed)}</span>
          </div>
        )}
        <div className="rb-fare-line total">
          <strong>
            {payable === 0
              ? t("Paid via AiBus Wallet", "वॉलेट से भुगतान")
              : t("Payable via Cashfree", "Cashfree द्वारा देय")}
          </strong>
          <strong>{fare(payable)}</strong>
        </div>
      </div>
    </form>
  );
}
