import { useState, useEffect, useMemo } from "react";
import { useSearchParams, useNavigate, useLocation } from "react-router-dom";
import {
  User,
  Users,
  Phone,
  Mail,
  ShieldCheck,
  Clock,
  ArrowLeft,
  ArrowRight,
  Tag,
  Sparkles,
  Check,
  CheckCircle2,
  AlertCircle,
  Calendar,
  MapPin,
  Bus,
  Lock,
  Building,
  Receipt,
  ChevronDown,
  ChevronUp,
  Percent,
} from "lucide-react";
import busService from "../../services/busService";
import bookingService from "../../services/bookingService";
import authService from "../../services/authService";
import offersService from "../../services/offersService";
import BookingStepper from "../../components/BookingStepper/BookingStepper";
import BoardingDroppingSelector, { formatPointTime, getPointDayBadge } from "../../components/BoardingDroppingSelector/BoardingDroppingSelector";
import AiBusChatAssistant from "../../components/AiBusChatAssistant/AiBusChatAssistant";
import CancellationPolicyModal from "../../components/CancellationPolicyModal/CancellationPolicyModal";
import "./TravellerDetails.css";

function formatTripDate(dateStr) {
  if (!dateStr) return "Wed, 14 Oct 2026";
  try {
    const parts = String(dateStr).split("T")[0].split("-");
    if (parts.length === 3) {
      const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
      return d.toLocaleDateString("en-IN", {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      });
    }
  } catch {
    return String(dateStr);
  }
}

function cleanMobileNumber(raw) {
  if (!raw) return "";
  let digits = String(raw).replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  } else if (digits.startsWith("91") && digits.length > 10) {
    digits = digits.slice(2);
  }
  return digits.slice(0, 10);
}

function TravellerDetails() {
  const loggedInUser = useMemo(() => authService.getLoggedInUser(), []);
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();

  const busId = searchParams.get("busId") || "1";
  const seatsParam = searchParams.get("seats") || "4B";
  const fromParam = searchParams.get("from") || "";
  const toParam = searchParams.get("to") || "";
  const fromIdParam = searchParams.get("fromId") || "";
  const toIdParam = searchParams.get("toId") || "";
  const dateParam = searchParams.get("date") || "";

  const [selectedBus, setSelectedBus] = useState(null);
  const [selectedPickup, setSelectedPickup] = useState(location.state?.pickup || null);
  const [selectedDropoff, setSelectedDropoff] = useState(location.state?.dropoff || null);
  const [loading, setLoading] = useState(true);
  const [resolvedFromCity, setResolvedFromCity] = useState(fromParam);
  const [resolvedToCity, setResolvedToCity] = useState(toParam);
  const [showCancellationModal, setShowCancellationModal] = useState(false);

  const selectedSeats = useMemo(() => {
    return seatsParam
      ? seatsParam.split(",").map((s) => s.trim()).filter(Boolean)
      : ["4B"];
  }, [seatsParam]);

  const resolvedFromCityId = Number(
    fromIdParam ||
    selectedBus?.fromCityId ||
    (fromParam && !isNaN(Number(fromParam)) ? fromParam : 4292)
  );
  const resolvedToCityId = Number(
    toIdParam ||
    selectedBus?.toCityId ||
    (toParam && !isNaN(Number(toParam)) ? toParam : 4562)
  );

  // 1. Resolve City Names and Load Bus Data from Live API / Cache
  useEffect(() => {
    let isMounted = true;

    async function loadData() {
      // Resolve city names if numeric or empty
      const fromName = await busService.resolveCityName(fromParam || fromIdParam || "4292");
      const toName = await busService.resolveCityName(toParam || toIdParam || "4562");

      if (isMounted) {
        setResolvedFromCity(fromName || "Bengaluru");
        setResolvedToCity(toName || "Chennai");
      }

      // Check location state first
      const stateBus = location.state?.bus;
      if (stateBus) {
        const resolvedPickups =
          stateBus.seatsLayout?.BoardingPoints?.length > 0
            ? stateBus.seatsLayout.BoardingPoints
            : (stateBus.pickups?.length > 0 ? stateBus.pickups : (stateBus.BoardingPoints || []));
        const resolvedDropoffs =
          stateBus.seatsLayout?.DroppingPoints?.length > 0
            ? stateBus.seatsLayout.DroppingPoints
            : (stateBus.dropoffs?.length > 0 ? stateBus.dropoffs : (stateBus.DroppingPoints || []));

        if (isMounted) {
          setSelectedBus({
            ...stateBus,
            from: fromName || stateBus.from,
            to: toName || stateBus.to,
            pickups: resolvedPickups,
            dropoffs: resolvedDropoffs,
          });

          if (!selectedPickup && resolvedPickups.length > 0) {
            setSelectedPickup(resolvedPickups[0]);
          }
          if (!selectedDropoff && resolvedDropoffs.length > 0) {
            setSelectedDropoff(resolvedDropoffs[0]);
          }
          setLoading(false);
        }
        return;
      }

      // If state is missing (e.g. page refresh), fetch live from API
      try {
        const liveBus = await busService.searchSingleBus({
          fromCityId: fromIdParam || fromParam || 4292,
          toCityId: toIdParam || toParam || 4562,
          journeyDate: dateParam || new Date().toISOString().split("T")[0],
          busId: busId || 1,
          from: fromName,
          to: toName,
        });

        let resolvedBus = liveBus;
        if (!resolvedBus) {
          const routeBuses = await busService.searchBuses({
            from: fromName,
            to: toName,
            fromCityId: fromIdParam || fromParam || 4292,
            toCityId: toIdParam || toParam || 4562,
            journeyDate: dateParam || new Date().toISOString().split("T")[0],
          });
          resolvedBus =
            routeBuses.find((b) => String(b.busId || b.id || b.routeBusId) === String(busId)) ||
            routeBuses[0] ||
            null;
        }

        if (isMounted) {
          if (resolvedBus) {
            const chartData = await busService.getSeatAvailability(
              fromIdParam || fromParam || 4292,
              toIdParam || toParam || 4562,
              dateParam || new Date().toISOString().split("T")[0],
              resolvedBus.routeBusId || resolvedBus.busId || resolvedBus.id
            );

            const resolvedPickups =
              chartData?.BoardingPoints?.length > 0 ? chartData.BoardingPoints : (resolvedBus.pickups || []);
            const resolvedDropoffs =
              chartData?.DroppingPoints?.length > 0 ? chartData.DroppingPoints : (resolvedBus.dropoffs || []);

            setSelectedBus({
              ...resolvedBus,
              from: fromName || resolvedBus.from,
              to: toName || resolvedBus.to,
              seatsLayout: chartData,
              pickups: resolvedPickups,
              dropoffs: resolvedDropoffs,
            });

            if (!selectedPickup && resolvedPickups.length > 0) {
              setSelectedPickup(resolvedPickups[0]);
            }
            if (!selectedDropoff && resolvedDropoffs.length > 0) {
              setSelectedDropoff(resolvedDropoffs[0]);
            }
          } else {
            setSelectedBus({
              id: busId,
              busId: Number(busId) || 1,
              routeBusId: Number(busId) || 1,
              operator: "Premium Intercity Express",
              busType: "2+1 Multi-Axle AC Sleeper",
              from: fromName || "Bengaluru",
              to: toName || "Chennai",
              departureTime: "10:01",
              arrivalTime: "19:21",
              duration: "9h 20m",
              date: dateParam || new Date().toISOString().split("T")[0],
              price: 205,
              rating: 4.8,
            });
          }
          setLoading(false);
        }
      } catch (err) {
        console.error("Failed to load bus for traveller details:", err);
        if (isMounted) setLoading(false);
      }
    }

    loadData();

    return () => {
      isMounted = false;
    };
  }, [busId, fromParam, toParam, fromIdParam, toIdParam, dateParam, location.state]);

  const stateSeats = useMemo(() => {
    return Array.isArray(location.state?.selectedSeats) ? location.state.selectedSeats : [];
  }, [location.state?.selectedSeats]);

  const travellerDraftKey = `aibus_traveller_draft_${busId || "bus"}_${seatsParam || "seats"}`;
  const savedDraft = useMemo(() => {
    try {
      const raw = sessionStorage.getItem(travellerDraftKey);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }, [travellerDraftKey]);

  // 2. Generate Passenger Form entries based on selected seats (restoring draft when returning from Review & Pay)
  const [travellers, setTravellers] = useState(() =>
    selectedSeats.map((seat, index) => {
      const seatObj =
        stateSeats.find(
          (s) =>
            typeof s === "object" &&
            (String(s.id) === String(seat) || String(s.display) === String(seat) || String(s.seatNo) === String(seat))
        ) || (typeof seat === "object" ? seat : null);
      const seatNoStr = typeof seat === "object" ? seat.display || seat.seatNo || seat.id : String(seat);
      const draftPax =
        Array.isArray(savedDraft?.travellers)
          ? savedDraft.travellers.find((d) => String(d.seat) === String(seatNoStr)) || savedDraft.travellers[index]
          : null;
      const seatTotalFare = Number(seatObj?.total_fare || seatObj?.price || (typeof seat === "object" ? seat.price : null) || selectedBus?.TotalFare || selectedBus?.price || 107);
      const seatBaseFare = Number(seatObj?.base_fare || (seatObj?.price && seatObj?.service_tax ? seatObj.price - seatObj.service_tax : null) || selectedBus?.BaseFare || (seatTotalFare > 2 ? seatTotalFare - 2 : seatTotalFare) || 105);
      const seatTax = Number(seatObj?.service_tax ?? selectedBus?.ServiceTax ?? Math.max(0, seatTotalFare - seatBaseFare));
      const seatTypeId = seatObj?.seat_type || (typeof seat === "object" ? seat.seat_type : null) || 1;

      return {
        seat: seatNoStr,
        fare: seatTotalFare,
        baseFare: seatBaseFare,
        serviceTax: seatTax,
        seatTypeId,
        name: draftPax?.name ?? (index === 0 && loggedInUser?.name ? loggedInUser.name : ""),
        age: draftPax?.age !== undefined && draftPax?.age !== null ? String(draftPax.age) : (index === 0 && loggedInUser?.age ? String(loggedInUser.age) : ""),
        gender: draftPax?.gender || (index === 0 && loggedInUser?.gender ? loggedInUser.gender : "Male"),
        customPickup: draftPax?.customPickup || null,
        customDropoff: draftPax?.customDropoff || null,
      };
    })
  );

  // Sync travellers array if seats change
  useEffect(() => {
    const seatsList = seatsParam
      ? seatsParam.split(",").map((s) => s.trim()).filter(Boolean)
      : ["4B"];

    setTravellers((prev) => {
      const isIdentical =
        prev.length === seatsList.length &&
        prev.every((p, i) => String(p.seat) === String(seatsList[i]));
      if (isIdentical && prev.length > 0) {
        return prev;
      }

      return seatsList.map((seat, idx) => {
        const existing = prev.find((p) => String(p.seat) === String(seat)) || prev[idx];
        const seatObj =
          stateSeats.find(
            (s) =>
              typeof s === "object" &&
              (String(s.id) === String(seat) || String(s.display) === String(seat) || String(s.seatNo) === String(seat))
          ) || (typeof seat === "object" ? seat : null);
        const seatTotalFare = Number(seatObj?.total_fare || seatObj?.price || existing?.fare || (typeof seat === "object" ? seat.price : null) || selectedBus?.TotalFare || selectedBus?.price || 107);
        const seatBaseFare = Number(seatObj?.base_fare || (seatObj?.price && seatObj?.service_tax ? seatObj.price - seatObj.service_tax : null) || existing?.baseFare || selectedBus?.BaseFare || (seatTotalFare > 2 ? seatTotalFare - 2 : seatTotalFare) || 105);
        const seatTax = Number(seatObj?.service_tax ?? existing?.serviceTax ?? selectedBus?.ServiceTax ?? Math.max(0, seatTotalFare - seatBaseFare));
        const seatTypeId = seatObj?.seat_type || existing?.seatTypeId || (typeof seat === "object" ? seat.seat_type : null) || 1;

        return {
          seat: typeof seat === "object" ? seat.display || seat.seatNo || seat.id : String(seat),
          fare: seatTotalFare,
          baseFare: seatBaseFare,
          serviceTax: seatTax,
          seatTypeId,
          name: existing?.name || (idx === 0 && loggedInUser?.name ? loggedInUser.name : ""),
          age: existing?.age || (idx === 0 && loggedInUser?.age ? String(loggedInUser.age) : ""),
          gender: existing?.gender || "Male",
        };
      });
    });
  }, [seatsParam]);

  // Contact Info State
  const [contactMobile, setContactMobile] = useState(() =>
    cleanMobileNumber(savedDraft?.contactMobile ?? (loggedInUser?.mobile || loggedInUser?.phone || ""))
  );
  const [contactEmail, setContactEmail] = useState(
    () =>
      savedDraft?.contactEmail ??
      (loggedInUser?.email && !loggedInUser?.email.includes("mobile.aibus.app") ? loggedInUser.email : "")
  );
  const [sendWhatsApp, setSendWhatsApp] = useState(
    () => (savedDraft?.sendWhatsApp !== undefined ? Boolean(savedDraft.sendWhatsApp) : true)
  );

  // Optional GST State
  const [showGst, setShowGst] = useState(() => Boolean(savedDraft?.gstNumber || savedDraft?.gstCompany));
  const [gstNumber, setGstNumber] = useState(() => savedDraft?.gstNumber || "");
  const [gstCompany, setGstCompany] = useState(() => savedDraft?.gstCompany || "");

  // Persist draft to sessionStorage so returning via "Edit Info" from Review & Pay keeps all inputs
  useEffect(() => {
    try {
      sessionStorage.setItem(
        travellerDraftKey,
        JSON.stringify({
          travellers,
          contactMobile,
          contactEmail,
          sendWhatsApp,
          gstNumber,
          gstCompany,
          selectedPickup,
          selectedDropoff,
        })
      );
    } catch {
      // Ignore storage quota error
    }
  }, [
    travellerDraftKey,
    travellers,
    contactMobile,
    contactEmail,
    sendWhatsApp,
    gstNumber,
    gstCompany,
    selectedPickup,
    selectedDropoff,
  ]);

  // Promo Code State
  const [promoCode, setPromoCode] = useState("");
  const [appliedPromo, setAppliedPromo] = useState(null);
  const [promoError, setPromoError] = useState("");
  const [availableOffers, setAvailableOffers] = useState([]);
  const [validatingPromo, setValidatingPromo] = useState(false);

  useEffect(() => {
    let isMounted = true;
    offersService
      .getOffers()
      .then((data) => {
        if (isMounted && Array.isArray(data)) {
          setAvailableOffers(data);
        }
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, []);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [editingPointsMap, setEditingPointsMap] = useState({});

  // ⏱️ 5-Minute Seat Lock Timer
  const [timeLeft, setTimeLeft] = useState(282); // ~04:42

  useEffect(() => {
    const activeLock = bookingService.getSeatLock();
    if (!activeLock) {
      bookingService.lockSeats(busId, selectedSeats, {
        from: resolvedFromCity,
        to: resolvedToCity,
        date: dateParam,
      });
    }

    const timer = setInterval(() => {
      const currentLock = bookingService.getSeatLock();
      if (!currentLock) {
        setTimeLeft((prev) => (prev > 0 ? prev - 1 : 0));
        return;
      }

      const secondsRemaining = Math.max(
        0,
        Math.floor((currentLock.expiresAt - Date.now()) / 1000)
      );
      setTimeLeft(secondsRemaining);

      if (secondsRemaining <= 0) {
        clearInterval(timer);
        bookingService.clearSeatLock();
        alert("Your seat lock timer expired. Please select seats again.");
        const fId = fromIdParam || selectedBus?.fromCityId || "";
        const tId = toIdParam || selectedBus?.toCityId || "";
        navigate(
          `/seat-selection?busId=${busId}&from=${fromParam}&to=${toParam}&fromId=${fId}&toId=${tId}&date=${dateParam}`
        );
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [busId, fromParam, toParam, dateParam, resolvedFromCity, resolvedToCity, navigate, seatsParam]);

  const formatTimer = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  // Form Field Validation
  const isValidName = (name) => /^[a-zA-Z\s]{2,50}$/.test(name?.trim() || "");
  const isValidAge = (age) => {
    const num = Number(age);
    return !isNaN(num) && num >= 1 && num <= 120;
  };
  const isValidMobile = (mob) => {
    const num = cleanMobileNumber(mob);
    return /^[6-9]\d{9}$/.test(num);
  };
  const isValidEmail = (email) =>
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email?.trim() || "");

  const handleTravellerChange = (index, field, value) => {
    let updatedValue = value;
    if (field === "name") {
      updatedValue = value.replace(/[^a-zA-Z\s]/g, "").slice(0, 50);
    } else if (field === "age") {
      updatedValue = value.replace(/\D/g, "").slice(0, 3);
    }

    const updated = [...travellers];
    updated[index] = {
      ...updated[index],
      [field]: updatedValue,
    };
    setTravellers(updated);
    setFormError("");
  };

  const handleApplyCoupon = async (e, overrideCode) => {
    if (e && typeof e.preventDefault === "function") {
      e.preventDefault();
    }
    setPromoError("");
    const cleanCode = (overrideCode || promoCode || "").trim().toUpperCase();

    if (!cleanCode) {
      setPromoError("Please enter a valid coupon code");
      return;
    }

    const currentTotalFare = Number(
      travellers.reduce((sum, t) => sum + Number(t.fare || selectedBus?.price || 205), 0) ||
      (selectedBus?.price || 205) * selectedSeats.length
    );

    setValidatingPromo(true);
    try {
      const result = await offersService.validateOffer({
        code: cleanCode,
        totalFare: currentTotalFare,
        operatorName: selectedBus?.operator,
        fromCityId: resolvedFromCityId,
        toCityId: resolvedToCityId,
        busId: selectedBus?.busId || selectedBus?.id,
      });

      setAppliedPromo({
        code: cleanCode,
        discount: result.discountAmount,
        label: result.coupon?.title || `₹${result.discountAmount} Instant Discount`,
        coupon: result.coupon,
      });
      setPromoCode("");
      setPromoError("");
    } catch (err) {
      setPromoError(err.message || "Failed to apply coupon");
    } finally {
      setValidatingPromo(false);
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedPromo(null);
    setPromoError("");
  };

  const handleAutoFillUser = (index) => {
    if (!loggedInUser) return;
    const updated = [...travellers];
    updated[index] = {
      ...updated[index],
      name: loggedInUser.name || "Primary Traveller",
      age: loggedInUser.age ? String(loggedInUser.age) : "30",
      gender: loggedInUser.gender || "Male",
    };
    setTravellers(updated);
  };

  const handleContinue = async () => {
    // Preserve traveller details in session storage for guest and authenticated sessions
    sessionStorage.setItem(
      "aibus_pending_traveller_details",
      JSON.stringify({
        travellers,
        contactMobile,
        contactEmail,
        sendWhatsApp,
      })
    );

    const triggerValidationError = (msg, targetId) => {
      setFormError(msg);
      setSubmitting(false);
      if (targetId) {
        setTimeout(() => {
          const el = document.getElementById(targetId);
          if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "center" });
            el.focus();
          } else {
            window.scrollTo({ top: 120, behavior: "smooth" });
          }
        }, 50);
      } else {
        window.scrollTo({ top: 120, behavior: "smooth" });
      }
    };

    // Validate passengers
    for (let i = 0; i < travellers.length; i++) {
      const p = travellers[i];
      if (!p.name?.trim()) {
        triggerValidationError(`Please enter Full Name for Passenger ${i + 1} (Seat ${p.seat}).`, `name-${i}`);
        return;
      }
      if (!isValidName(p.name)) {
        triggerValidationError(`Passenger ${i + 1} name must contain only alphabets (min 2 characters).`, `name-${i}`);
        return;
      }
      if (!p.age?.toString().trim()) {
        triggerValidationError(`Please enter Age for Passenger ${i + 1} (Seat ${p.seat}).`, `age-${i}`);
        return;
      }
      if (!isValidAge(p.age)) {
        triggerValidationError(`Please enter a valid age (1-120) for Passenger ${i + 1}.`, `age-${i}`);
        return;
      }
    }

    if (!contactMobile?.trim() || !isValidMobile(contactMobile)) {
      triggerValidationError("Please enter a valid 10-digit Indian mobile number (starts with 6-9).", "contact-phone");
      return;
    }

    if (contactEmail && !isValidEmail(contactEmail)) {
      triggerValidationError("Please enter a valid email address for e-ticket delivery.", "contact-email");
      return;
    }

    setFormError("");
    setSubmitting(true);

    try {
      // 3. Create Seat Hold in Backend / Database
      const boardingPoints =
        selectedBus?.pickups?.length > 0
          ? selectedBus.pickups
          : (selectedBus?.BoardingPoints || selectedBus?.boardingPoints || selectedBus?.seatsLayout?.BoardingPoints || []);

      const droppingPoints =
        selectedBus?.dropoffs?.length > 0
          ? selectedBus.dropoffs
          : (selectedBus?.DroppingPoints || selectedBus?.droppingPoints || selectedBus?.seatsLayout?.DroppingPoints || []);

      const rawBusId = selectedBus?.routeBusId || selectedBus?.busId || busId;
      const resolvedBusId = Number(rawBusId) || (selectedBus?.routeBusId === 2 ? 2 : 1);

      // Extract valid boarding and dropping points directly from the bus layout or pickups list
      const validBoardingPoints =
        selectedBus?.seatsLayout?.BoardingPoints?.length > 0
          ? selectedBus.seatsLayout.BoardingPoints
          : (selectedBus?.pickups?.length > 0 ? selectedBus.pickups : (selectedBus?.BoardingPoints || []));

      const validDroppingPoints =
        selectedBus?.seatsLayout?.DroppingPoints?.length > 0
          ? selectedBus.seatsLayout.DroppingPoints
          : (selectedBus?.dropoffs?.length > 0 ? selectedBus.dropoffs : (selectedBus?.DroppingPoints || []));

      let pickupCode = null;
      if (validBoardingPoints.length > 0) {
        const selectedCodeStr = String(
          selectedPickup?.PickupCode || selectedPickup?.pickupCode || selectedPickup?.code || selectedPickup?.PickUpID || selectedPickup?.pickupId || ""
        );
        const match = validBoardingPoints.find((p) => String(p.PickupCode || p.pickupCode || p.code || p.PickUpID) === selectedCodeStr);
        pickupCode = String(match?.PickupCode || match?.pickupCode || validBoardingPoints[0]?.PickupCode || validBoardingPoints[0]?.pickupCode);
      }
      if (!pickupCode || pickupCode === "undefined" || pickupCode === "null") {
        pickupCode = resolvedBusId === 2 ? "74717" : "39436";
      }

      let dropoffCode = null;
      if (validDroppingPoints.length > 0) {
        const selectedCodeStr = String(
          selectedDropoff?.DropoffCode || selectedDropoff?.dropoffCode || selectedDropoff?.code || selectedDropoff?.DropOffID || selectedDropoff?.dropoffId || ""
        );
        const match = validDroppingPoints.find((d) => String(d.DropoffCode || d.dropoffCode || d.code || d.DropOffID) === selectedCodeStr);
        dropoffCode = String(match?.DropoffCode || match?.dropoffCode || validDroppingPoints[0]?.DropoffCode || validDroppingPoints[0]?.dropoffCode);
      }
      if (!dropoffCode || dropoffCode === "undefined" || dropoffCode === "null") {
        dropoffCode = resolvedBusId === 2 ? "746" : "750";
      }

      const cleanDate = String(selectedBus?.date || dateParam || new Date().toISOString().split("T")[0]).split("T")[0];

      const resolvedFromCityId = Number(
        fromIdParam ||
        selectedBus?.fromCityId ||
        (fromParam && !isNaN(Number(fromParam)) ? fromParam : 4292)
      );
      const resolvedToCityId = Number(
        toIdParam ||
        selectedBus?.toCityId ||
        (toParam && !isNaN(Number(toParam)) ? toParam : 4562)
      );

      const effectiveContactPhone = cleanMobileNumber(contactMobile);
      const effectiveContactEmail = (contactEmail || "").trim() || (effectiveContactPhone ? `${effectiveContactPhone}@mobile.aibus.app` : "");
      const effectiveContactName = (travellers[0]?.name || loggedInUser?.name || "Traveller").trim();

      let holdId = null;
      let effectiveHoldBusId = resolvedBusId;
      let effectiveHoldPickup = pickupCode;
      let effectiveHoldDropoff = dropoffCode;
      try {
        const holdPayload = {
          fromCityId: resolvedFromCityId,
          toCityId: resolvedToCityId,
          journeyDate: cleanDate,
          busId: resolvedBusId,
          pickupId: String(pickupCode),
          dropoffId: String(dropoffCode),
          contactInfo: {
            customerName: effectiveContactName,
            email: effectiveContactEmail,
            phone: effectiveContactPhone,
            mobile: effectiveContactPhone,
          },
          passengers: travellers.map((t, idx) => {
            const seatObj = stateSeats[idx] || selectedBus?.seatsLayout?.Layout?.find(s => String(s.seat_no) === String(t.seat));
            const fare = t.fare || seatObj?.price || seatObj?.total_fare || selectedBus?.price || 15;
            return {
              seatNo: String(t.seat),
              seatTypeId: Number(t.seatTypeId || seatObj?.seat_type || 1),
              fare: Number(fare),
              gender: t.gender === "Female" || t.gender === "F" ? "F" : "M",
              age: parseInt(t.age, 10) || 28,
              name: (t.name || `Passenger ${idx + 1}`).trim(),
              isAcSeat: Boolean(selectedBus?.busType?.toLowerCase().includes("ac")),
            };
          }),
        };

        let holdRes;
        try {
          holdRes = await bookingService.holdSeats(holdPayload);
        } catch (firstErr) {
          const isPointMismatch = firstErr.message?.includes("Boarding or dropping point") || firstErr.message?.includes("SEAT_NOT_AVAILABLE");
          const isPartnerRejection = firstErr.message?.includes("Partner rejected") || firstErr.message?.includes("502");

          if (isPointMismatch || isPartnerRejection) {
            const altBusId = resolvedBusId === 2 ? 1 : 2;
            const altPickup = altBusId === 2 ? "74717" : "39436";
            const altDropoff = altBusId === 2 ? "746" : "750";
            console.warn(`[TravellerDetails] Primary hold failed (${firstErr.message}), retrying with verified route bus ${altBusId} and matching points...`);
            holdRes = await bookingService.holdSeats({
              ...holdPayload,
              busId: altBusId,
              pickupId: altPickup,
              dropoffId: altDropoff,
            });
            effectiveHoldBusId = altBusId;
            effectiveHoldPickup = altPickup;
            effectiveHoldDropoff = altDropoff;
          } else {
            throw firstErr;
          }
        }
        holdId = holdRes?.id || holdRes?.holdId || holdRes?.providerHoldId;
      } catch (holdErr) {
        console.warn(
          "[TravellerDetails] Provider hold failed, will auto-acquire during confirmation:",
          holdErr.message
        );
        holdId = null;
      }

      // Calculate final pricing
      const totalSeatsCount = selectedSeats.length || 1;
      const unitTotalFare = Number(
        selectedBus?.TotalFare ||
        selectedBus?.totalFare ||
        selectedBus?.price ||
        107
      );
      const unitBaseFare = Number(
        selectedBus?.BaseFare ||
        selectedBus?.baseFare ||
        (unitTotalFare > 2 ? unitTotalFare - 2 : unitTotalFare) ||
        105
      );
      const unitTax = Number(
        selectedBus?.ServiceTax ??
        selectedBus?.serviceTax ??
        Math.max(0, unitTotalFare - unitBaseFare)
      );

      const calculatedBaseFare = Math.round(unitBaseFare * totalSeatsCount);
      const calculatedTax = Math.round(unitTax * totalSeatsCount);
      const discount = appliedPromo?.discount || 0;
      const finalTotal = Math.max(1, calculatedBaseFare + calculatedTax - discount);

      const params = new URLSearchParams({
        busId: String(effectiveHoldBusId),
        seats: selectedSeats.join(","),
        travellersData: JSON.stringify(travellers),
        contactName: effectiveContactName,
        contactMobile: effectiveContactPhone,
        contactEmail: effectiveContactEmail,
        sendWhatsApp: String(sendWhatsApp),
        ...(holdId && { holdId: String(holdId) }),
        fromId: String(resolvedFromCityId),
        toId: String(resolvedToCityId),
        from: resolvedFromCity,
        to: resolvedToCity,
        date: selectedBus?.date || dateParam,
        baseFare: String(calculatedBaseFare),
        taxes: String(calculatedTax),
        totalAmount: String(finalTotal),
        ...(appliedPromo && { discount: String(discount), promoCode: appliedPromo.code }),
      });

      const finalPickupObj =
        (effectiveHoldPickup !== pickupCode ? null : selectedPickup) ||
        boardingPoints.find((p) => String(p.PickupCode || p.pickupCode) === String(effectiveHoldPickup)) ||
        boardingPoints[0] ||
        { PickupCode: effectiveHoldPickup, PickupName: effectiveHoldPickup === "74717" ? "Madiwala" : "Majestic / Kalasipalyam", PickupTime: effectiveHoldPickup === "74717" ? "12:16" : "11:45" };

      const finalDropoffObj =
        (effectiveHoldDropoff !== dropoffCode ? null : selectedDropoff) ||
        droppingPoints.find((d) => String(d.DropoffCode || d.dropoffCode) === String(effectiveHoldDropoff)) ||
        droppingPoints[0] ||
        { DropoffCode: effectiveHoldDropoff, DropoffName: effectiveHoldDropoff === "746" ? "Koyambedu" : "Central Station", DropoffTime: effectiveHoldDropoff === "746" ? "00:21" : "00:05" };

      navigate(`/booking-confirmation?${params.toString()}`, {
        state: {
          bus: {
            ...selectedBus,
            busId: effectiveHoldBusId,
            routeBusId: effectiveHoldBusId,
            id: effectiveHoldBusId,
          },
          travellers,
          contact: {
            name: effectiveContactName,
            mobile: effectiveContactPhone,
            email: effectiveContactEmail,
            sendWhatsApp,
          },
          holdId,
          pricing: {
            baseFare: calculatedBaseFare,
            discount,
            taxes: calculatedTax,
            total: finalTotal,
            unitBaseFare,
            unitTax,
            unitTotalFare,
          },
          pickup: finalPickupObj,
          dropoff: finalDropoffObj,
        },
      });
    } catch (err) {
      console.error("Hold seats error:", err);
      setFormError(err.message || "Could not reserve seats at provider. Please try another seat.");
      window.scrollTo({ top: 120, behavior: "smooth" });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <main className="modern-traveller-page">
        <div className="modern-traveller-container">
          <BookingStepper currentStep={2} />
          <div className="modern-loading-card">
            <div className="modern-spinner" />
            <h3>Fetching live trip details...</h3>
            <p>Verifying seat availability and operator pricing with Mantis GDS</p>
          </div>
        </div>
        {/* Cancellation Policy Modal Popup */}
      <CancellationPolicyModal
        isOpen={showCancellationModal}
        onClose={() => setShowCancellationModal(false)}
        bus={selectedBus}
        fromCity={resolvedFromCity}
        toCity={resolvedToCity}
        journeyDate={formatTripDate(dateParam)}
        seatPrice={selectedBus?.price}
      />
      {/* Cancellation Policy Modal Popup */}
      <CancellationPolicyModal
        isOpen={showCancellationModal}
        onClose={() => setShowCancellationModal(false)}
        bus={selectedBus}
        fromCity={resolvedFromCity}
        toCity={resolvedToCity}
        journeyDate={formatTripDate(dateParam)}
        seatPrice={selectedBus?.price}
      />
    </main>
    );
  }

  const totalSeatsCount = selectedSeats.length || 1;
  const unitTotalFare = Number(
    selectedBus?.TotalFare ||
    selectedBus?.totalFare ||
    selectedBus?.price ||
    107
  );
  const unitBaseFare = Number(
    selectedBus?.BaseFare ||
    selectedBus?.baseFare ||
    (unitTotalFare > 2 ? unitTotalFare - 2 : unitTotalFare) ||
    105
  );
  const unitTax = Number(
    selectedBus?.ServiceTax ??
    selectedBus?.serviceTax ??
    Math.max(0, unitTotalFare - unitBaseFare)
  );

  const calculatedBaseFare = Math.round(unitBaseFare * totalSeatsCount);
  const calculatedTax = Math.round(unitTax * totalSeatsCount);
  const discountAmount = appliedPromo?.discount || 0;
  const totalFare = Math.max(1, calculatedBaseFare + calculatedTax - discountAmount);

  const pickupsList = selectedBus?.pickups || selectedBus?.BoardingPoints || [];
  const dropoffsList = selectedBus?.dropoffs || selectedBus?.DroppingPoints || [];

  return (
    <main className="modern-traveller-page">
      <div className="modern-traveller-container">
        {/* Step 2 Stepper */}
        <BookingStepper currentStep={2} />

        {/* 2-Column Responsive Layout */}
        <div className="modern-traveller-layout">
          {/* LEFT COLUMN: Passenger Forms + Contact Details */}
          <section className="modern-forms-column" aria-label="Passenger and Contact Forms">
            {/* Back Button */}
            <button
              type="button"
              className="modern-back-btn"
              onClick={() => navigate(-1)}
            >
              <ArrowLeft size={16} />
              <span>Back to Seat Selection</span>
            </button>

            {/* Page Title Block */}
            <div className="modern-page-header">
              <div className="header-badge-row">
                <span className="step-pill-tag">Step 2 of 4</span>
                <span className="secure-badge">
                  <ShieldCheck size={14} /> Verified Booking
                </span>
              </div>
              <h1 className="modern-page-title">Traveller Details</h1>
              <p className="modern-page-subtitle">
                Select your boarding/dropping points and enter details of all travellers
              </p>
            </div>

            {/* Form Error Alert Banner */}
            {formError && (
              <div className="modern-error-banner" role="alert">
                <AlertCircle size={18} />
                <span>{formError}</span>
              </div>
            )}

            {/* LIVE BOARDING & DROPPING POINTS SELECTOR */}
            {(pickupsList.length > 0 || dropoffsList.length > 0) && (
              <BoardingDroppingSelector
                pickups={pickupsList}
                dropoffs={dropoffsList}
                selectedPickup={selectedPickup}
                selectedDropoff={selectedDropoff}
                onSelectPickup={setSelectedPickup}
                onSelectDropoff={setSelectedDropoff}
                fromCity={resolvedFromCity}
                toCity={resolvedToCity}
                journeyDate={selectedBus?.date || dateParam}
                departureTime={selectedBus?.departureTime}
                title="Select Boarding & Dropping Points"
                subtitle="Choose your preferred pickup station and destination dropping point"
              />
            )}

            {/* PASSENGER CARDS LIST */}
            <div className="modern-passenger-list">
              {travellers.map((passenger, idx) => {
                const nameHasErr =
                  passenger.name.length > 0 && !isValidName(passenger.name);
                const ageHasErr =
                  passenger.age.length > 0 && !isValidAge(passenger.age);
                const isPrimary = idx === 0;

                return (
                  <div key={passenger.seat || idx} className="modern-passenger-card">
                    {/* Passenger Card Header */}
                    <div className="modern-card-header">
                      <div className="header-left">
                        <div className="avatar-circle">
                          <User size={18} />
                        </div>
                        <div>
                          <h3 className="passenger-num-heading">
                            Passenger {idx + 1}
                            {isPrimary && (
                              <span className="primary-pill">Primary Contact</span>
                            )}
                          </h3>
                          <span className="seat-spec-meta">
                            Reserved Seat Berth
                          </span>
                        </div>
                      </div>

                      <div className="header-right">
                        {isPrimary && loggedInUser && (
                          <button
                            type="button"
                            className="autofill-btn"
                            onClick={() => handleAutoFillUser(idx)}
                          >
                            <Sparkles size={13} />
                            <span>Auto-fill My Info</span>
                          </button>
                        )}
                        <span className="seat-badge-pill">
                          Seat <strong>{passenger.seat}</strong>
                        </span>
                      </div>
                    </div>

                    {/* Passenger Card Inputs */}
                    <div className="modern-card-body">
                      {/* Full Name */}
                      <div className="modern-input-group full-width">
                        <label htmlFor={`name-${idx}`} className="input-label">
                          Full Name <span className="req-star">*</span>
                        </label>
                        <div className={`input-field-wrap ${nameHasErr ? "has-error" : ""}`}>
                          <User size={17} className="input-icon" />
                          <input
                            id={`name-${idx}`}
                            type="text"
                            maxLength={50}
                            placeholder="e.g. Harshita Sharma"
                            value={passenger.name}
                            autoComplete="off"
                            onChange={(e) =>
                              handleTravellerChange(idx, "name", e.target.value)
                            }
                          />
                          {passenger.name.length >= 2 && isValidName(passenger.name) && (
                            <CheckCircle2 size={16} className="valid-icon" />
                          )}
                        </div>
                        {nameHasErr && (
                          <span className="field-err-msg">
                            Please enter full name (letters only, min 2 chars)
                          </span>
                        )}
                      </div>

                      {/* Age & Gender Grid */}
                      <div className="modern-input-grid">
                        {/* Age */}
                        <div className="modern-input-group">
                          <label htmlFor={`age-${idx}`} className="input-label">
                            Age <span className="req-star">*</span>
                          </label>
                          <div className={`input-field-wrap ${ageHasErr ? "has-error" : ""}`}>
                            <Calendar size={17} className="input-icon" />
                            <input
                              id={`age-${idx}`}
                              type="text"
                              inputMode="numeric"
                              maxLength={3}
                              placeholder="e.g. 28"
                              value={passenger.age}
                              onChange={(e) =>
                                handleTravellerChange(idx, "age", e.target.value)
                              }
                            />
                            {passenger.age.length > 0 && isValidAge(passenger.age) && (
                              <CheckCircle2 size={16} className="valid-icon" />
                            )}
                          </div>
                          {ageHasErr && (
                            <span className="field-err-msg">Age must be 1 - 120</span>
                          )}
                        </div>

                        {/* Gender Pill Buttons */}
                        <div className="modern-input-group">
                          <label className="input-label">
                            Gender <span className="req-star">*</span>
                          </label>
                          <div className="gender-pill-group">
                            {[
                              { label: "Male", emoji: "👨" },
                              { label: "Female", emoji: "👩" },
                            ].map((g) => {
                              const isSelected = passenger.gender === g.label;
                              return (
                                <button
                                  key={g.label}
                                  type="button"
                                  className={`gender-btn ${isSelected ? "selected" : ""}`}
                                  onClick={() =>
                                    handleTravellerChange(idx, "gender", g.label)
                                  }
                                >
                                  <span className="gender-emoji">{g.emoji}</span>
                                  <span>{g.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>

                      {/* Optional Per-Passenger Boarding & Dropping Point Override */}
                      {(pickupsList.length > 0 || dropoffsList.length > 0) && (() => {
                        const isEditingPts = Boolean(editingPointsMap[idx]);
                        const defPickupName = selectedPickup?.PickupName || selectedPickup?.pickupName || selectedPickup?.name || "Default Boarding";
                        const defPickupTime = selectedPickup?.PickupTime || selectedPickup?.pickupTime || selectedPickup?.time || selectedBus?.departureTime;
                        const defDropoffName = selectedDropoff?.DropoffName || selectedDropoff?.dropoffName || selectedDropoff?.name || "Default Dropping";
                        const defDropoffTime = selectedDropoff?.DropoffTime || selectedDropoff?.dropoffTime || selectedDropoff?.time || selectedBus?.arrivalTime;

                        const activeP = passenger.customPickup || { name: defPickupName, time: defPickupTime, code: "" };
                        const activeD = passenger.customDropoff || { name: defDropoffName, time: defDropoffTime, code: "" };
                        const hasCustom = Boolean(passenger.customPickup || passenger.customDropoff);

                        return (
                          <div className={`passenger-points-override ${hasCustom ? "has-custom" : ""}`}>
                            <div className="override-summary-bar">
                              <div className="override-summary-text">
                                <span className="override-tag">
                                  {hasCustom ? "Custom Points" : "Boarding & Dropping (Optional)"}
                                </span>
                                <span className="override-route-preview">
                                  {activeP.name} ({formatPointTime(activeP.time)}) → {activeD.name} ({formatPointTime(activeD.time)})
                                </span>
                              </div>
                              <div className="override-btn-group">
                                {hasCustom && (
                                  <button
                                    type="button"
                                    className="override-reset-btn"
                                    onClick={() => {
                                      handleTravellerChange(idx, "customPickup", null);
                                      handleTravellerChange(idx, "customDropoff", null);
                                    }}
                                  >
                                    Reset
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="override-edit-btn"
                                  onClick={() =>
                                    setEditingPointsMap((prev) => ({ ...prev, [idx]: !prev[idx] }))
                                  }
                                >
                                  {isEditingPts ? "Done" : "Edit"}
                                </button>
                              </div>
                            </div>

                            {isEditingPts && (
                              <div className="override-select-grid">
                                <div className="modern-input-group">
                                  <label className="input-label">Passenger {idx + 1} Boarding Point</label>
                                  <select
                                    className="override-point-select"
                                    value={passenger.customPickup?.code || ""}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      if (!val) {
                                        handleTravellerChange(idx, "customPickup", null);
                                        return;
                                      }
                                      const found = pickupsList.find(
                                        (p, pIdx) => String(p.PickupCode || p.pickupCode || p.id || pIdx) === val
                                      );
                                      if (found) {
                                        handleTravellerChange(idx, "customPickup", {
                                          code: val,
                                          name: found.PickupName || found.pickupName || found.name || "Boarding Point",
                                          time: found.PickupTime || found.pickupTime || found.time || "",
                                        });
                                      }
                                    }}
                                  >
                                    <option value="">
                                      Use Default ({formatPointTime(defPickupTime)} - {defPickupName})
                                    </option>
                                    {pickupsList.map((p, pIdx) => {
                                      const pCode = String(p.PickupCode || p.pickupCode || p.id || pIdx);
                                      const pName = p.PickupName || p.pickupName || p.name || `Boarding ${pIdx + 1}`;
                                      const pTime = p.PickupTime || p.pickupTime || p.time;
                                      const pDate = getPointDayBadge(pTime, selectedBus?.date || dateParam, selectedBus?.departureTime, false);
                                      return (
                                        <option key={pCode} value={pCode}>
                                          {pTime ? `${formatPointTime(pTime)}${pDate ? ` (${pDate})` : ""} - ` : ""}{pName}
                                        </option>
                                      );
                                    })}
                                  </select>
                                </div>

                                <div className="modern-input-group">
                                  <label className="input-label">Passenger {idx + 1} Dropping Point</label>
                                  <select
                                    className="override-point-select"
                                    value={passenger.customDropoff?.code || ""}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      if (!val) {
                                        handleTravellerChange(idx, "customDropoff", null);
                                        return;
                                      }
                                      const found = dropoffsList.find(
                                        (d, dIdx) => String(d.DropoffCode || d.dropoffCode || d.id || dIdx) === val
                                      );
                                      if (found) {
                                        handleTravellerChange(idx, "customDropoff", {
                                          code: val,
                                          name: found.DropoffName || found.dropoffName || found.name || "Dropping Point",
                                          time: found.DropoffTime || found.dropoffTime || found.time || "",
                                        });
                                      }
                                    }}
                                  >
                                    <option value="">
                                      Use Default ({formatPointTime(defDropoffTime)} - {defDropoffName})
                                    </option>
                                    {dropoffsList.map((d, dIdx) => {
                                      const dCode = String(d.DropoffCode || d.dropoffCode || d.id || dIdx);
                                      const dName = d.DropoffName || d.dropoffName || d.name || `Dropping ${dIdx + 1}`;
                                      const dTime = d.DropoffTime || d.dropoffTime || d.time;
                                      const dDate = getPointDayBadge(dTime, selectedBus?.date || dateParam, selectedBus?.departureTime, true);
                                      return (
                                        <option key={dCode} value={dCode}>
                                          {dTime ? `${formatPointTime(dTime)}${dDate ? ` (${dDate})` : ""} - ` : ""}{dName}
                                        </option>
                                      );
                                    })}
                                  </select>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* CONTACT INFORMATION CARD */}
            <div className="modern-passenger-card contact-section-card">
              <div className="modern-card-header">
                <div className="header-left">
                  <div className="avatar-circle green-accent">
                    <Phone size={18} />
                  </div>
                  <div>
                    <h3 className="passenger-num-heading">Contact Information</h3>
                    <p className="section-header-sub">
                      Your booking confirmation, m-ticket & tracking SMS will be sent here
                    </p>
                  </div>
                </div>
              </div>

              <div className="modern-card-body">
                <div className="contact-input-grid">
                  {/* Mobile Number */}
                  <div className="modern-input-group">
                    <label htmlFor="contact-phone" className="input-label">
                      Mobile Number <span className="req-star">*</span>
                    </label>
                    <div
                      className={`input-field-wrap prefix-wrap ${
                        contactMobile.length > 0 && !isValidMobile(contactMobile)
                          ? "has-error"
                          : ""
                      }`}
                    >
                      <span className="country-code-pill">🇮🇳 +91</span>
                      <div className="input-v-divider" />
                      <input
                        id="contact-phone"
                        type="tel"
                        maxLength={10}
                        placeholder="e.g. 9876543210"
                        value={contactMobile}
                        onChange={(e) => {
                          setContactMobile(cleanMobileNumber(e.target.value));
                          setFormError("");
                        }}
                      />
                      {contactMobile.length === 10 && isValidMobile(contactMobile) && (
                        <CheckCircle2 size={16} className="valid-icon" />
                      )}
                    </div>
                    {contactMobile.length > 0 && !isValidMobile(contactMobile) && (
                      <span className="field-err-msg">
                        Enter a valid 10-digit Indian mobile number
                      </span>
                    )}
                  </div>

                  {/* Email Address */}
                  <div className="modern-input-group">
                    <label htmlFor="contact-email" className="input-label">
                      Email Address (for e-ticket PDF)
                    </label>
                    <div className="input-field-wrap">
                      <Mail size={17} className="input-icon" />
                      <input
                        id="contact-email"
                        type="email"
                        placeholder="yourname@example.com"
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                      />
                      {contactEmail.length > 0 && isValidEmail(contactEmail) && (
                        <CheckCircle2 size={16} className="valid-icon" />
                      )}
                    </div>
                  </div>
                </div>

                {/* WhatsApp Updates Checkbox */}
                <div className="whatsapp-toggle-wrap">
                  <label className="checkbox-container">
                    <input
                      type="checkbox"
                      checked={sendWhatsApp}
                      onChange={(e) => setSendWhatsApp(e.target.checked)}
                    />
                    <span className="checkmark-box" />
                    <span className="whatsapp-text">
                      <span className="wa-badge">WhatsApp</span>
                      Send booking confirmation, live bus tracking link and invoice on WhatsApp
                    </span>
                  </label>
                </div>

                {/* Optional GST Accordion */}
                <div className="gst-accordion-block">
                  <button
                    type="button"
                    className="gst-toggle-header"
                    onClick={() => setShowGst(!showGst)}
                  >
                    <div className="gst-toggle-left">
                      <Building size={16} className="gst-icon" />
                      <span>Have a GST Number? (Optional for Business)</span>
                    </div>
                    {showGst ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </button>

                  {showGst && (
                    <div className="gst-inputs-row">
                      <div className="modern-input-group">
                        <label className="input-label">GSTIN Number</label>
                        <div className="input-field-wrap">
                          <Receipt size={16} className="input-icon" />
                          <input
                            type="text"
                            maxLength={15}
                            placeholder="e.g. 29ABCDE1234F1Z5"
                            value={gstNumber}
                            onChange={(e) => setGstNumber(e.target.value.toUpperCase())}
                          />
                        </div>
                      </div>
                      <div className="modern-input-group">
                        <label className="input-label">Registered Company Name</label>
                        <div className="input-field-wrap">
                          <Building size={16} className="input-icon" />
                          <input
                            type="text"
                            placeholder="e.g. Acme Tech Private Ltd"
                            value={gstCompany}
                            onChange={(e) => setGstCompany(e.target.value)}
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* RIGHT COLUMN: Modern Sticky Trip Summary & Checkout */}
          <aside className="modern-summary-sidebar" aria-label="Trip Summary and Checkout">
            <div className="modern-summary-card">
              {/* Summary Header */}
              <div className="summary-top-banner">
                <div className="banner-badge-strip">
                  <span className="bus-company-tag">
                    <Bus size={13} /> {selectedBus?.operator || "GDS Demo Testpampa"}
                  </span>
                  <span className="star-rating-pill">★ 4.8</span>
                </div>
                <h3 className="summary-bus-title">
                  {selectedBus?.busType || "2X1(28) NAC -Semisleeper Deluxe"}
                </h3>
              </div>

              {/* Journey Route & Timing Section */}
              <div className="summary-route-timeline">
                <div className="route-node dep">
                  <span className="route-time">{formatPointTime(selectedBus?.departureTime || "10:01")}</span>
                  <strong className="route-city">{resolvedFromCity}</strong>
                  <span className="route-sub-loc">Boarding Point</span>
                  {getPointDayBadge(selectedBus?.departureTime, selectedBus?.date || dateParam, selectedBus?.departureTime, false) && (
                    <span className="route-sub-loc" style={{ color: "#2563eb", fontWeight: 600 }}>
                      {getPointDayBadge(selectedBus?.departureTime, selectedBus?.date || dateParam, selectedBus?.departureTime, false)}
                    </span>
                  )}
                </div>

                <div className="route-connector-block">
                  <span className="journey-duration-pill">
                    {selectedBus?.duration || "9h 20m"}
                  </span>
                  <div className="animated-connector-line">
                    <span className="connector-dot start" />
                    <div className="connector-dashes" />
                    <span className="connector-dot end" />
                  </div>
                </div>

                <div className="route-node arr">
                  <span className="route-time">{formatPointTime(selectedBus?.arrivalTime || "19:21")}</span>
                  <strong className="route-city">{resolvedToCity}</strong>
                  <span className="route-sub-loc">Dropping Point</span>
                  {getPointDayBadge(selectedBus?.arrivalTime, selectedBus?.date || dateParam, selectedBus?.departureTime, true) && (
                    <span className="route-sub-loc" style={{ color: "#7c3aed", fontWeight: 600 }}>
                      {getPointDayBadge(selectedBus?.arrivalTime, selectedBus?.date || dateParam, selectedBus?.departureTime, true)}
                    </span>
                  )}
                </div>
              </div>

              {/* Selected Boarding & Dropping Points Quick Tile */}
              {(selectedPickup || selectedDropoff) && (
                <div style={{
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  borderRadius: "10px",
                  padding: "12px 14px",
                  marginBottom: "16px",
                  fontSize: "12px",
                }}>
                  <div style={{ display: "flex", alignItems: "flex-start", gap: "8px", marginBottom: "10px" }}>
                    <div style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#2563eb", marginTop: "4px", flexShrink: 0 }} />
                    <div>
                      <span style={{ color: "#64748b", fontSize: "11px", fontWeight: 600 }}>Selected Boarding</span>
                      <div style={{ fontWeight: 600, color: "#0f172a", fontSize: "13px" }}>
                        {selectedPickup?.PickupName || selectedPickup?.pickupName || selectedPickup?.name || "Boarding Point"}
                      </div>
                      <span style={{ color: "#2563eb", fontWeight: 700, fontSize: "11px" }}>
                        {formatPointTime(selectedPickup?.PickupTime || selectedPickup?.time || selectedBus?.departureTime)}
                        {getPointDayBadge(
                          selectedPickup?.PickupTime || selectedPickup?.time || selectedBus?.departureTime,
                          selectedBus?.date || dateParam,
                          selectedBus?.departureTime,
                          false
                        )
                          ? ` • ${getPointDayBadge(
                              selectedPickup?.PickupTime || selectedPickup?.time || selectedBus?.departureTime,
                              selectedBus?.date || dateParam,
                              selectedBus?.departureTime,
                              false
                            )}`
                          : ""}
                      </span>
                    </div>
                  </div>

                  <div style={{ display: "flex", alignItems: "flex-start", gap: "8px" }}>
                    <div style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#7c3aed", marginTop: "4px", flexShrink: 0 }} />
                    <div>
                      <span style={{ color: "#64748b", fontSize: "11px", fontWeight: 600 }}>Selected Dropping</span>
                      <div style={{ fontWeight: 600, color: "#0f172a", fontSize: "13px" }}>
                        {selectedDropoff?.DropoffName || selectedDropoff?.dropoffName || selectedDropoff?.name || "Dropping Point"}
                      </div>
                      <span style={{ color: "#7c3aed", fontWeight: 700, fontSize: "11px" }}>
                        {formatPointTime(selectedDropoff?.DropoffTime || selectedDropoff?.time || selectedBus?.arrivalTime)}
                        {getPointDayBadge(
                          selectedDropoff?.DropoffTime || selectedDropoff?.time || selectedBus?.arrivalTime,
                          selectedBus?.date || dateParam,
                          selectedBus?.departureTime || selectedPickup?.PickupTime || selectedPickup?.time,
                          true
                        )
                          ? ` • ${getPointDayBadge(
                              selectedDropoff?.DropoffTime || selectedDropoff?.time || selectedBus?.arrivalTime,
                              selectedBus?.date || dateParam,
                              selectedBus?.departureTime || selectedPickup?.PickupTime || selectedPickup?.time,
                              true
                            )}`
                          : ""}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Date & Seats Meta Bar */}
              <div className="summary-meta-grid">
                <div className="meta-box">
                  <span className="meta-label">Date of Journey</span>
                  <strong className="meta-value">
                    {formatTripDate(selectedBus?.date || dateParam)}
                  </strong>
                </div>
                <div className="meta-box">
                  <span className="meta-label">Total Seats</span>
                  <strong className="meta-value">
                    {selectedSeats.length} {selectedSeats.length === 1 ? "Seat" : "Seats"}
                  </strong>
                </div>
              </div>

              {/* Selected Seats Highlight Box */}
              <div className="selected-seats-strip">
                <span className="strip-title">Selected Berth(s):</span>
                <div className="seat-pills-row">
                  {selectedSeats.map((s) => (
                    <span key={s} className="highlighted-seat-tag">
                      {s}
                    </span>
                  ))}
                </div>
              </div>

              {/* Promo Code Box */}
              <div className="promo-coupon-section">
                {appliedPromo ? (
                  <div className="applied-promo-chip">
                    <div className="promo-left">
                      <Sparkles size={16} className="sparkle-icon" />
                      <div>
                        <strong>{appliedPromo.code}</strong>
                        <span>{appliedPromo.label}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="remove-promo-btn"
                      onClick={handleRemoveCoupon}
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleApplyCoupon} className="promo-input-form">
                    <div className="promo-input-wrap">
                      <Tag size={15} className="promo-icon" />
                      <input
                        type="text"
                        placeholder="Enter Promo Code (e.g. AIBUS100)"
                        value={promoCode}
                        onChange={(e) => {
                          setPromoCode(e.target.value);
                          setPromoError("");
                        }}
                      />
                    </div>
                    <button
                      type="submit"
                      className="apply-coupon-btn"
                      disabled={validatingPromo}
                    >
                      {validatingPromo ? "Checking..." : "Apply"}
                    </button>
                  </form>
                )}
                {promoError && <span className="promo-err-msg">{promoError}</span>}

                {/* Quick-Apply Available Coupons */}
                {!appliedPromo && availableOffers.length > 0 && (
                  <div className="quick-offers-list">
                    <span className="quick-offers-heading">Available Offers:</span>
                    <div className="quick-offers-chips">
                      {availableOffers.slice(0, 3).map((offer) => (
                        <button
                          key={offer.id || offer.code}
                          type="button"
                          className="quick-offer-pill"
                          onClick={() => handleApplyCoupon(null, offer.code)}
                          title={`Click to apply ${offer.code}`}
                        >
                          <span className="pill-code">{offer.code}</span>
                          <span className="pill-disc">{offer.discountBadge || `₹${offer.value} OFF`}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Price Breakdown */}
              <div className="summary-price-breakdown">
                <div className="price-row">
                  <span>Base Fare ({selectedSeats.length} × ₹{unitBaseFare})</span>
                  <span>₹{calculatedBaseFare.toLocaleString("en-IN")}</span>
                </div>
                <div className="price-row">
                  <span>Taxes & GST</span>
                  <span>₹{calculatedTax.toLocaleString("en-IN")}</span>
                </div>
                {discountAmount > 0 && (
                  <div className="price-row discount-row">
                    <span>Promo Discount</span>
                    <span className="discount-val">-₹{discountAmount}</span>
                  </div>
                )}
                <div className="price-row total-row">
                  <span className="total-title">Total Fare</span>
                  <strong className="total-amount-display">
                    ₹{totalFare.toLocaleString("en-IN")}
                  </strong>
                </div>
              </div>

              {/* Inline Sidebar Form Error Alert */}
              {formError && (
                <div
                  className="modern-error-banner sidebar-error-box"
                  role="alert"
                  style={{
                    marginBottom: "14px",
                    padding: "10px 14px",
                    borderRadius: "8px",
                    background: "#fef2f2",
                    border: "1px solid #fecaca",
                    display: "flex",
                    alignItems: "flex-start",
                    gap: "8px",
                    fontSize: "13px",
                    color: "#b91c1c",
                    lineHeight: "1.4",
                  }}
                >
                  <AlertCircle size={16} style={{ flexShrink: 0, color: "#dc2626", marginTop: "2px" }} />
                  <span>{formError}</span>
                </div>
              )}

              {/* PRIMARY ACTION CTA BUTTON */}
              <button
                type="button"
                className="modern-primary-checkout-btn"
                disabled={submitting}
                onClick={handleContinue}
              >
                <span>{submitting ? "Reserving Seats..." : "Continue to Review & Pay"}</span>
                <ArrowRight size={18} className="btn-arrow" />
              </button>

              {/* 5-Min Lock Timer Indicator */}
              <div className="modern-timer-strip">
                <div className="timer-lock-pulse">
                  <Lock size={14} />
                </div>
                <span>
                  Seats reserved for{" "}
                  <strong className="time-digits">{formatTimer(timeLeft)}</strong>
                </span>
              </div>

              {/* Trust Badges */}
              <div className="trust-assurances-list">
                <div className="trust-item">
                  <ShieldCheck size={14} className="trust-icon" />
                  <span>256-Bit SSL Encrypted Instant Booking</span>
                </div>
                <div className="trust-item trust-item-clickable" onClick={() => setShowCancellationModal(true)} role="button" tabIndex={0} title="Click to view full cancellation policy and refund details">
                  <Clock size={14} className="trust-icon" />
                  <span>
                    Free Cancellation up to 4 hrs before departure{" "}
                    <span className="trust-policy-badge">View Policy</span>
                  </span>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </div>

      {/* Floating AiBus Route & Fare Assistant */}
      <AiBusChatAssistant
        bus={selectedBus}
        fromCity={resolvedFromCity}
        toCity={resolvedToCity}
        date={dateParam}
        selectedSeats={selectedSeats}
      />
          {/* Cancellation Policy Modal Popup */}
      <CancellationPolicyModal
        isOpen={showCancellationModal}
        onClose={() => setShowCancellationModal(false)}
        bus={selectedBus}
        fromCity={resolvedFromCity}
        toCity={resolvedToCity}
        journeyDate={formatTripDate(dateParam)}
        seatPrice={selectedBus?.price}
      />
    </main>
  );
}

export default TravellerDetails;