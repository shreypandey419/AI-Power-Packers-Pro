import { createElement } from "react";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import useABTest from "./useABTest";

const API_URL = "https://api.test.invalid";
const UUID_A = "550e8400-e29b-41d4-a716-446655440000";
const UUID_B = "6ba7b810-9dad-41d1-80b4-00c04fd430c8";

function response(variant, overrides = {}) {
  return {
    ok: true,
    status: 200,
    json: vi.fn().mockResolvedValue({ success: true, variant, ...overrides }),
  };
}

function setIdentity(identity = UUID_A) {
  localStorage.setItem("ab_test_identity", identity);
}

async function waitUntilFinished(result) {
  await waitFor(() => expect(result.current.loading).toBe(false));
}

describe("useABTest", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response("control")));
    vi.stubGlobal("crypto", { randomUUID: vi.fn(() => UUID_B) });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("reuses a valid UUID v4 and requests the configured API with anonymousId", async () => {
    setIdentity();
    const { result } = renderHook(() => useABTest());
    await waitUntilFinished(result);

    expect(fetch).toHaveBeenCalledOnce();
    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe(`${API_URL}/api/features/experiment?anonymousId=${UUID_A}`);
    expect(options.headers).toEqual({});
    expect(options.signal).toBeInstanceOf(AbortSignal);
    expect(result.current.variant).toBe("control");
    expect(result.current.isExperiment()).toBe(false);
    expect(localStorage.getItem(`ab_test_booking_experience_${UUID_A}`)).toBe("control");
  });

  it("generates and saves a UUID v4 when identity is missing", async () => {
    const { result } = renderHook(() => useABTest());
    await waitUntilFinished(result);

    expect(crypto.randomUUID).toHaveBeenCalledOnce();
    expect(localStorage.getItem("ab_test_identity")).toBe(UUID_B);
    expect(fetch.mock.calls[0][0]).toContain(`anonymousId=${UUID_B}`);
  });

  it("replaces an invalid stored identity", async () => {
    localStorage.setItem("ab_test_identity", "customer-123");
    const { result } = renderHook(() => useABTest());
    await waitUntilFinished(result);

    expect(localStorage.getItem("ab_test_identity")).toBe(UUID_B);
    expect(fetch.mock.calls[0][0]).toContain(`anonymousId=${UUID_B}`);
  });

  it("falls back to control when UUID generation fails", async () => {
    vi.stubGlobal("crypto", { randomUUID: vi.fn(() => { throw new Error("unavailable"); }) });
    const { result } = renderHook(() => useABTest());
    await waitUntilFinished(result);

    expect(result.current.variant).toBe("control");
    expect(result.current.error).toBeInstanceOf(Error);
    expect(fetch).not.toHaveBeenCalled();
    expect(localStorage.getItem("ab_test_booking_experience_")).toBeNull();
  });

  it("never reads a customer ID and sends a token only as Bearer authorization", async () => {
    setIdentity();
    localStorage.setItem("customerToken", "test-token");
    localStorage.setItem(`ab_test_booking_experience_${UUID_A}`, "experiment");
    const getItem = vi.spyOn(Storage.prototype, "getItem");

    const { result } = renderHook(() => useABTest());
    await waitUntilFinished(result);

    expect(result.current.variant).toBe("control");
    expect(fetch).toHaveBeenCalledOnce();
    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe(`${API_URL}/api/features/experiment?anonymousId=${UUID_A}`);
    expect(url).not.toContain("customerId");
    expect(options.headers).toEqual({ Authorization: "Bearer test-token" });
    expect(getItem.mock.calls.flat().some((value) => /customer.?id/i.test(value))).toBe(false);
    expect(localStorage.getItem(`ab_test_booking_experience_${UUID_A}`)).toBe("experiment");
  });

  it.each(["control", "experiment"])("accepts and caches the %s assignment", async (variant) => {
    setIdentity();
    fetch.mockResolvedValue(response(variant));
    const { result } = renderHook(() => useABTest("checkout"));
    await waitUntilFinished(result);

    expect(result.current.variant).toBe(variant);
    expect(result.current.isExperiment()).toBe(variant === "experiment");
    expect(localStorage.getItem(`ab_test_checkout_${UUID_A}`)).toBe(variant);
  });

  it("rejects unknown variants without caching fallback control", async () => {
    setIdentity();
    fetch.mockResolvedValue(response("rollout"));
    const { result } = renderHook(() => useABTest());
    await waitUntilFinished(result);

    expect(result.current.variant).toBe("control");
    expect(result.current.error).toBeInstanceOf(Error);
    expect(localStorage.getItem(`ab_test_booking_experience_${UUID_A}`)).toBeNull();
  });

  it.each([
    ["malformed JSON", response("experiment")],
    ["HTTP errors", { ok: false, status: 503, json: vi.fn() }],
    ["network failures", new Error("offline")],
  ])("falls back safely for %s and never caches control", async (_name, resultOrError) => {
    setIdentity();
    if (resultOrError instanceof Error) fetch.mockRejectedValue(resultOrError);
    else if (_name === "malformed JSON") {
      resultOrError.json.mockRejectedValue(new SyntaxError("bad JSON"));
      fetch.mockResolvedValue(resultOrError);
    }
    else fetch.mockResolvedValue(resultOrError);

    const { result } = renderHook(() => useABTest());
    await waitUntilFinished(result);

    expect(result.current.variant).toBe("control");
    expect(result.current.error).toBeInstanceOf(Error);
    expect(localStorage.getItem(`ab_test_booking_experience_${UUID_A}`)).toBeNull();
  });

  it("uses separate assignment caches for distinct anonymous identities", async () => {
    setIdentity(UUID_A);
    fetch.mockResolvedValueOnce(response("experiment")).mockResolvedValueOnce(response("control"));
    const first = renderHook(() => useABTest());
    await waitUntilFinished(first.result);
    first.unmount();

    localStorage.setItem("ab_test_identity", UUID_B);
    const second = renderHook(() => useABTest());
    await waitUntilFinished(second.result);

    expect(second.result.current.variant).toBe("control");
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(localStorage.getItem(`ab_test_booking_experience_${UUID_A}`)).toBe("experiment");
    expect(localStorage.getItem(`ab_test_booking_experience_${UUID_B}`)).toBe("control");
  });

  it("uses separate assignment caches for distinct experiment names", async () => {
    setIdentity();
    fetch.mockResolvedValueOnce(response("experiment")).mockResolvedValueOnce(response("control"));
    const first = renderHook(() => useABTest("checkout"));
    await waitUntilFinished(first.result);
    first.unmount();

    const second = renderHook(() => useABTest("booking"));
    await waitUntilFinished(second.result);

    expect(fetch).toHaveBeenCalledTimes(2);
    expect(localStorage.getItem(`ab_test_checkout_${UUID_A}`)).toBe("experiment");
    expect(localStorage.getItem(`ab_test_booking_${UUID_A}`)).toBe("control");
  });

  it("uses a valid identity-and-experiment cache entry without a request", async () => {
    setIdentity();
    localStorage.setItem(`ab_test_booking_experience_${UUID_A}`, "experiment");
    const { result } = renderHook(() => useABTest());
    await waitUntilFinished(result);

    expect(result.current.variant).toBe("experiment");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("does not access browser APIs during server render", () => {
    const getItem = vi.spyOn(Storage.prototype, "getItem");
    const html = renderToString(createElement(() => {
      const assignment = useABTest();
      return createElement("span", null, assignment.loading ? "loading" : assignment.variant);
    }));

    expect(html).toContain("loading");
    expect(getItem).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(crypto.randomUUID).not.toHaveBeenCalled();
  });

  it("aborts an in-flight request and does not update after unmount", async () => {
    setIdentity();
    let resolveRequest;
    fetch.mockImplementation(() => {
      resolveRequest = () => response("experiment");
      return new Promise((resolve) => { resolveRequest.resolve = resolve; });
    });
    const { result, unmount } = renderHook(() => useABTest());
    await waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    const signal = fetch.mock.calls[0][1].signal;
    const resultBeforeUnmount = result.current;
    unmount();

    expect(signal.aborted).toBe(true);
    await act(async () => {
      resolveRequest.resolve(response("experiment"));
      await Promise.resolve();
    });
    expect(result.current).toBe(resultBeforeUnmount);
  });

  it("ignores the aborted first effect under React Strict Mode", async () => {
    setIdentity();
    let resolveFirst;
    fetch
      .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
      .mockResolvedValueOnce(response("experiment"));
    const { result } = renderHook(() => useABTest(), { reactStrictMode: true });
    expect(fetch).toHaveBeenCalledTimes(2);
    await waitUntilFinished(result);

    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
    expect(result.current.variant).toBe("experiment");
    await act(async () => {
      resolveFirst(response("control"));
      await Promise.resolve();
    });
    expect(result.current.variant).toBe("experiment");
  });
});
