const BASE_PRICE_BY_HOUSE_TYPE = Object.freeze({
  "1 BHK": 3500,
  "2 BHK": 6000,
  "3 BHK": 9000,
  "4 BHK": 12000,
  Villa: 18000,
});

function isValidDateOnly(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function validateBookingPayload(payload, now = new Date()) {
  const input = payload && typeof payload === "object" ? payload : {};
  const errors = {};
  const movingFrom = typeof input.movingFrom === "string" ? input.movingFrom.trim() : "";
  const movingTo = typeof input.movingTo === "string" ? input.movingTo.trim() : "";

  if (!movingFrom) errors.movingFrom = "Moving From is required.";
  if (!movingTo) errors.movingTo = "Moving To is required.";
  if (movingFrom && movingTo && movingFrom.toLowerCase() === movingTo.toLowerCase()) {
    errors.movingTo = "Moving From and Moving To must be different.";
  }

  if (!Object.hasOwn(BASE_PRICE_BY_HOUSE_TYPE, input.houseType)) {
    errors.houseType = "Select a supported home type.";
  }

  if (!isValidDateOnly(input.shiftingDate)) {
    errors.shiftingDate = "Enter a valid shifting date.";
  } else if (input.shiftingDate < now.toISOString().slice(0, 10)) {
    errors.shiftingDate = "Shifting date cannot be in the past.";
  }

  for (const field of ["packing", "insurance"]) {
    if (input[field] !== undefined && typeof input[field] !== "boolean") {
      errors[field] = `${field} must be true or false.`;
    }
  }

  if (Object.keys(errors).length > 0) return { valid: false, errors };

  const packing = input.packing ?? false;
  const insurance = input.insurance ?? false;
  const estimatedPrice = BASE_PRICE_BY_HOUSE_TYPE[input.houseType]
    + (packing ? 1500 : 0)
    + (insurance ? 1000 : 0);

  return {
    valid: true,
    value: {
      movingFrom,
      movingTo,
      houseType: input.houseType,
      shiftingDate: input.shiftingDate,
      packing,
      insurance,
      estimatedPrice,
    },
  };
}

export function validateBookingContact(contact) {
  const errors = {};
  for (const field of ["name", "email", "phone"]) {
    if (typeof contact?.[field] !== "string" || !contact[field].trim()) {
      errors[field] = `A valid account ${field} is required to book.`;
    }
  }
  return { valid: Object.keys(errors).length === 0, errors };
}
