import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, renderHook, waitFor } from "@testing-library/react";

const mocks = vi.hoisted(() => ({ getFeatureFlags: vi.fn() }));
vi.mock("../services/featureFlagsService", () => ({
  getFeatureFlags: mocks.getFeatureFlags,
  SAFE_FALLBACK: {
    ai_chatbot_enabled: false,
    voice_assistant_enabled: false,
    ai_booking_assistant_enabled: false,
    new_booking_experience: false,
  },
}));

import useFeatureFlags from "./useFeatureFlags";

describe("useFeatureFlags fail-closed behavior", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("keeps AI disabled while flags are loading", () => {
    mocks.getFeatureFlags.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useFeatureFlags());

    expect(result.current.loading).toBe(true);
    expect(result.current.isEnabled("ai_chatbot_enabled")).toBe(false);
    expect(result.current.isEnabled("ai_booking_assistant_enabled")).toBe(false);
  });

  it("uses disabled AI fallbacks when flag evaluation fails", async () => {
    mocks.getFeatureFlags.mockRejectedValue(new Error("synthetic network failure"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { result } = renderHook(() => useFeatureFlags());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe("synthetic network failure");
    expect(result.current.isEnabled("ai_chatbot_enabled")).toBe(false);
    expect(result.current.isEnabled("ai_booking_assistant_enabled")).toBe(false);
  });

  it("enables AI only after successful explicit flag evaluation", async () => {
    mocks.getFeatureFlags.mockResolvedValue({
      ai_chatbot_enabled: true,
      voice_assistant_enabled: false,
      ai_booking_assistant_enabled: true,
      new_booking_experience: false,
    });
    const { result } = renderHook(() => useFeatureFlags());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.isEnabled("ai_chatbot_enabled")).toBe(true);
    expect(result.current.isEnabled("ai_booking_assistant_enabled")).toBe(true);
  });
});
