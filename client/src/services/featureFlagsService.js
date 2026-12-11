import { API_URL } from "../config/api";

const API = `${API_URL}/api/features`;

const EXPECTED_FLAGS = [
  "ai_chatbot_enabled",
  "voice_assistant_enabled",
  "ai_booking_assistant_enabled",
  "new_booking_experience",
];

// AI features fail closed when the feature API is unavailable.
const SAFE_FALLBACK = {
  ai_chatbot_enabled: false,
  voice_assistant_enabled: false,
  ai_booking_assistant_enabled: false,
  new_booking_experience: false,
};

const isValidFlags = (flags) => {
  if (!flags || typeof flags !== "object") return false;
  return EXPECTED_FLAGS.every((key) => typeof flags[key] === "boolean");
};

export const getFeatureFlags = async () => {
  const res = await fetch(API);
  if (!res.ok) {
    throw new Error(`Feature flags API returned ${res.status}`);
  }
  const data = await res.json();
  if (!isValidFlags(data)) {
    throw new Error("Feature flags API returned invalid data");
  }
  return data;
};

export { SAFE_FALLBACK };
