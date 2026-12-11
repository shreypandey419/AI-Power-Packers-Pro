import assert from "node:assert/strict";
import test from "node:test";
import {
  assertFlagsmithReady,
  assertProductionConfig,
  assertStagingMongoTarget,
  createCorsOriginGuard,
  getAppEnvironment,
  getCorsAllowedOrigins,
  getRuntimeSecurityConfig,
  isFlagsmithRequiredEnvironment,
} from "../config/runtimeSecurity.js";

const stagingEnvironment = {
  APP_ENV: "staging",
  CORS_ALLOWED_ORIGINS: "https://staging.example.test",
  MONGO_URI: "mongodb+srv://user:password@staging.example.test/packers_staging",
  STAGING_MONGO_HOST: "staging.example.test",
  STAGING_MONGO_DATABASE: "packers_staging",
  PRODUCTION_MONGO_HOST: "prod.example.test",
  PRODUCTION_MONGO_DATABASE: "packers_prod",
  FLAGSMITH_SERVER_KEY: "test-only-placeholder",
};

test("allows configured CORS origins and rejects unknown origins", () => {
  const allowed = new Set(getCorsAllowedOrigins(stagingEnvironment));
  const guard = createCorsOriginGuard(allowed);
  let allowedNext = false;
  guard({ headers: { origin: "https://staging.example.test" } }, {}, () => {
    allowedNext = true;
  });
  assert.equal(allowedNext, true);

  let rejectedStatus;
  let rejectedBody;
  guard(
    { headers: { origin: "https://unknown.example.test" } },
    {
      status(code) {
        rejectedStatus = code;
        return this;
      },
      json(body) {
        rejectedBody = body;
      },
    },
    () => assert.fail("Unknown origin must not proceed"),
  );
  assert.equal(rejectedStatus, 403);
  assert.equal(rejectedBody.message, "Origin not allowed.");
});

test("requires explicit CORS configuration outside local development", () => {
  assert.throws(
    () => getCorsAllowedOrigins({ APP_ENV: "production" }),
    /CORS_ALLOWED_ORIGINS is required/,
  );
  assert.throws(
    () => getCorsAllowedOrigins({ APP_ENV: "staging", CORS_ALLOWED_ORIGINS: "*" }),
    /explicit origins only/,
  );
});

test("accepts an approved isolated staging MongoDB target", () => {
  assert.doesNotThrow(() => assertStagingMongoTarget(stagingEnvironment));
});

test("rejects the production MongoDB host in staging", () => {
  const env = {
    ...stagingEnvironment,
    MONGO_URI: "mongodb+srv://user:password@prod.example.test/packers_staging",
  };
  assert.throws(() => assertStagingMongoTarget(env), /approved staging MongoDB target/);
});

test("fails closed when staging database isolation restrictions are missing", () => {
  const env = { ...stagingEnvironment };
  delete env.STAGING_MONGO_DATABASE;
  assert.throws(() => assertStagingMongoTarget(env), /isolation configuration is incomplete/);
});

test("requires a Flagsmith key in staging", () => {
  const env = { ...stagingEnvironment };
  delete env.FLAGSMITH_SERVER_KEY;
  assert.throws(() => assertFlagsmithReady(env), /FLAGSMITH_SERVER_KEY is required in staging/);
});

test("requires a Flagsmith key in production (fail fast, never silent fallback)", () => {
  const env = { APP_ENV: "production", CORS_ALLOWED_ORIGINS: "https://example.test" };
  assert.equal(isFlagsmithRequiredEnvironment(env), true);
  assert.throws(() => assertFlagsmithReady(env), /FLAGSMITH_SERVER_KEY is required in production/);
  assert.throws(() => getRuntimeSecurityConfig(env), /FLAGSMITH_SERVER_KEY is required in production/);
});

test("production configuration requires a parseable MONGO_URI and JWT_SECRET", () => {
  const base = {
    APP_ENV: "production",
    CORS_ALLOWED_ORIGINS: "https://example.test",
    FLAGSMITH_SERVER_KEY: "ser-test-placeholder",
  };
  assert.throws(() => getRuntimeSecurityConfig(base), /MONGO_URI is required in production/);
  assert.throws(
    () => getRuntimeSecurityConfig({ ...base, MONGO_URI: "not-a-mongo-uri" }),
    /MongoDB connection configuration is invalid|Unsupported MongoDB protocol/,
  );
  const withMongo = { ...base, MONGO_URI: "mongodb://127.0.0.1:27017/packers_prod" };
  assert.throws(() => getRuntimeSecurityConfig(withMongo), /JWT_SECRET is required in production/);
  assert.doesNotThrow(() => getRuntimeSecurityConfig({ ...withMongo, JWT_SECRET: "test-secret" }));
});

test("production config guard is a no-op outside production", () => {
  assert.doesNotThrow(() => assertProductionConfig({ APP_ENV: "development" }));
  assert.doesNotThrow(() => assertProductionConfig({ APP_ENV: "staging" }));
  assert.doesNotThrow(() => assertProductionConfig({ APP_ENV: "test" }));
});

test("Flagsmith key requirement covers staging and production only", () => {
  assert.equal(isFlagsmithRequiredEnvironment({ APP_ENV: "staging" }), true);
  assert.equal(isFlagsmithRequiredEnvironment({ APP_ENV: "production" }), true);
  assert.equal(isFlagsmithRequiredEnvironment({ APP_ENV: "development" }), false);
  assert.equal(isFlagsmithRequiredEnvironment({ APP_ENV: "test" }), false);
  assert.doesNotThrow(() => assertFlagsmithReady({ APP_ENV: "production", FLAGSMITH_SERVER_KEY: "ser-test-placeholder" }));
});

test("keeps local development defaults compatible", () => {
  assert.equal(getAppEnvironment({ NODE_ENV: "development" }), "development");
  assert.deepEqual(getCorsAllowedOrigins({ NODE_ENV: "development" }), [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
  ]);
  assert.doesNotThrow(() => assertFlagsmithReady({ APP_ENV: "development" }));
  assert.doesNotThrow(() =>
    assertStagingMongoTarget({
      APP_ENV: "development",
      MONGO_URI: "mongodb://localhost:27017/packers_local",
    }),
  );
});
