import assert from "node:assert/strict";
import test from "node:test";
import { createReadinessHandler } from "../config/readiness.js";

function responseRecorder() {
  return {
    statusCode: undefined,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test("readiness is unavailable while MongoDB is disconnected", () => {
  const res = responseRecorder();
  const handler = createReadinessHandler({
    getMongoReadyState: () => 0,
    startupChecksPassed: true,
  });

  handler({}, res);

  assert.equal(res.statusCode, 503);
  assert.deepEqual(res.body, { ready: false });
});

test("readiness succeeds only when MongoDB and startup checks are ready", () => {
  const res = responseRecorder();
  const handler = createReadinessHandler({
    getMongoReadyState: () => 1,
    startupChecksPassed: true,
  });

  handler({}, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { ready: true });
});

test("readiness remains unavailable if a required startup check failed", () => {
  const res = responseRecorder();
  const handler = createReadinessHandler({
    getMongoReadyState: () => 1,
    startupChecksPassed: false,
  });

  handler({}, res);

  assert.equal(res.statusCode, 503);
  assert.deepEqual(res.body, { ready: false });
});
