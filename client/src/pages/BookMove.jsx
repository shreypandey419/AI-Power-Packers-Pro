import { useState, useEffect, useCallback, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { createBooking } from "../services/bookingService";
import { getProfile } from "../services/profileService";
import toast from "react-hot-toast";
import useAI from "../hooks/useAI";
import useFeatureFlags from "../hooks/useFeatureFlags";
import useABTest from "../hooks/useABTest";
import BookMoveWizard from "../components/booking/BookMoveWizard";

export default function BookMove() {
  const [form, setForm] = useState({
    movingFrom: "",
    movingTo: "",
    houseType: "1 BHK",
    shiftingDate: "",
    packing: false,
    insurance: false,
  });
  const [estimatedPrice, setEstimatedPrice] = useState(0);
  const [bookingLoading, setBookingLoading] = useState(false);
  const [sessionVariant, setSessionVariant] = useState(null);
  const hasInteractedRef = useRef(false);
  const bookingInFlightRef = useRef(false);

  const DRAFT_KEY = "bookmove_draft";

  const navigate = useNavigate();
  const { bookingData, confirmBooking, setConfirmBooking, } = useAI();
  const { isEnabled } = useFeatureFlags();
  const { variant, loading: experimentLoading, error: experimentError } =
    useABTest("booking_experience");
  const assignedVariant = !experimentError && ["control", "experiment"].includes(variant)
    ? variant
    : "control";
  const activeVariant = sessionVariant ?? (experimentLoading ? "control" : assignedVariant);

  const lockPresentation = () => {
    if (hasInteractedRef.current) return;
    hasInteractedRef.current = true;
    setSessionVariant(activeVariant);
  };

  useEffect(() => {
    if (!isEnabled("ai_booking_assistant_enabled")) return;
    if (!confirmBooking) return;

    confirmBooking();
    setConfirmBooking(false);
  }, [confirmBooking, setConfirmBooking, isEnabled]);

  useEffect(() => {
  document.title = "Book Move | PackersPro";
}, []);

const handleChange = (e) => {
    lockPresentation();
    const { name, value, type, checked } = e.target;

    const updatedForm = {
      ...form,
      [name]: type === "checkbox"
        ? checked
        : value,
    };

    setForm(updatedForm);

    calculatePrice(updatedForm);
  };
  
// handleChange se pehle
const calculatePrice = useCallback((currentForm) => {
  let price;

  switch (currentForm.houseType) {
    case "1 BHK":
      price = 3500;
      break;
    case "2 BHK":
      price = 6000;
      break;
    case "3 BHK":
      price = 9000;
      break;
    case "4 BHK":
      price = 12000;
      break;
    case "Villa":
      price = 18000;
      break;
    default:
      price = 3500;
  }

  if (currentForm.packing) price += 1500;
  if (currentForm.insurance) price += 1000;

  setEstimatedPrice(price);
}, []);

  // Restore a preserved draft after returning from Profile completion.
  useEffect(() => {
    let draft = null;
    try {
      const raw = sessionStorage.getItem(DRAFT_KEY);
      if (raw) draft = JSON.parse(raw);
    } catch {
      draft = null;
    }
    if (!draft) return;

    const restoredForm = {
      movingFrom: draft.movingFrom || "",
      movingTo: draft.movingTo || "",
      houseType: draft.houseType || "1 BHK",
      shiftingDate: draft.shiftingDate || "",
      packing: Boolean(draft.packing),
      insurance: Boolean(draft.insurance),
    };
    setForm(restoredForm);
    calculatePrice(restoredForm);
    try {
      sessionStorage.removeItem(DRAFT_KEY);
    } catch {
      // Draft cleanup is best-effort; a stale draft is harmless.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

const validateWizardStep = (step) => {
  if (step === 1) {
    if (!form.movingFrom.trim()) {
      toast.error("Please enter Moving From location");
      return false;
    }

    if (!form.movingTo.trim()) {
      toast.error("Please enter Moving To location");
      return false;
    }

    if (form.movingFrom.trim().toLowerCase() === form.movingTo.trim().toLowerCase()) {
      toast.error("Moving From and Moving To cannot be the same");
      return false;
    }
  }

  if (step === 2 && !form.shiftingDate) {
    toast.error("Please select shifting date");
    return false;
  }

  return true;
};

const validateBooking = () => {
  if (!form.movingFrom.trim()) {
    toast.error("Please enter Moving From location");
    return false;
  }

  if (!form.movingTo.trim()) {
    toast.error("Please enter Moving To location");
    return false;
  }

  if (
    form.movingFrom.trim().toLowerCase() ===
    form.movingTo.trim().toLowerCase()
  ) {
    toast.error("Moving From and Moving To cannot be the same");
    return false;
  }

  if (!form.shiftingDate) {
    toast.error("Please select shifting date");
    return false;
  }

  if (estimatedPrice === 0) {
    toast.error("Please calculate price first.");
    return false;
  }

  return true;
};

useEffect(() => {
  if (!isEnabled("ai_booking_assistant_enabled")) return;
  if (!bookingData) return;

  const newForm = {
    movingFrom: bookingData.movingFrom || "",
    movingTo: bookingData.movingTo || "",
    houseType: bookingData.houseType || "1 BHK",
    shiftingDate: bookingData.shiftingDate || "",
    packing: bookingData.packing || false,
    insurance: bookingData.insurance || false,
  };

  setForm(newForm);
  calculatePrice(newForm);

}, [bookingData, calculatePrice, isEnabled]);
  
    const createBookingHandler = async () => {
      lockPresentation();
      if (bookingInFlightRef.current || bookingLoading) return;
      if (!validateBooking()) return;

      bookingInFlightRef.current = true;
      setBookingLoading(true);

    try {
      // Profile-completion gate: the backend requires a persisted phone
      // on the account. Check the server profile (never a client-supplied
      // value) before submitting; Google users may not have one yet.
      let profilePhone = null;
      try {
        const profileRes = await getProfile();
        profilePhone = profileRes?.user?.phone;
      } catch {
        profilePhone = null;
      }
      if (typeof profilePhone !== "string" || !profilePhone.trim()) {
        try {
          sessionStorage.setItem(DRAFT_KEY, JSON.stringify(form));
        } catch {
          // Draft preservation is best-effort.
        }
        toast.error("Please complete your phone number in your profile before booking.");
        bookingInFlightRef.current = false;
        setBookingLoading(false);
        navigate("/profile");
        return;
      }

     const res = await createBooking({
        ...form,
        estimatedPrice,
      });

      toast.success("Booking Created Successfully");

      navigate("/booking-success", {
        state: {
          booking: res.booking,
        },
      });

      setForm({
        movingFrom: "",
        movingTo: "",
        houseType: "1 BHK",
        shiftingDate: "",
        packing: false,
        insurance: false,
      });

      setEstimatedPrice(0);

      } catch {
        toast.error("Booking Failed");
      }
      finally {
        bookingInFlightRef.current = false;
        setBookingLoading(false);
      }
    };

  if (activeVariant === "experiment") {
    return (
      <BookMoveWizard
        form={form}
        estimatedPrice={estimatedPrice}
        bookingLoading={bookingLoading}
        onChange={handleChange}
        onEstimatePrice={() => {
          lockPresentation();
          calculatePrice(form);
        }}
        onValidateStep={validateWizardStep}
        onSubmit={createBookingHandler}
        onInteraction={lockPresentation}
      />
    );
  }

  return (
    <div className="min-h-screen bg-gray-100 py-6 md:py-10 px-4">

      <div className="max-w-3xl mx-auto bg-white rounded-2xl shadow-xl p-5 md:p-8">

        <h1 className="text-2xl md:text-3xl font-bold mb-8">
          Book Your Move
        </h1>

        <div className="space-y-5">

          <label htmlFor="booking-moving-from" className="sr-only">Moving From</label>
          <input
            id="booking-moving-from"
            type="text"
            name="movingFrom"
            value={form.movingFrom}
            onChange={handleChange}
            placeholder="Moving From"
            className="w-full border p-3 rounded-lg"
          />

          <label htmlFor="booking-moving-to" className="sr-only">Moving To</label>
          <input
            id="booking-moving-to"
            type="text"
            name="movingTo"
            value={form.movingTo}
            onChange={handleChange}
            placeholder="Moving To"
            className="w-full border p-3 rounded-lg"
          />

          <label htmlFor="booking-house-type" className="sr-only">Home type</label>
          <select
            id="booking-house-type"
            name="houseType"
            value={form.houseType}
            onChange={handleChange}
            className="w-full border p-3 rounded-lg"
          >
            <option>1 BHK</option>
            <option>2 BHK</option>
            <option>3 BHK</option>
            <option>4 BHK</option>
            <option>Villa</option>
          </select>

          <label htmlFor="booking-shifting-date" className="sr-only">Shifting date</label>
          <input
            id="booking-shifting-date"
            type="date"
            name="shiftingDate"
            value={form.shiftingDate}
            onChange={handleChange}
            min={new Date().toISOString().split("T")[0]}
            className="w-full border p-3 rounded-lg"
          />

          <label className="flex items-center gap-3">
            <input
              type="checkbox"
              name="packing"
              checked={form.packing}
              onChange={handleChange}
            />
            Packing Required
          </label>

          <label className="flex items-center gap-3">
            <input
              type="checkbox"
              name="insurance"
              checked={form.insurance}
              onChange={handleChange}
            />
            Insurance Required
          </label>

          <button
            type="button"
            onClick={() => {
              lockPresentation();
              calculatePrice(form);
            }}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white py-3 rounded-lg font-semibold"
          >
            Check Estimated Price
          </button>

          {estimatedPrice > 0 && (
            <div className="bg-green-100 border border-green-300 rounded-xl p-6 mt-6">

              <h2 className="text-2xl font-bold text-green-700">
                Estimated Price
              </h2>

              <p className="text-4xl font-bold mt-3">
                ₹ {estimatedPrice.toLocaleString()}
              </p>

              <p className="text-gray-600 mt-2">
                This is an estimated moving cost.
              </p>

              <button
                onClick={createBookingHandler}
                disabled={bookingLoading}
                className="w-full mt-6 bg-green-600 hover:bg-green-700 text-white py-3 rounded-lg font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {bookingLoading ? "Creating Booking..." : "Confirm Booking"}
              </button>

            </div>
          )}

        </div>

      </div>

    </div>
  );
}
