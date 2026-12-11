import assert from "node:assert/strict";
import test from "node:test";
import jwt from "jsonwebtoken";
import Admin from "../models/Admin.js";
import User from "../models/User.js";
import auth, { adminAuth } from "../middleware/auth.js";
import adminRoutes from "../routes/adminRoutes.js";
import bookingRoutes from "../routes/bookingRoutes.js";
import leadRoutes from "../routes/leadRoutes.js";
import notificationRoutes from "../routes/notificationRoutes.js";
import quotationRoutes from "../routes/quotationRoutes.js";
import dashboardRoutes from "../routes/dashboardRoutes.js";
import reviewRoutes from "../routes/reviewRoutes.js";
import aiRoutes from "../routes/aiRoutes.js";

const JWT_SECRET = "synthetic-authorization-test-secret";

function responseCapture() {
  return {
    statusCode: 200,
    body: undefined,
    jsonCalls: 0,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.jsonCalls += 1; this.body = body; return this; },
  };
}

test("missing and malformed bearer headers produce one 401 response without continuing", async () => {
  for (const middleware of [auth, adminAuth]) {
    for (const token of [undefined, "not-a-valid-jwt"]) {
      const result = await invoke(middleware, token);
      assert.equal(result.res.statusCode, 401);
      assert.equal(result.res.jsonCalls, 1);
      assert.equal(result.nextCalled, false);
    }
  }
});

async function invoke(middleware, token) {
  const req = { headers: token ? { authorization: `Bearer ${token}` } : {} };
  const res = responseCapture();
  let nextCalled = false;
  await middleware(req, res, () => { nextCalled = true; });
  return { req, res, nextCalled };
}

function assertRouteUsesGuard(router, path, method, guard) {
  const routeLayer = router.stack.find((layer) =>
    layer.route?.path === path && layer.route.methods[method]);
  assert.ok(routeLayer, `${method.toUpperCase()} ${path} route exists`);
  assert.ok(
    routeLayer.route.stack.some((layer) => layer.handle === guard),
    `${method.toUpperCase()} ${path} uses the required authorization middleware`,
  );
}

test("customer tokens are denied by admin authorization regardless of role claim", async (t) => {
  const previousSecret = process.env.JWT_SECRET;
  const previousAdminFindById = Admin.findById;
  process.env.JWT_SECRET = JWT_SECRET;
  let adminLookupCount = 0;
  Admin.findById = () => {
    adminLookupCount += 1;
    return { select: async () => null };
  };
  t.after(() => {
    Admin.findById = previousAdminFindById;
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const customerToken = jwt.sign(
    { id: "synthetic-customer-id", role: "admin", tokenType: "customer" },
    JWT_SECRET,
  );
  const result = await invoke(adminAuth, customerToken);

  assert.equal(result.res.statusCode, 403);
  assert.equal(result.nextCalled, false);
  assert.equal(adminLookupCount, 0);
});

test("admin authorization requires a matching Admin record and accepts a valid admin identity", async (t) => {
  const previousSecret = process.env.JWT_SECRET;
  const previousAdminFindById = Admin.findById;
  process.env.JWT_SECRET = JWT_SECRET;
  Admin.findById = (id) => ({
    select: async () => (id === "synthetic-admin-id"
      ? { _id: { toString: () => id }, username: "synthetic-admin" }
      : null),
  });
  t.after(() => {
    Admin.findById = previousAdminFindById;
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const unregisteredAdminToken = jwt.sign(
    { id: "unregistered-admin-id", role: "admin", tokenType: "admin" },
    JWT_SECRET,
  );
  const rejected = await invoke(adminAuth, unregisteredAdminToken);
  assert.equal(rejected.res.statusCode, 403);
  assert.equal(rejected.nextCalled, false);

  const adminToken = jwt.sign(
    { id: "synthetic-admin-id", tokenType: "admin" },
    JWT_SECRET,
  );
  const accepted = await invoke(adminAuth, adminToken);
  assert.equal(accepted.res.statusCode, 200);
  assert.equal(accepted.nextCalled, true);
  assert.deepEqual(accepted.req.admin, {
    id: "synthetic-admin-id",
    username: "synthetic-admin",
  });
});

test("customer authorization uses the persisted customer role, not a role claim", async (t) => {
  const previousSecret = process.env.JWT_SECRET;
  const previousUserFindById = User.findById;
  process.env.JWT_SECRET = JWT_SECRET;
  User.findById = (id) => ({
    select: async () => (id === "synthetic-customer-id"
      ? { _id: { toString: () => id }, role: "customer" }
      : null),
  });
  t.after(() => {
    User.findById = previousUserFindById;
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const customerToken = jwt.sign(
    { id: "synthetic-customer-id", role: "admin", tokenType: "customer" },
    JWT_SECRET,
  );
  const accepted = await invoke(auth, customerToken);
  assert.equal(accepted.res.statusCode, 200);
  assert.equal(accepted.nextCalled, true);
  assert.deepEqual(accepted.req.user, {
    id: "synthetic-customer-id",
    role: "customer",
    tokenType: "customer",
  });

  const adminToken = jwt.sign(
    { id: "synthetic-admin-id", role: "customer", tokenType: "admin" },
    JWT_SECRET,
  );
  const rejected = await invoke(auth, adminToken);
  assert.equal(rejected.res.statusCode, 403);
  assert.equal(rejected.nextCalled, false);
});

test("admin-only application routes use admin authorization", () => {
  assertRouteUsesGuard(adminRoutes, "/dashboard", "get", adminAuth);
  assertRouteUsesGuard(bookingRoutes, "/", "get", adminAuth);
  assertRouteUsesGuard(bookingRoutes, "/:id", "put", adminAuth);
  assertRouteUsesGuard(bookingRoutes, "/export/excel", "get", adminAuth);
  assertRouteUsesGuard(leadRoutes, "/", "get", adminAuth);
  assertRouteUsesGuard(leadRoutes, "/export/excel", "get", adminAuth);
  assertRouteUsesGuard(leadRoutes, "/:id/status", "put", adminAuth);
  assertRouteUsesGuard(leadRoutes, "/:id", "delete", adminAuth);
  assertRouteUsesGuard(notificationRoutes, "/", "get", adminAuth);
  assertRouteUsesGuard(quotationRoutes, "/test-email", "post", adminAuth);
  assertRouteUsesGuard(dashboardRoutes, "/stats", "get", adminAuth);
  assertRouteUsesGuard(reviewRoutes, "/:id", "delete", adminAuth);
});

test("AI chat route uses customer authorization", () => {
  assertRouteUsesGuard(aiRoutes, "/chat", "post", auth);
});
