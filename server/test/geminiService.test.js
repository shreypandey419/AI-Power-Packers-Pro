import assert from "node:assert/strict";
import test from "node:test";
import {
  createGeminiService,
  GeminiUnavailableError,
} from "../services/geminiService.js";

test("does not call Gemini when the server key is missing", async () => {
  let fetchCalls = 0;
  const generate = createGeminiService({
    getApiKey: () => "",
    fetchImpl: async () => { fetchCalls += 1; },
  });

  await assert.rejects(generate("hello"), GeminiUnavailableError);
  assert.equal(fetchCalls, 0);
});

test("sends a server-side request and returns the mocked reply", async () => {
  let request;
  const generate = createGeminiService({
    getApiKey: () => "unit-test-placeholder",
    fetchImpl: async (url, options) => {
      request = { url, options };
      return {
        ok: true,
        async json() {
          return { candidates: [{ content: { parts: [{ text: "mocked reply" }] } }] };
        },
      };
    },
  });

  assert.equal(await generate("hello"), "mocked reply");
  assert.match(request.url, /models\/gemini-2\.5-flash:generateContent$/);
  assert.equal(request.options.method, "POST");
  assert.equal(new Headers(request.options.headers).has("x-goog-api-key"), true);
  assert.equal(request.url.includes("key="), false);
  assert.match(JSON.parse(request.options.body).contents[0].parts[0].text, /hello/);
});

test("converts provider failures to a generic error without logging details", async () => {
  const generate = createGeminiService({
    getApiKey: () => "unit-test-placeholder",
    fetchImpl: async () => { throw new Error("mock provider detail"); },
  });

  await assert.rejects(generate("hello"), (error) => {
    assert.equal(error.message, "Gemini service is unavailable.");
    assert.equal(error.message.includes("mock provider detail"), false);
    return error instanceof GeminiUnavailableError;
  });
});
