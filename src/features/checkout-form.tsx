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
  Ticket,
  Wallet,
  X,
} from "lucide-react";
import { api, ApiError } from "@/src/api/client";
import {
  couponValidation,
  passenger,
  type Bus,
  type profile,
  type Seat,
} from "@/src/api/contracts";
import { Problem } from "@/src/components/state";
import { useText } from "@/src/components/providers";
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
      .regex(/^\+?[1-9]\d{7,14}$/, "Enter a valid phone number."),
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
          message: "Choose a passenger eligible for this seat.",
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
      email: account.contactEmail ?? "",
      phone: account.phone ?? "",
      state: account.state ?? "",
      couponCode: "",
      useWallet: false,
      hasGst: false,
      gstin: "",
      gstCompany: "",
      passengers: seats.map(() => ({ name: "", age: undefined })),
    },
  });

  const useWallet = useWatch({ control, name: "useWallet" });
  const hasGst = useWatch({ control, name: "hasGst" });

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

  async function applyCoupon() {
    const code = couponInput.trim().toUpperCase();
    if (!code) return;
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
          ? t(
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

  return (
    <form
      id="checkout-form"
      onSubmit={handleSubmit((values) => submit(values, afterCoupon))}
      className="stack checkout-form"
      noValidate
    >
      {/* RedBus Trust Strip */}
      <div className="rb-trust-strip">
        <span>
          <ShieldCheck size={15} aria-hidden />
          {t("Secure Payment", "सुरक्षित भुगतान")}
        </span>
        <span>
          <Ticket size={15} aria-hidden />
          {t("Instant e-Ticket PDF", "तुरंत ई-टिकट")}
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
            "Your ticket and updates will be sent here.",
            "आपका टिकट और अपडेट यहाँ भेजे जाएंगे।",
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
              {...register("phone")}
              onBlur={(e) => {
                const digits = e.target.value.replace(/\D/g, "");
                const clean =
                  digits.length > 10 && digits.startsWith("91")
                    ? digits.slice(-10)
                    : digits.length === 11 && digits.startsWith("0")
                      ? digits.slice(1)
                      : digits;
                if (clean !== e.target.value) {
                  setValue("phone", clean, { shouldValidate: true, shouldDirty: true });
                }
              }}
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
            </legend>
            {!!saved.data?.length && (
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
              <label>
                {t("Gender", "लिंग")}
                <select
                  {...register(`passengers.${i}.gender`)}
                  aria-invalid={!!issues?.gender}
                >
                  <option value="" disabled>
                    {t("Select gender", "लिंग चुनें")}
                  </option>
                  {passengerGenders.map((key) => (
                    <option key={key} value={key}>
                      {genderLabels[key]}
                    </option>
                  ))}
                </select>
                {issues?.gender && (
                  <small className="field-error" role="alert">
                    {issues.gender.type === "custom"
                      ? issues.gender.message
                      : "Select a gender."}
                  </small>
                )}
              </label>
            </div>
          </fieldset>
        );
      })}

      {/* Coupon Code & AiBus Wallet Cards */}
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
          <div className="rb-coupon-row">
            <input
              value={couponInput}
              onChange={(e) => {
                setCouponInput(e.target.value.toUpperCase());
                setValue("couponCode", e.target.value.toUpperCase());
                setCouponError(null);
              }}
              placeholder={t(
                "Enter coupon code (e.g. PRIMODAY)",
                "कूपन कोड दर्ज करें",
              )}
              maxLength={40}
              disabled={disabled || couponBusy}
            />
            <button
              type="button"
              className="button secondary pill-btn"
              disabled={disabled || couponBusy || !couponInput.trim()}
              onClick={applyCoupon}
            >
              {couponBusy ? t("Checking…", "जांच…") : t("Apply", "लागू करें")}
            </button>
          </div>
        )}
        {couponError && (
          <small className="field-error" role="alert">
            {couponError}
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
          <strong>{t("Payable via Razorpay", "देय राशि")}</strong>
          <strong>{fare(payable)}</strong>
        </div>
      </div>
    </form>
  );
}
