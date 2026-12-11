import assert from "node:assert/strict";
import test from "node:test";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { createAuthController } from "../controllers/authControllerFactory.js";

const JWT_SECRET = "synthetic-google-login-test-secret";

function responseCapture() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

function withSecret(t) {
  const previous = process.env.JWT_SECRET;
  process.env.JWT_SECRET = JWT_SECRET;
  t.after(() => {
    if (previous === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previous;
  });
}

// --- Real User model validation (no DB connection required) ----------------

test("User model allows a Google account without phone or password", async () => {
  const user = new User({ name: "Google Person", email: "google@example.test", provider: "google" });
  const err = user.validateSync();
  assert.equal(err, undefined);
  assert.equal(user.phone, "");
  assert.equal(user.password, undefined);
});

test("User model still requires phone and password for local accounts", async () => {
  const missingPhone = new User({ name: "Local Person", email: "a@example.test", password: "hash", provider: "local" });
  assert.ok(missingPhone.validateSync().errors.phone);
  const missingPassword = new User({ name: "Local Person", email: "b@example.test", phone: "0000000000", provider: "local" });
  assert.ok(missingPassword.validateSync().errors.password);
  const complete = new User({ name: "Local Person", email: "c@example.test", phone: "0000000000", password: "hash", provider: "local" });
  assert.equal(complete.validateSync(), undefined);
});

// --- Controller behavior ----------------------------------------------------

test("googleLogin creates a new Google user without phone/password/token-as-password", async (t) => {
  withSecret(t);
  let createdInput;
  const controller = createAuthController({
    verifyIdToken: async (idToken) => {
      assert.equal(idToken, "synthetic-firebase-token");
      return { name: "Google Person", email: "Google@Example.Test" };
    },
    UserModel: {
      async findOne() { return null; },
      async create(value) {
        createdInput = value;
        return { _id: "google-customer-id", name: value.name, email: value.email, phone: "", provider: "google", role: "customer" };
      },
    },
  });
  const res = responseCapture();

  await controller.googleLogin({ body: { idToken: "synthetic-firebase-token" } }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(createdInput.provider, "google");
  assert.equal(createdInput.email, "google@example.test");
  assert.equal(Object.hasOwn(createdInput, "password"), false);
  assert.equal(Object.hasOwn(createdInput, "phone"), false);
  assert.equal(JSON.stringify(res.body).includes("synthetic-firebase-token"), false);
  assert.equal(jwt.verify(res.body.token, JWT_SECRET).id, "google-customer-id");
});

test("googleLogin links an existing local account without overwriting its password or phone", async (t) => {
  withSecret(t);
  const existing = {
    _id: "local-customer-id",
    name: "Local Person",
    email: "person@example.test",
    phone: "0000000000",
    password: "stored-password-hash",
    provider: "local",
    role: "customer",
    async save() { this.saved = true; },
  };
  let createCalls = 0;
  const controller = createAuthController({
    verifyIdToken: async () => ({ name: "Google Person", email: "person@example.test" }),
    UserModel: {
      async findOne() { return existing; },
      async create() { createCalls += 1; },
    },
  });
  const res = responseCapture();

  await controller.googleLogin({ body: { idToken: "synthetic-firebase-token" } }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(createCalls, 0);
  assert.equal(existing.provider, "google");
  assert.equal(existing.password, "stored-password-hash");
  assert.equal(existing.phone, "0000000000");
  assert.equal(existing.saved, true);
  assert.equal(Object.hasOwn(res.body.user, "password"), false);
});

test("googleLogin returns generic 401 for invalid tokens and missing email", async (t) => {
  withSecret(t);
  const badToken = createAuthController({
    verifyIdToken: async () => { throw new Error("synthetic provider detail"); },
    UserModel: { async findOne() { return assert.fail("must not query users"); } },
  });
  const res1 = responseCapture();
  await badToken.googleLogin({ body: { idToken: "bad-token" } }, res1);
  assert.equal(res1.statusCode, 401);
  assert.deepEqual(res1.body, { success: false, message: "Invalid Google credentials." });

  const noEmail = createAuthController({
    verifyIdToken: async () => ({ name: "No Email" }),
    UserModel: { async findOne() { return assert.fail("must not query users"); } },
  });
  const res2 = responseCapture();
  await noEmail.googleLogin({ body: { idToken: "synthetic-firebase-token" } }, res2);
  assert.equal(res2.statusCode, 401);
});
