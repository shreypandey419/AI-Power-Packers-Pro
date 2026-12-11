import assert from "node:assert/strict";
import test from "node:test";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import auth from "../middleware/auth.js";
import { createAIRouter } from "../routes/aiRoutes.js";

test("POST /chat requires the existing customer authentication middleware", () => {
  const router = createAIRouter({
    controller: { chat() {} },
  });
  const route = router.stack.find((layer) =>
    layer.route?.path === "/chat" && layer.route.methods.post);

  assert.ok(route);
  assert.equal(route.route.stack[0].handle, auth);
  assert.equal(typeof route.route.stack[1].handle, "function");
});

test("AI route authentication rejects missing and invalid customer tokens", async (t) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "synthetic-ai-route-test-secret";
  t.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const router = createAIRouter({ controller: { chat() {} } });
  const route = router.stack.find((layer) =>
    layer.route?.path === "/chat" && layer.route.methods.post);
  const authenticate = route.route.stack[0].handle;

  for (const token of [undefined, "invalid-token"]) {
    const req = { headers: token ? { authorization: `Bearer ${token}` } : {} };
    const res = {
      statusCode: 200,
      body: undefined,
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; },
    };
    let nextCalled = false;
    await authenticate(req, res, () => { nextCalled = true; });
    assert.equal(res.statusCode, 401);
    assert.equal(nextCalled, false);
  }

  const previousFindById = User.findById;
  User.findById = (id) => ({
    select: async () => ({ _id: { toString: () => id }, role: "customer" }),
  });
  try {
    const customerToken = jwt.sign(
      { id: "synthetic-ai-customer", tokenType: "customer" },
      "synthetic-ai-route-test-secret",
    );
    const req = { headers: { authorization: `Bearer ${customerToken}` } };
    const res = {
      statusCode: 200,
      body: undefined,
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; },
    };
    let nextCalled = false;
    await authenticate(req, res, () => { nextCalled = true; });
    assert.equal(res.statusCode, 200);
    assert.equal(nextCalled, true);
  } finally {
    User.findById = previousFindById;
  }
});
