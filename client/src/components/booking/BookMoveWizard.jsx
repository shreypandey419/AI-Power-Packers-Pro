import { useEffect, useRef, useState } from "react";

const DATE_TODAY = new Date().toISOString().split("T")[0];

export default function BookMoveWizard({
  form,
  estimatedPrice,
  bookingLoading,
  onChange,
  onEstimatePrice,
  onValidateStep,
  onSubmit,
  onInteraction,
}) {
  const [step, setStep] = useState(1);
  const headingRef = useRef(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, [step]);

  const goNext = () => {
    onInteraction();
    if (onValidateStep(step)) setStep((currentStep) => currentStep + 1);
  };

  const goPrevious = () => {
    onInteraction();
    setStep((currentStep) => Math.max(1, currentStep - 1));
  };

  const steps = ["Locations", "Move details", "Review"];

  return (
    <main className="min-h-screen bg-gray-100 py-6 md:py-10 px-4">
      <section
        aria-labelledby="booking-wizard-title"
        className="max-w-3xl mx-auto bg-white rounded-2xl shadow-xl p-5 md:p-8"
      >
        <h1 id="booking-wizard-title" className="text-2xl md:text-3xl font-bold mb-5">
          Book Your Move
        </h1>

        <ol aria-label="Booking progress" className="flex gap-3 mb-8 text-sm">
          {steps.map((label, index) => (
            <li
              key={label}
              aria-current={step === index + 1 ? "step" : undefined}
              className={step === index + 1 ? "font-semibold text-blue-700" : "text-gray-500"}
            >
              {index + 1}. {label}
            </li>
          ))}
        </ol>

        <div className="space-y-5" aria-live="polite">
          <h2 ref={headingRef} tabIndex={-1} className="text-xl font-semibold outline-none">
            Step {step} of 3: {steps[step - 1]}
          </h2>

          {step === 1 && (
            <div className="space-y-5">
              <div>
                <label htmlFor="wizard-moving-from" className="block mb-1 font-medium">
                  Moving From
                </label>
                <input
                  id="wizard-moving-from"
                  type="text"
                  name="movingFrom"
                  value={form.movingFrom}
                  onChange={onChange}
                  className="w-full border p-3 rounded-lg"
                  autoComplete="address-level2"
                />
              </div>
              <div>
                <label htmlFor="wizard-moving-to" className="block mb-1 font-medium">
                  Moving To
                </label>
                <input
                  id="wizard-moving-to"
                  type="text"
                  name="movingTo"
                  value={form.movingTo}
                  onChange={onChange}
                  className="w-full border p-3 rounded-lg"
                  autoComplete="address-level2"
                />
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div>
                <label htmlFor="wizard-house-type" className="block mb-1 font-medium">
                  Home type
                </label>
                <select
                  id="wizard-house-type"
                  name="houseType"
                  value={form.houseType}
                  onChange={onChange}
                  className="w-full border p-3 rounded-lg"
                >
                  <option>1 BHK</option>
                  <option>2 BHK</option>
                  <option>3 BHK</option>
                  <option>4 BHK</option>
                  <option>Villa</option>
                </select>
              </div>

              <div>
                <label htmlFor="wizard-shifting-date" className="block mb-1 font-medium">
                  Shifting date
                </label>
                <input
                  id="wizard-shifting-date"
                  type="date"
                  name="shiftingDate"
                  value={form.shiftingDate}
                  onChange={onChange}
                  min={DATE_TODAY}
                  className="w-full border p-3 rounded-lg"
                />
              </div>

              <label className="flex items-center gap-3">
                <input type="checkbox" name="packing" checked={form.packing} onChange={onChange} />
                Packing Required
              </label>
              <label className="flex items-center gap-3">
                <input type="checkbox" name="insurance" checked={form.insurance} onChange={onChange} />
                Insurance Required
              </label>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <dl className="grid gap-3">
                <div><dt className="font-medium">Moving From</dt><dd>{form.movingFrom}</dd></div>
                <div><dt className="font-medium">Moving To</dt><dd>{form.movingTo}</dd></div>
                <div><dt className="font-medium">Home type</dt><dd>{form.houseType}</dd></div>
                <div><dt className="font-medium">Shifting date</dt><dd>{form.shiftingDate}</dd></div>
                <div><dt className="font-medium">Packing</dt><dd>{form.packing ? "Required" : "Not required"}</dd></div>
                <div><dt className="font-medium">Insurance</dt><dd>{form.insurance ? "Required" : "Not required"}</dd></div>
              </dl>

              <button
                type="button"
                onClick={() => {
                  onInteraction();
                  onEstimatePrice();
                }}
                className="w-full bg-blue-600 hover:bg-blue-700 text-white py-3 rounded-lg font-semibold"
              >
                Check Estimated Price
              </button>

              {estimatedPrice > 0 && (
                <div className="bg-green-100 border border-green-300 rounded-xl p-6">
                  <h3 className="text-2xl font-bold text-green-700">Estimated Price</h3>
                  <p className="text-4xl font-bold mt-3">₹ {estimatedPrice.toLocaleString()}</p>
                  <p className="text-gray-600 mt-2">This is an estimated moving cost.</p>
                  <button
                    type="button"
                    onClick={() => {
                      onInteraction();
                      onSubmit();
                    }}
                    disabled={bookingLoading}
                    className="w-full mt-6 bg-green-600 hover:bg-green-700 text-white py-3 rounded-lg font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {bookingLoading ? "Creating Booking..." : "Confirm Booking"}
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="flex gap-3 pt-2">
            {step > 1 && (
              <button
                type="button"
                onClick={goPrevious}
                className="flex-1 border border-gray-400 py-3 rounded-lg font-semibold"
              >
                Previous
              </button>
            )}
            {step < 3 && (
              <button
                type="button"
                onClick={goNext}
                className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-3 rounded-lg font-semibold"
              >
                Next
              </button>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
