import { flagsmith } from "../config/flagsmith.js";

export const FLAG_KEYS = {
  AI_CHATBOT: "ai_chatbot_enabled",
  VOICE_ASSISTANT: "voice_assistant_enabled",
  AI_BOOKING_ASSISTANT: "ai_booking_assistant_enabled",
  NEW_BOOKING_EXPERIENCE: "new_booking_experience",
};

// Resolve flags from Flagsmith, degrading gracefully to safe defaults on any error.
const getFlags = async () => {
  try {
    return await flagsmith.getEnvironmentFlags();
  } catch (err) {
    console.warn("[Flagsmith] Failed to evaluate environment flags.", err.message);
    return {
      isFeatureEnabled: () => false,
      getFeatureValue: (_key, defaultValue) => defaultValue ?? null,
      hasFeature: () => false,
    };
  }
};

export const isEnabled = async (flagName) => {
  try {
    const flags = await getFlags();
    return flags.isFeatureEnabled(flagName) === true;
  } catch (err) {
    console.warn("[Flagsmith] isEnabled error.", err.message);
    return false;
  }
};

export const getFeatureValue = async (flagName, defaultValue) => {
  try {
    const flags = await getFlags();
    return flags.getFeatureValue(flagName, defaultValue);
  } catch (err) {
    console.warn("[Flagsmith] getFeatureValue error.", err.message);
    return defaultValue;
  }
};

export const isAiChatbotEnabled = async () => isEnabled(FLAG_KEYS.AI_CHATBOT);
export const isVoiceAssistantEnabled = async () =>
  isEnabled(FLAG_KEYS.VOICE_ASSISTANT);
export const isAiBookingAssistantEnabled = async () =>
  isEnabled(FLAG_KEYS.AI_BOOKING_ASSISTANT);
export const isNewBookingExperienceEnabled = async () =>
  isEnabled(FLAG_KEYS.NEW_BOOKING_EXPERIENCE);

export const getAllFlags = async () => ({
  [FLAG_KEYS.AI_CHATBOT]: await isEnabled(FLAG_KEYS.AI_CHATBOT),
  [FLAG_KEYS.VOICE_ASSISTANT]: await isEnabled(FLAG_KEYS.VOICE_ASSISTANT),
  [FLAG_KEYS.AI_BOOKING_ASSISTANT]: await isEnabled(
    FLAG_KEYS.AI_BOOKING_ASSISTANT
  ),
  [FLAG_KEYS.NEW_BOOKING_EXPERIENCE]: await isEnabled(
    FLAG_KEYS.NEW_BOOKING_EXPERIENCE
  ),
});

export default {
  isEnabled,
  getFeatureValue,
  isAiChatbotEnabled,
  isVoiceAssistantEnabled,
  isAiBookingAssistantEnabled,
  isNewBookingExperienceEnabled,
  getAllFlags,
};
