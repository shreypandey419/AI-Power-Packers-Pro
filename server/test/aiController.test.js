import assert from "node:assert/strict";
import test from "node:test";
import {
  AI_MESSAGE_MAX_BYTES,
  createAIController,
} from "../controllers/aiController.js";

function responseCapture() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

async function invoke(controller, message) {
  const res = responseCapture();
  await controller.chat({ body: message === undefined ? undefined : { message } }, res);
  return res;
}

test("rejects missing and invalid messages before evaluating flags", async () => {
  let flagCalls = 0;
  const controller = createAIController({
    isFeatureEnabled: async () => { flagCalls += 1; return true; },
    generateResponse: async () => "unused",
  });

  for (const value of [undefined, "", "   ", 4, "x".repeat(AI_MESSAGE_MAX_BYTES + 1)]) {
    const res = await invoke(controller, value);
    assert.equal(res.statusCode, 400);
  }
  assert.equal(flagCalls, 0);
});

test("rejects AI requests unless the server-side chatbot flag is enabled", async () => {
  let generated = false;
  let evaluatedFlag;
  const controller = createAIController({
    isFeatureEnabled: async (name) => { evaluatedFlag = name; return false; },
    generateResponse: async () => { generated = true; return "unused"; },
  });

  const res = await invoke(controller, "hello");
  assert.equal(res.statusCode, 403);
  assert.equal(evaluatedFlag, "ai_chatbot_enabled");
  assert.equal(generated, false);
});

test("AI stays disabled when feature evaluation returns the fallback value", async () => {
  let generated = false;
  const controller = createAIController({
    isFeatureEnabled: async () => false,
    generateResponse: async () => { generated = true; return "unused"; },
  });

  const res = await invoke(controller, "hello");
  assert.equal(res.statusCode, 403);
  assert.equal(generated, false);
});

test("fails closed when feature evaluation fails", async () => {
  let generated = false;
  const controller = createAIController({
    isFeatureEnabled: async () => { throw new Error("mock flag detail"); },
    generateResponse: async () => { generated = true; return "unused"; },
  });

  const res = await invoke(controller, "hello");
  assert.equal(res.statusCode, 503);
  assert.deepEqual(res.body, {
    success: false,
    message: "AI assistant is currently unavailable.",
  });
  assert.equal(generated, false);
  assert.equal(JSON.stringify(res.body).includes("mock flag detail"), false);
});

test("returns successful mocked AI responses", async () => {
  const controller = createAIController({
    isFeatureEnabled: async () => true,
    generateResponse: async (message) => `reply: ${message}`,
  });

  const res = await invoke(controller, " hello ");
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { success: true, reply: "reply: hello" });
});

test("hides provider errors from the response and logs nothing", async () => {
  const originalError = console.error;
  const originalLog = console.log;
  let logs = 0;
  console.error = () => { logs += 1; };
  console.log = () => { logs += 1; };

  try {
    const controller = createAIController({
      isFeatureEnabled: async () => true,
      generateResponse: async () => { throw new Error("mock provider detail"); },
    });
    const res = await invoke(controller, "hello");
    assert.equal(res.statusCode, 503);
    assert.equal(JSON.stringify(res.body).includes("mock provider detail"), false);
    assert.equal(logs, 0);
  } finally {
    console.error = originalError;
    console.log = originalLog;
  }
});
