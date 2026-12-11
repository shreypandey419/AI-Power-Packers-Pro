import assert from "node:assert/strict";
import test from "node:test";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { createAuthController } from "../controllers/authControllerFactory.js";

const JWT_SECRET = "synthetic-auth-response-test-secret";

function responseCapture() {
  return {
    statusCode: 200,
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

function makeUser(overrides = {}) {
  return {
    _id: "synthetic-customer-id",
    name: "Synthetic Customer",
    email: "customer@example.test",
    phone: "0000000000",
    password: "stored-password-hash",
    profileImage: "",
    role: "customer",
    provider: "local",
    dob: "",
    gender: "Male",
    address: "",
    city: "",
    state: "",
    pincode: "",
    createdAt: new Date("2025-01-01T00:00:00.000Z"),
    updatedAt: new Date("2025-01-01T00:00:00.000Z"),
    ...overrides,
  };
}

function assertSafeResponseUser(user) {
  assert.equal(Object.hasOwn(user, "password"), false);
  assert.equal(JSON.stringify(user).includes("stored-password-hash"), false);
  assert.equal(user.name, "Synthetic Customer");
  assert.equal(user.email, "customer@example.test");
  assert.equal(typeof user.phone, "string");
  assert.equal(user.role, "customer");
}

test("registration response excludes the stored password hash", async () => {
  const createdInput = {};
  const controller = createAuthController({
    verifyIdToken: async () => ({ name: "Synthetic Customer", email: "customer@example.test" }),
    UserModel: {
      async findOne() { return null; },
      async create(value) {
        Object.assign(createdInput, value);
        return makeUser({ password: value.password });
      },
    },
  });
  const res = responseCapture();

  await controller.register({
    body: {
      name: "Synthetic Customer",
      email: "customer@example.test",
      phone: "0000000000",
      password: "synthetic-password",
    },
  }, res);

  assert.equal(res.statusCode, 201);
  assert.notEqual(createdInput.password, "synthetic-password");
  assertSafeResponseUser(res.body.user);
});

test("password login response excludes the stored password hash", async (t) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = JWT_SECRET;
  t.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const passwordHash = await bcrypt.hash("synthetic-password", 4);
  const controller = createAuthController({
    UserModel: { async findOne() { return makeUser({ password: passwordHash }); } },
  });
  const res = responseCapture();

  await controller.login({
    body: { email: "customer@example.test", password: "synthetic-password" },
  }, res);

  assert.equal(res.statusCode, 200);
  assertSafeResponseUser(res.body.user);
  assert.equal(jwt.verify(res.body.token, JWT_SECRET).tokenType, "customer");
});

test("Google login response excludes password fields", async (t) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = JWT_SECRET;
  t.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const controller = createAuthController({
    verifyIdToken: async () => ({ name: "Synthetic Customer", email: "customer@example.test" }),
    UserModel: {
      async findOne() { return null; },
      async create(value) { return makeUser({ ...value, _id: "synthetic-google-customer" }); },
    },
  });
  const res = responseCapture();

  await controller.googleLogin({ body: { idToken: "synthetic-firebase-token" } }, res);

  assert.equal(res.statusCode, 200);
  assertSafeResponseUser(res.body.user);
  assert.equal(jwt.verify(res.body.token, JWT_SECRET).tokenType, "customer");
});
