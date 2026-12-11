import { flagsmith } from "../config/flagsmith.js";
import { isFlagsmithRequiredEnvironment } from "../config/runtimeSecurity.js";
import { createFlagsmithEvaluationService } from "./flagsmithEvaluation.js";

export const FLAG_KEYS = {
  AI_CHATBOT: "ai_chatbot_enabled",
  VOICE_ASSISTANT: "voice_assistant_enabled",
  AI_BOOKING_ASSISTANT: "ai_booking_assistant_enabled",
  NEW_BOOKING_EXPERIENCE: "new_booking_experience",
};

export const EXPERIMENT_FLAG_KEY = "booking_experience";

const evaluationService = createFlagsmithEvaluationService({
  client: flagsmith,
  // Backward-compatible option name: true in staging AND production.
  isStaging: isFlagsmithRequiredEnvironment(process.env),
});

export const isEnabled = evaluationService.isEnabled;
export const getFeatureValue = evaluationService.getFeatureValue;
export const isAiChatbotEnabled = async () => isEnabled(FLAG_KEYS.AI_CHATBOT);
export const isVoiceAssistantEnabled = async () => isEnabled(FLAG_KEYS.VOICE_ASSISTANT);
export const isAiBookingAssistantEnabled = async () => isEnabled(FLAG_KEYS.AI_BOOKING_ASSISTANT);
export const isNewBookingExperienceEnabled = async () => isEnabled(FLAG_KEYS.NEW_BOOKING_EXPERIENCE);
export const getAllFlags = evaluationService.getAllFlags;
export const getExperimentVariant = evaluationService.getExperimentVariant;
export const trackBookingCreated = evaluationService.trackBookingCreated;

export default {
  isEnabled,
  getFeatureValue,
  isAiChatbotEnabled,
  isVoiceAssistantEnabled,
  isAiBookingAssistantEnabled,
  isNewBookingExperienceEnabled,
  getAllFlags,
  getExperimentVariant,
  trackBookingCreated,
};
