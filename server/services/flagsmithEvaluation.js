export const ACCEPTED_EXPERIMENT_VARIANTS = new Set(["control", "experiment"]);

export const BOOKING_CREATED_EVENT = "booking_created";

const createFallbackFlags = () => ({
  isFeatureEnabled: () => false,
  getFeatureValue: (_key, defaultValue) => defaultValue ?? null,
  hasFeature: () => false,
});

const createFallbackExperiment = () => ({
  variant: undefined,
  experimentId: undefined,
  experimentName: undefined,
  inExperiment: false,
});

export function createFlagsmithEvaluationService({
  client,
  // Strict mode (staging/production): invalid experiment assignments and
  // evaluation failures throw instead of silently returning fallbacks, so
  // misconfiguration surfaces instead of degrading to control-only.
  isStaging = false,
  logger = console,
}) {
  const isStrictEnvironment = isStaging === true;
  const handleFailure = (message, fallbackValue) => {
    if (isStrictEnvironment) {
      throw new Error("Flagsmith evaluation failed in staging/production.");
    }
    logger.warn(message);
    return fallbackValue;
  };

  const getFlags = async () => {
    try {
      return await client.getEnvironmentFlags();
    } catch {
      return handleFailure(
        "[Flagsmith] Environment flag evaluation failed.",
        createFallbackFlags(),
      );
    }
  };

  const isEnabled = async (flagName) => {
    try {
      const flags = await getFlags();
      return flags.isFeatureEnabled(flagName) === true;
    } catch {
      return handleFailure("[Flagsmith] Feature evaluation failed.", false);
    }
  };

  const getFeatureValue = async (flagName, defaultValue) => {
    try {
      const flags = await getFlags();
      return flags.getFeatureValue(flagName, defaultValue);
    } catch {
      return handleFailure("[Flagsmith] Feature value evaluation failed.", defaultValue);
    }
  };

  const getAllFlags = async () => ({
    ai_chatbot_enabled: await isEnabled("ai_chatbot_enabled"),
    voice_assistant_enabled: await isEnabled("voice_assistant_enabled"),
    ai_booking_assistant_enabled: await isEnabled("ai_booking_assistant_enabled"),
    new_booking_experience: await isEnabled("new_booking_experience"),
  });

  const getExperimentVariant = async (identifier) => {
    if (!identifier || typeof identifier !== "string") {
      return { ...createFallbackExperiment(), error: "Invalid identifier" };
    }

    try {
      const flag = await client.getExperimentFlag("booking_experience", identifier);
      if (isStrictEnvironment && !ACCEPTED_EXPERIMENT_VARIANTS.has(flag?.variant)) {
        throw new Error("Invalid experiment assignment.");
      }

      return {
        variant: flag?.variant ?? undefined,
        experimentId: flag?.experiment?.id ?? undefined,
        experimentName: flag?.experiment?.name ?? undefined,
        inExperiment: flag?.experiment?.inExperiment ?? false,
      };
    } catch {
      return handleFailure(
        "[Flagsmith] Experiment evaluation failed.",
        createFallbackExperiment(),
      );
    }
  };

  // Records the booking_created conversion for a verified identity.
  // Best-effort analytics only: never throws (including in staging) and
  // never lets a tracking failure affect the caller's primary operation.
  // Only whitelisted metadata is forwarded -- no PII or secrets.
  const trackBookingCreated = (identifier, metadata = {}) => {
    if (!identifier || typeof identifier !== "string" || !identifier.trim()) {
      logger.warn("[Flagsmith] booking_created tracking skipped: invalid identifier.");
      return false;
    }

    try {
      client.trackEvent(BOOKING_CREATED_EVENT, {
        identifier,
        metadata: { bookingId: String(metadata.bookingId ?? "") },
      });
      return true;
    } catch {
      logger.warn("[Flagsmith] booking_created tracking failed.");
      return false;
    }
  };

  return {
    isEnabled,
    getFeatureValue,
    getAllFlags,
    getExperimentVariant,
    trackBookingCreated,
  };
}
