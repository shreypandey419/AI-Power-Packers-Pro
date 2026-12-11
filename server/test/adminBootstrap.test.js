import assert from "node:assert/strict";
import test from "node:test";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import Admin from "../models/Admin.js";
import { loginAdmin } from "../controllers/adminController.js";
import {
  AdminBootstrapError,
  bootstrapFirstAdmin,
  readAdminBootstrapConfig,
} from "../utils/adminBootstrap.js";

const fixtureConfig = {
  username: "synthetic-admin",
  password: "test-only-password-value",
  mongoUri: "mongodb://localhost:27017/packers_test",
  appEnvironment: "development",
};

function createDependencies({ adminCount = 0 } = {}) {
  const state = {
    lockWrites: [],
    createdAdmins: [],
    hashInputs: [],
    logs: [],
  };

  return {
    state,
    lockCollection: {
      async insertOne(lock) {
        state.lockWrites.push(lock);
      },
    },
    AdminModel: {
      async countDocuments() {
        return adminCount;
      },
      async create(admin) {
        state.createdAdmins.push(admin);
      },
    },
    async hashPassword(password) {
      state.hashInputs.push(password);
      return "bcrypt-hash-placeholder";
    },
    logger(message) {
      state.logs.push(message);
    },
  };
}

test("fails closed when bootstrap authorization or required configuration is missing", () => {
  assert.throws(
    () => readAdminBootstrapConfig({}),
    (error) => error instanceof AdminBootstrapError && /disabled/.test(error.message),
  );
  assert.throws(
    () => readAdminBootstrapConfig({ ALLOW_ADMIN_BOOTSTRAP: "true" }),
    /APP_ENV, ADMIN_BOOTSTRAP_USERNAME, ADMIN_BOOTSTRAP_PASSWORD, and MONGO_URI are required/,
  );
});

test("accepts valid runtime configuration without logging credential values", () => {
  const config = readAdminBootstrapConfig({
    ALLOW_ADMIN_BOOTSTRAP: "true",
    APP_ENV: "development",
    ADMIN_BOOTSTRAP_USERNAME: fixtureConfig.username,
    ADMIN_BOOTSTRAP_PASSWORD: fixtureConfig.password,
    MONGO_URI: fixtureConfig.mongoUri,
  });

  assert.deepEqual(config, fixtureConfig);
});

test("requires explicit production approval and blocks remote development databases", () => {
  assert.throws(
    () => readAdminBootstrapConfig({
      ALLOW_ADMIN_BOOTSTRAP: "true",
      APP_ENV: "development",
      ADMIN_BOOTSTRAP_USERNAME: fixtureConfig.username,
      ADMIN_BOOTSTRAP_PASSWORD: fixtureConfig.password,
      MONGO_URI: "mongodb+srv://user:password@remote.example.test/packers",
    }),
    /limited to a local MongoDB host/,
  );

  assert.throws(
    () => readAdminBootstrapConfig({
      ALLOW_ADMIN_BOOTSTRAP: "true",
      APP_ENV: "production",
      ADMIN_BOOTSTRAP_USERNAME: fixtureConfig.username,
      ADMIN_BOOTSTRAP_PASSWORD: fixtureConfig.password,
      MONGO_URI: "mongodb://db.example.test:27017/packers",
    }),
    /ALLOW_PRODUCTION_ADMIN_BOOTSTRAP=true/,
  );
});

test("requires the approved MongoDB target for staging bootstrap", () => {
  assert.throws(
    () => readAdminBootstrapConfig({
      ALLOW_ADMIN_BOOTSTRAP: "true",
      APP_ENV: "staging",
      ADMIN_BOOTSTRAP_USERNAME: fixtureConfig.username,
      ADMIN_BOOTSTRAP_PASSWORD: fixtureConfig.password,
      MONGO_URI: "mongodb+srv://user:password@staging.example.test/packers_stage",
    }),
    /isolation configuration is incomplete/,
  );
});

test("does not create an admin when one already exists", async () => {
  const deps = createDependencies({ adminCount: 1 });

  await assert.rejects(
    bootstrapFirstAdmin({ config: fixtureConfig, ...deps }),
    /administrator already exists/,
  );
  assert.equal(deps.state.createdAdmins.length, 0);
  assert.equal(deps.state.hashInputs.length, 0);
  assert.equal(deps.state.lockWrites.length, 1);
});

test("prevents a second bootstrap after the permanent lock is acquired", async () => {
  const deps = createDependencies();
  deps.lockCollection.insertOne = async () => {
    throw new Error("mock duplicate lock failure");
  };

  await assert.rejects(
    bootstrapFirstAdmin({ config: fixtureConfig, ...deps }),
    /lock is unavailable or already used/,
  );
  assert.equal(deps.state.createdAdmins.length, 0);
  assert.equal(deps.state.hashInputs.length, 0);
});

test("replaces hash failures with a generic error without leaking credentials", async () => {
  const deps = createDependencies();
  deps.hashPassword = async () => {
    throw new Error(fixtureConfig.password);
  };

  await assert.rejects(
    bootstrapFirstAdmin({ config: fixtureConfig, ...deps }),
    (error) => !error.message.includes(fixtureConfig.password),
  );
  assert.deepEqual(deps.state.logs, []);
});

test("hashes the password and emits logs without credential values", async () => {
  const deps = createDependencies();
  deps.hashPassword = async (password) => bcrypt.hash(password, 4);

  const result = await bootstrapFirstAdmin({ config: fixtureConfig, ...deps });

  assert.deepEqual(result, { created: true });
  assert.equal(deps.state.createdAdmins.length, 1);
  const createdAdmin = deps.state.createdAdmins[0];
  assert.equal(createdAdmin.username, fixtureConfig.username);
  assert.notEqual(createdAdmin.password, fixtureConfig.password);
  assert.equal(await bcrypt.compare(fixtureConfig.password, createdAdmin.password), true);
  const logs = deps.state.logs.join(" ");
  assert.equal(logs.includes(fixtureConfig.password), false);
  assert.equal(logs.includes(fixtureConfig.username), false);
});

test("importing the CLI does not connect or provision automatically", async () => {
  const mongoose = (await import("mongoose")).default;
  const originalConnect = mongoose.connect;
  let connectCalls = 0;
  mongoose.connect = async () => {
    connectCalls += 1;
  };

  try {
    await import("../createAdmin.js?import-side-effect-check");
    assert.equal(connectCalls, 0);
  } finally {
    mongoose.connect = originalConnect;
  }
});

test("existing admin login accepts the provisioned username and bcrypt password format", async () => {
  const loginPassword = "synthetic-login-password";
  const jwtSecret = "synthetic-test-signing-value";
  const storedHash = await bcrypt.hash(loginPassword, 4);
  const previousFindOne = Admin.findOne;
  const previousJwtSecret = process.env.JWT_SECRET;
  let responseBody;

  Admin.findOne = async ({ username }) => (username === fixtureConfig.username
    ? { _id: "synthetic-admin-id", username, password: storedHash }
    : null);
  process.env.JWT_SECRET = jwtSecret;

  try {
    await loginAdmin(
      { body: { username: fixtureConfig.username, password: loginPassword } },
      {
        json(body) {
          responseBody = body;
          return this;
        },
        status() {
          return this;
        },
      },
    );

    assert.equal(responseBody.success, true);
    assert.equal(jwt.verify(responseBody.token, jwtSecret).id, "synthetic-admin-id");
    assert.equal(jwt.verify(responseBody.token, jwtSecret).tokenType, "admin");
  } finally {
    Admin.findOne = previousFindOne;
    if (previousJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousJwtSecret;
  }
});
