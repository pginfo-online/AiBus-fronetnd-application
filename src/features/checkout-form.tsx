"use client";
import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Check,
  CheckCircle2,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  ShieldCheck,
  Ticket,
  UserCheck,
  Users,
} from "lucide-react";
import { api, ApiError } from "@/src/api/client";
import { passenger, profile, type Bus, type Seat } from "@/src/api/contracts";
import { Problem } from "@/src/components/state";
import { usePreferences, useText } from "@/src/components/providers";
import { normalizePhone } from "./auth";
import { daysAhead, displaySeatFare, fare, INDIAN_STATES } from "./journey";

const gstinRegex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

const contact = z
  .object({
    name: z
      .string()
      .trim()
      .max(100)
      .refine(
        (v) => v.length === 0 || (v.length >= 2 && !/\d/.test(v)),
        "Enter a valid contact name (letters only).",
      ),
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
    couponCode: z.string().trim().max(100).optional(),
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

const CONTACT_CACHE_PREFIX = "aibus:contact:";
const CONTACT_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

type CachedContact = {
  name?: string;
  email?: string;
  phone?: string;
  state?: string;
  updatedAt: number;
};

function isValidRealName(value: string | null | undefined): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  if (trimmed.length < 2) return false;
  if (/^Traveler(?:\s+\d+)?$/i.test(trimmed)) return false;
  return !/\d/.test(trimmed);
}

function readCachedContact(userId: string): CachedContact | null {
  if (typeof window === "undefined") return null;
  for (const store of [window.sessionStorage, window.localStorage]) {
    try {
      const raw = store.getItem(CONTACT_CACHE_PREFIX + userId);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as CachedContact;
      if (
        typeof parsed?.updatedAt === "number" &&
        Date.now() - parsed.updatedAt < CONTACT_CACHE_TTL_MS
      ) {
        return parsed;
      }
      store.removeItem(CONTACT_CACHE_PREFIX + userId);
    } catch {}
  }
  return null;
}

function writeCachedContact(
  userId: string,
  data: { name: string; email: string; phone: string; state?: string },
) {
  if (typeof window === "undefined") return;
  const payload = JSON.stringify({
    name: data.name.trim(),
    email: data.email.trim(),
    phone: normalizePhone(data.phone),
    state: data.state || "",
    updatedAt: Date.now(),
  });
  try {
    window.sessionStorage.setItem(CONTACT_CACHE_PREFIX + userId, payload);
  } catch {}
  try {
    window.localStorage.setItem(CONTACT_CACHE_PREFIX + userId, payload);
  } catch {}
}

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
  seats,
  account,
  initialValues,
  submit,
  disabled,
}: {
  bus: Bus;
  seats: Seat[];
  account: z.infer<typeof profile>;
  initialValues?: ContactData | null;
  submit: (values: ContactData) => Promise<void>;
  disabled: boolean;
}) {
  const t = useText();
  const client = useQueryClient();
  const saved = usePassengers();
  const womenOnly = usePreferences((s) => s.womenOnly);

  const [rememberContact, setRememberContact] = useState(true);
  const [saveNewPassengers, setSaveNewPassengers] = useState(true);
  const [addTravellerOpen, setAddTravellerOpen] = useState(false);
  const [newTravellerName, setNewTravellerName] = useState("");
  const [newTravellerAge, setNewTravellerAge] = useState("");
  const [newTravellerGender, setNewTravellerGender] = useState<"M" | "F">("M");
  const [addTravellerBusy, setAddTravellerBusy] = useState(false);
  const [addTravellerError, setAddTravellerError] = useState<string | null>(
    null,
  );
  const [assignedSavedIds, setAssignedSavedIds] = useState<
    Record<number, string>
  >({});
  const contactCardRef = useRef<HTMLFieldSetElement>(null);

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

  const profileNameRaw = [account.firstName, account.lastName]
    .filter(Boolean)
    .join(" ");
  const profileName = isValidRealName(profileNameRaw) ? profileNameRaw : "";
  const profileEmail =
    account.contactEmail ||
    (account.email && !account.email.endsWith("@mobile.aibus.app")
      ? account.email
      : "");
  const profilePhone = normalizePhone(
    account.personalPhone ?? account.phone ?? "",
  );
  const profileState = account.state ?? "";
  const cachedContact = useMemo(
    () => readCachedContact(account.id),
    [account.id],
  );
  const defaultName =
    initialValues?.name ||
    profileName ||
    (isValidRealName(cachedContact?.name) ? cachedContact!.name : "") ||
    "";
  const defaultEmail =
    initialValues?.email || profileEmail || cachedContact?.email || "";
  const defaultPhone =
    initialValues?.phone || profilePhone || cachedContact?.phone || "";
  const defaultState =
    initialValues?.state || profileState || cachedContact?.state || "";

  const hasSavedContact = Boolean(
    /^[6-9]\d{9}$/.test(defaultPhone) &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(defaultEmail),
  );
  const [editingContact, setEditingContact] = useState(!hasSavedContact);

  const {
    control,
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<ContactData>({
    resolver: zodResolver(schema),
    defaultValues: initialValues ?? {
      name: defaultName,
      email: defaultEmail,
      phone: defaultPhone,
      state: defaultState,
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
              : womenOnly
                ? "F"
                : ("" as unknown as "M" | "F"),
      })),
    },
  });

  const hasGst = useWatch({ control, name: "hasGst" });
  const watchedPassengers = useWatch({ control, name: "passengers" });
  const watchedPhone = useWatch({ control, name: "phone" });
  const watchedEmail = useWatch({ control, name: "email" });
  const watchedState = useWatch({ control, name: "state" });
  const showContactForm =
    editingContact ||
    !hasSavedContact ||
    Boolean(errors.phone || errors.email || errors.name);

  const selectedSavedCount = Object.keys(assignedSavedIds).length;

  function assignSavedPassengerToSeat(
    person: z.infer<typeof passenger>,
    seatIndex: number,
  ) {
    setValue(
      `passengers.${seatIndex}`,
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
    setAssignedSavedIds((prev) => ({ ...prev, [seatIndex]: person.id }));
  }

  function toggleCoTraveller(person: z.infer<typeof passenger>) {
    const existingSeatIdx = Object.entries(assignedSavedIds).find(
      ([, id]) => id === person.id,
    )?.[0];

    if (existingSeatIdx !== undefined) {
      const idx = Number(existingSeatIdx);
      const seat = seats[idx];
      setValue(
        `passengers.${idx}`,
        {
          name: "",
          age: undefined as unknown as number,
          gender:
            seat?.seat_status === 3
              ? "F"
              : seat?.seat_status === 2
                ? "M"
                : womenOnly
                  ? "F"
                  : ("" as unknown as "M" | "F"),
        },
        { shouldDirty: true },
      );
      setAssignedSavedIds((prev) => {
        const next = { ...prev };
        delete next[idx];
        return next;
      });
      return;
    }

    const compatibleEmptyIdx = seats.findIndex((seat, idx) => {
      if (assignedSavedIds[idx]) return false;
      const typedName = (watchedPassengers?.[idx]?.name ?? "").trim();
      if (typedName.length > 0) return false;
      if (seat.seat_status === 3 && person.gender !== "F") return false;
      if (seat.seat_status === 2 && person.gender !== "M") return false;
      return true;
    });

    const fallbackIdx =
      compatibleEmptyIdx !== -1
        ? compatibleEmptyIdx
        : seats.findIndex((seat, idx) => {
            if (assignedSavedIds[idx]) return false;
            if (seat.seat_status === 3 && person.gender !== "F") return false;
            if (seat.seat_status === 2 && person.gender !== "M") return false;
            return true;
          });

    if (fallbackIdx !== -1) {
      assignSavedPassengerToSeat(person, fallbackIdx);
    }
  }

  async function handleQuickAddTraveller() {
    const cleanName = newTravellerName.trim();
    const numericAge = Number(newTravellerAge);
    if (cleanName.length < 2 || /\d/.test(cleanName)) {
      setAddTravellerError(
        t("Enter a valid full name without numbers.", "मान्य पूरा नाम दर्ज करें।"),
      );
      return;
    }
    if (!Number.isInteger(numericAge) || numericAge < 1 || numericAge > 120) {
      setAddTravellerError(
        t("Enter an age between 1 and 120.", "1 से 120 के बीच उम्र दर्ज करें।"),
      );
      return;
    }
    setAddTravellerBusy(true);
    setAddTravellerError(null);
    try {
      const created = await api("users/passengers", passenger, {
        method: "POST",
        session: true,
        body: {
          name: cleanName,
          age: numericAge,
          gender: newTravellerGender,
        },
      });
      await client.invalidateQueries({ queryKey: ["session", "passengers"] });
      setNewTravellerName("");
      setNewTravellerAge("");
      setAddTravellerOpen(false);
      toggleCoTraveller(created);
    } catch (err) {
      setAddTravellerError(
        err instanceof ApiError
          ? err.message
          : t("Could not save passenger right now.", "यात्री सहेजा नहीं जा सका।"),
      );
    } finally {
      setAddTravellerBusy(false);
    }
  }

  async function handleCheckoutSubmit(values: ContactData) {
    const effectiveName =
      values.name.trim() ||
      values.passengers[0]?.name.trim() ||
      profileName ||
      "Traveller";
    const resolvedValues: ContactData = {
      ...values,
      name: effectiveName,
    };

    if (rememberContact) {
      writeCachedContact(account.id, {
        name: resolvedValues.name,
        email: resolvedValues.email,
        phone: resolvedValues.phone,
        state: resolvedValues.state,
      });

      const cleanName = resolvedValues.name.trim();
      const parts = cleanName.split(/\s+/);
      const nextFirst = parts[0] || "";
      const nextLast = parts.slice(1).join(" ");
      const nextEmail = resolvedValues.email.trim().toLowerCase();
      const nextPhone = normalizePhone(resolvedValues.phone);
      const nextState = resolvedValues.state || "";

      const needsProfileSync =
        !isValidRealName(profileNameRaw) ||
        cleanName !== profileName ||
        nextEmail !== profileEmail.toLowerCase() ||
        nextPhone !== profilePhone ||
        (nextState && nextState !== profileState);

      if (needsProfileSync && nextFirst) {
        const body: Record<string, unknown> = {
          firstName: nextFirst,
          ...(nextLast ? { lastName: nextLast } : {}),
          contactEmail: nextEmail,
          personalPhone: nextPhone,
        };
        if (
          nextState &&
          (INDIAN_STATES as readonly string[]).includes(nextState)
        ) {
          body.state = nextState;
        }
        void api("users/profile", profile, {
          method: "PATCH",
          session: true,
          body,
        })
          .then(() => {
            void client.invalidateQueries({ queryKey: ["session", "profile"] });
          })
          .catch(() => {});
      }
    }

    if (saveNewPassengers) {
      const existing = saved.data ?? [];
      for (const pax of resolvedValues.passengers) {
        const cleanName = pax.name.trim();
        const duplicate = existing.some(
          (row) => row.name.trim().toLowerCase() === cleanName.toLowerCase(),
        );
        if (!duplicate && cleanName.length >= 2 && Number.isInteger(pax.age)) {
          void api("users/passengers", passenger, {
            method: "POST",
            session: true,
            body: {
              name: cleanName,
              age: pax.age,
              gender: pax.gender,
            },
          })
            .then(() => {
              void client.invalidateQueries({
                queryKey: ["session", "passengers"],
              });
            })
            .catch(() => {});
        }
      }
    }

    await submit(resolvedValues);
  }

  return (
    <form
      id="checkout-form"
      onSubmit={handleSubmit(handleCheckoutSubmit)}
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

      {/* Contact Details — RedBus compact summary when saved, expandable to edit */}
      <fieldset
        ref={contactCardRef}
        disabled={disabled}
        className="rb-form-card stack"
      >
        <div className="rb-card-head-row">
          <div>
            <legend>{t("Contact details", "संपर्क विवरण")}</legend>
            <p className="muted rb-card-sub">
              {t("Ticket details will be sent to", "टिकट विवरण यहाँ भेजे जाएंगे")}
            </p>
          </div>
          {hasSavedContact && (
            <button
              type="button"
              className="rb-edit-link-btn"
              onClick={() => setEditingContact(!showContactForm)}
            >
              <Pencil size={13} aria-hidden />
              <span>
                {showContactForm ? t("Done", "हो गया") : t("Edit", "बदलें")}
              </span>
            </button>
          )}
        </div>

        {!showContactForm ? (
          <div className="rb-contact-summary-rows">
            <div className="rb-contact-summary-row">
              <Phone size={15} aria-hidden />
              <span>+91 {watchedPhone || defaultPhone}</span>
            </div>
            <div className="rb-contact-summary-row">
              <Mail size={15} aria-hidden />
              <span>{watchedEmail || defaultEmail}</span>
            </div>
            {(watchedState || defaultState) && (
              <div className="rb-contact-summary-row">
                <MapPin size={15} aria-hidden />
                <span>{watchedState || defaultState}</span>
              </div>
            )}
            <div className="rb-saved-contact-banner">
              <UserCheck size={14} aria-hidden />
              <span>
                {t(
                  "Instant ticket & boarding alerts enabled",
                  "तुरंत टिकट और बोर्डिंग अलर्ट सक्रिय",
                )}
              </span>
            </div>
          </div>
        ) : (
          <>
            <div className="rb-contact-grid">
              <label className="rb-phone-field-label">
                <span>
                  {t("Phone", "मोबाइल नंबर")} <abbr title="required">*</abbr>
                </span>
                <div className="rb-phone-joined">
                  <span className="rb-country-box">+91 (IND)</span>
                  <input
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    placeholder="8010097706"
                    {...register("phone", {
                      onChange: (e) => {
                        const clean = normalizePhone(e.target.value);
                        if (
                          clean !== e.target.value &&
                          e.target.value.length > 10
                        ) {
                          setValue("phone", clean, { shouldDirty: true });
                        }
                      },
                    })}
                    aria-invalid={!!errors.phone}
                  />
                </div>
                {errors.phone && (
                  <small className="field-error" role="alert">
                    {errors.phone.message}
                  </small>
                )}
              </label>

              <label>
                <span>
                  {t("Email ID", "ईमेल आईडी")} <abbr title="required">*</abbr>
                </span>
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
                <span>
                  {t("State of Residence", "निवास राज्य")}{" "}
                  <small className="muted">
                    ({t("Required for GST Tax Invoicing", "जीएसटी चालान के लिए")}
                    )
                  </small>
                </span>
                <select {...register("state")}>
                  <option value="">
                    {t("Select state of residence", "राज्य चुनें")}
                  </option>
                  {INDIAN_STATES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                <span>
                  {t("Contact name", "संपर्क नाम")}{" "}
                  <small className="muted">({t("Optional", "वैकल्पिक")})</small>
                </span>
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
            </div>

            <label className="rb-gst-toggle">
              <input
                type="checkbox"
                checked={rememberContact}
                onChange={(e) => setRememberContact(e.target.checked)}
                disabled={disabled}
              />
              <span>
                {t(
                  "Save contact details to my profile for faster future bookings",
                  "भविष्य की तेज़ बुकिंग के लिए संपर्क विवरण मेरी प्रोफ़ाइल में सहेजें",
                )}
              </span>
            </label>
          </>
        )}
      </fieldset>

      {saved.isError && (
        <Problem error={saved.error} retry={() => void saved.refetch()} />
      )}

      {/* Co-Travellers Quick Selection Panel */}
      <section className="rb-form-card stack rb-cotravellers-card">
        <div className="rb-card-head-row">
          <div>
            <strong className="rb-cotravellers-title">
              <Users size={16} aria-hidden />
              {t("Co-Travellers", "सह-यात्री")}
            </strong>
            <small className="muted">
              {selectedSavedCount}/{seats.length}{" "}
              {seats.length === 1
                ? t("passenger selected", "यात्री चयनित")
                : t("passengers selected", "यात्री चयनित")}
            </small>
          </div>
          <button
            type="button"
            className="button secondary pill-btn rb-add-pax-btn"
            disabled={disabled}
            onClick={() => {
              setAddTravellerError(null);
              setAddTravellerOpen((v) => !v);
            }}
          >
            <Plus size={14} aria-hidden />
            <span>{t("Add Passenger", "यात्री जोड़ें")}</span>
          </button>
        </div>

        {addTravellerOpen && (
          <div className="rb-quick-add-pax">
            <div className="three-cols">
              <label>
                {t("Full name", "पूरा नाम")}
                <input
                  value={newTravellerName}
                  onChange={(e) => setNewTravellerName(e.target.value)}
                  placeholder="e.g. Priya Verma"
                  disabled={addTravellerBusy}
                />
              </label>
              <label>
                {t("Age", "उम्र")}
                <input
                  type="number"
                  min={1}
                  max={120}
                  value={newTravellerAge}
                  onChange={(e) => setNewTravellerAge(e.target.value)}
                  placeholder="28"
                  disabled={addTravellerBusy}
                />
              </label>
              <div className="ab-gender-field">
                <span className="ab-field-title">{t("Gender", "लिंग")}</span>
                <div className="ab-gender-pills">
                  {passengerGenders.map((g) => (
                    <button
                      key={g}
                      type="button"
                      className={
                        newTravellerGender === g
                          ? "rb-gender-radio active"
                          : "rb-gender-radio"
                      }
                      onClick={() => setNewTravellerGender(g)}
                      disabled={addTravellerBusy}
                    >
                      <span>{genderLabels[g]}</span>
                      <span className="rb-radio-ring" aria-hidden />
                    </button>
                  ))}
                </div>
              </div>
            </div>
            {addTravellerError && (
              <small className="field-error" role="alert">
                {addTravellerError}
              </small>
            )}
            <div className="rb-quick-add-actions">
              <button
                type="button"
                className="button secondary pill-btn"
                onClick={() => setAddTravellerOpen(false)}
                disabled={addTravellerBusy}
              >
                {t("Cancel", "रद्द करें")}
              </button>
              <button
                type="button"
                className="button primary pill-btn"
                onClick={() => void handleQuickAddTraveller()}
                disabled={addTravellerBusy}
              >
                {addTravellerBusy
                  ? t("Saving…", "सहेज रहे हैं…")
                  : t("Save & Select", "सहेजें और चुनें")}
              </button>
            </div>
          </div>
        )}

        {saved.data?.length ? (
          <div className="rb-cotravellers-list">
            {saved.data.map((person) => {
              const checked = Object.values(assignedSavedIds).includes(
                person.id,
              );
              const paxAge = ageOf(person.dateOfBirth, person.age);
              return (
                <button
                  key={person.id}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  disabled={disabled}
                  className={
                    checked
                      ? "rb-cotraveller-chip active"
                      : "rb-cotraveller-chip"
                  }
                  onClick={() => toggleCoTraveller(person)}
                >
                  <span className="rb-cotraveller-check" aria-hidden>
                    {checked && <Check size={12} />}
                  </span>
                  <span className="rb-cotraveller-meta">
                    <strong>{person.name}</strong>
                    <small>
                      {person.gender === "F"
                        ? t("Female", "महिला")
                        : person.gender === "M"
                          ? t("Male", "पुरुष")
                          : t("Other", "अन्य")}
                      {Number.isFinite(paxAge) ? `, ${paxAge} yrs` : ""}
                    </small>
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <p className="muted rb-card-sub">
            {t(
              "Save frequent travellers once and select them with a single tap.",
              "अक्सर यात्रा करने वाले यात्रियों को सहेजें और एक टैप में चुनें।",
            )}
          </p>
        )}
      </section>

      {/* Passenger Details (base fare only, NO taxes shown) */}
      {seats.map((seat, i) => {
        const issues = errors.passengers?.[i];
        const restrictedGender =
          seat.seat_status === 3 ? "F" : seat.seat_status === 2 ? "M" : null;
        const currentGender = watchedPassengers?.[i]?.gender;
        const seatBaseFare = displaySeatFare(seat);

        return (
          <fieldset
            className="rb-form-card stack"
            key={seat.seat_no}
            disabled={disabled}
          >
            <legend>
              {t(`Passenger ${i + 1}`, `यात्री ${i + 1}`)} ·{" "}
              <span className="rb-seat-pill">
                {t("Seat", "सीट")} {seat.seat_no},{" "}
                {seat.deck === 2
                  ? t("Upper Deck", "ऊपरी डेक")
                  : t("Lower Deck", "निचला डेक")}
              </span>{" "}
              · {fare(seatBaseFare)}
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
                    value={assignedSavedIds[i] ?? ""}
                    onChange={(event) => {
                      const person = saved.data.find(
                        (row) => row.id === event.target.value,
                      );
                      if (!person) {
                        setAssignedSavedIds((prev) => {
                          const next = { ...prev };
                          delete next[i];
                          return next;
                        });
                        return;
                      }
                      assignSavedPassengerToSeat(person, i);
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
                <span>
                  {t("Name", "नाम")} <abbr title="required">*</abbr>
                </span>
                <input
                  placeholder={t("Enter your Name", "पूरा नाम दर्ज करें")}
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
                <span>
                  {t("Age", "उम्र")} <abbr title="required">*</abbr>
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="120"
                  placeholder={t("Enter Age", "उम्र दर्ज करें")}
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
                <span className="ab-field-title">
                  {t("Gender", "लिंग")} <abbr title="required">*</abbr>
                </span>
                <div
                  className="rb-gender-radio-group"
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
                          checked ? "rb-gender-radio active" : "rb-gender-radio"
                        }
                        onClick={() =>
                          setValue(`passengers.${i}.gender`, key, {
                            shouldValidate: true,
                            shouldDirty: true,
                          })
                        }
                      >
                        <span>{genderLabels[key]}</span>
                        <span className="rb-radio-ring" aria-hidden />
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

      <label className="rb-gst-toggle rb-save-pax-opt">
        <input
          type="checkbox"
          checked={saveNewPassengers}
          onChange={(e) => setSaveNewPassengers(e.target.checked)}
          disabled={disabled}
        />
        <span>
          {t(
            "Save new passenger details to Co-Travellers for future bookings",
            "भविष्य की बुकिंग के लिए नए यात्रियों का विवरण सहेजें",
          )}
        </span>
      </label>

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
              GSTIN *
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
              {t("Business Name", "कंपनी का नाम")} *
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

      <p className="rb-legal-accept muted">
        {t(
          "By clicking 'Continue booking', I accept",
          "आगे बढ़कर, मैं स्वीकार करता/करती हूँ",
        )}{" "}
        <Link href="/cancellation-policy">
          {t("Terms & conditions", "नियम और शर्तें")}
        </Link>{" "}
        ·{" "}
        <Link href="/cancellation-policy">
          {t("Privacy policy", "गोपनीयता नीति")}
        </Link>
      </p>
    </form>
  );
}
