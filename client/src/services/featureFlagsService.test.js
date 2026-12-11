import { describe, expect, it } from "vitest";
import { SAFE_FALLBACK } from "./featureFlagsService";

describe("feature flag safety defaults", () => {
  it("keeps AI features disabled when flag evaluation is unavailable", () => {
    expect(SAFE_FALLBACK).toEqual({
      ai_chatbot_enabled: false,
      voice_assistant_enabled: false,
      ai_booking_assistant_enabled: false,
      new_booking_experience: false,
    });
  });
});
