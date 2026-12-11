import assert from "node:assert/strict";
import test from "node:test";
import jwt from "jsonwebtoken";

// The features route's config modules evaluate APP_ENV at import time.
// Set a test environment here (process-local only; .env is untouched) so
// importing the route does not depend on the developer's local .env.
process.env.APP_ENV = process.env.APP_ENV || "test";
process.env.NODE_ENV = process.env.NODE_ENV || "test";

const optionalAuth = (await import("../middleware/optionalAuth.js")).default;
const featuresRoutes = (await import("../routes/featuresRoutes.js")).default;

const JWT_SECRET = "synthetic-optional-auth-test-secret";
const UUID = "550e8400-e29b-41d4-a716-446655440000";

process.env.JWT_SECRET = JWT_SECRET;

function responseCapture() {
  return {
    statusCode: 200,
    body: undefined,
    jsonCalls: 0,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.jsonCalls += 1; this.body = body; return this; },
  };
}

function invoke(headers, extra = {}) {
  const req = { headers, query: {}, ...extra };
  const res = responseCapture();
  let nextCalled = false;
  optionalAuth(req, res, () => { nextCalled = true; });
  return { req, res, nextCalled };
}

function assertUnauthorized(result, forbidden = []) {
  assert.equal(result.res.statusCode, 401);
  assert.equal(result.res.jsonCalls, 1);
  assert.equal(result.nextCalled, false);
  assert.equal(result.req.user, undefined);
  assert.deepEqual(result.res.body, { success: false, message: "Unauthorized" });
  const serialized = JSON.stringify(result.res.body);
  for (const value of forbidden) {
    assert.equal(serialized.includes(value), false);
  }
  assert.equal(serialized.includes(JWT_SECRET), false);
  assert.equal(/Error|stack|at .*:\d+:\d+/.test(serialized), false);
}

test("middleware and features experiment route import and wire optionalAuth", () => {
  assert.equal(typeof optionalAuth, "function");
  const layer = featuresRoutes.stack.find(
    (entry) => entry.route?.path === "/experiment" && entry.route.methods.get,
  );
  assert.ok(layer, "GET /experiment route exists");
  assert.ok(
    layer.route.stack.some((entry) => entry.handle === optionalAuth),
    "GET /experiment uses optionalAuth",
  );
});

test("missing Authorization header continues anonymously and ignores client identity", () => {
  const result = invoke({}, {
    query: { anonymousId: UUID, userId: "client-supplied-id" },
    body: { id: "client-supplied-id" },
  });

  assert.equal(result.nextCalled, true);
  assert.equal(result.res.jsonCalls, 0);
  assert.equal(result.req.user, undefined);
});

test("valid Bearer token verifies and sets req.user from the token only", () => {
  const token = jwt.sign(
    { id: "synthetic-customer-id", role: "customer", tokenType: "customer" },
    JWT_SECRET,
  );
  const result = invoke(
    { authorization: `Bearer ${token}` },
    { query: { anonymousId: UUID, userId: "client-supplied-id" } },
  );

  assert.equal(result.nextCalled, true);
  assert.equal(result.res.jsonCalls, 0);
  assert.equal(result.req.user.id, "synthetic-customer-id");
  assert.equal(result.req.user.role, "customer");
  assert.equal(result.req.user.tokenType, "customer");
});

test("Bearer scheme is case-insensitive like the existing auth middleware", () => {
  const token = jwt.sign({ id: "synthetic-customer-id" }, JWT_SECRET);
  const result = invoke({ authorization: `bearer ${token}` });

  assert.equal(result.nextCalled, true);
  assert.equal(result.req.user.id, "synthetic-customer-id");
});

test("invalid, wrong-secret, and expired Bearer tokens return generic 401", () => {
  const invalid = "not-a-valid-jwt";
  const wrongSecret = jwt.sign({ id: "synthetic-customer-id" }, "another-secret");
  const expired = jwt.sign(
    { id: "synthetic-customer-id", exp: Math.floor(Date.now() / 1000) - 60 },
    JWT_SECRET,
  );

  for (const token of [invalid, wrongSecret, expired]) {
    assertUnauthorized(
      invoke({ authorization: `Bearer ${token}` }),
      [token, "synthetic-customer-id"],
    );
  }
});

test("unsupported schemes and malformed Bearer values return generic 401", () => {
  const validToken = jwt.sign({ id: "synthetic-customer-id" }, JWT_SECRET);
  const headers = [
    `Basic ${validToken}`,
    `Token ${validToken}`,
    `Bearerx ${validToken}`,
    `Bearer ${validToken} extra`,
    `Bearer  ${validToken}`,
    `Bearer\t${validToken}`,
  ];

  for (const authorization of headers) {
    assertUnauthorized(
      invoke({ authorization }),
      [validToken, "synthetic-customer-id"],
    );
  }
});

test("empty or whitespace-only Authorization values return generic 401", () => {
  for (const authorization of ["Bearer", "Bearer ", "Bearer    ", "Bearer \t ", " ", ""]) {
    assertUnauthorized(invoke({ authorization }));
  }
  assertUnauthorized(invoke({ authorization: ["Bearer", "abc"] }));
});

test("verified tokens without a non-empty string id return generic 401", () => {
  const payloads = [{}, { id: "" }, { id: "   " }, { id: 123 }, { userId: "synthetic-customer-id" }];
  for (const payload of payloads) {
    const token = jwt.sign(payload, JWT_SECRET);
    assertUnauthorized(
      invoke({ authorization: `Bearer ${token}` }),
      [token, "synthetic-customer-id"],
    );
  }
});
