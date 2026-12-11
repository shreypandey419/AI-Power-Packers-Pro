import assert from "node:assert/strict";
import test from "node:test";
import { assertFlagsmithReady } from "../config/runtimeSecurity.js";
import { createFlagsmithEvaluationService } from "../services/flagsmithEvaluation.js";

const testLogger = () => ({ warnings: [], warn(message) { this.warnings.push(message); } });

test("accepts a valid control assignment", async () => {
  const service = createFlagsmithEvaluationService({
    isStaging: true,
    logger: testLogger(),
    client: {
      async getExperimentFlag() {
        return {
          variant: "control",
          experiment: { id: "synthetic-experiment", name: "booking_experience", inExperiment: true },
        };
      },
    },
  });

  assert.equal((await service.getExperimentVariant("synthetic-user-id")).variant, "control");
});

test("accepts a valid experiment assignment", async () => {
  const service = createFlagsmithEvaluationService({
    isStaging: true,
    logger: testLogger(),
    client: { async getExperimentFlag() { return { variant: "experiment" }; } },
  });

  assert.equal((await service.getExperimentVariant("synthetic-user-id")).variant, "experiment");
});

test("rejects missing Flagsmith server configuration in staging", () => {
  assert.throws(
    () => assertFlagsmithReady({ APP_ENV: "staging" }),
    /FLAGSMITH_SERVER_KEY is required in staging/,
  );
});

test("surfaces Flagsmith evaluation failures in staging", async () => {
  const logger = testLogger();
  const service = createFlagsmithEvaluationService({
    isStaging: true,
    logger,
    client: {
      async getExperimentFlag() {
        throw new Error("synthetic SDK failure detail");
      },
    },
  });

  await assert.rejects(
    service.getExperimentVariant("synthetic-user-id"),
    /Flagsmith evaluation failed in staging\/production/,
  );
  assert.deepEqual(logger.warnings, []);
});

test("rejects unknown variants in staging rather than returning a control-like success", async () => {
  const service = createFlagsmithEvaluationService({
    isStaging: true,
    client: { async getExperimentFlag() { return { variant: "unexpected" }; } },
    logger: testLogger(),
  });

  await assert.rejects(
    service.getExperimentVariant("synthetic-user-id"),
    /Flagsmith evaluation failed in staging\/production/,
  );
});

test("preserves local development disabled-flags fallback", async () => {
  const logger = testLogger();
  const service = createFlagsmithEvaluationService({
    isStaging: false,
    logger,
    client: {
      async getEnvironmentFlags() {
        throw new Error("synthetic SDK failure detail");
      },
      async getExperimentFlag() {
        throw new Error("synthetic SDK failure detail");
      },
    },
  });

  assert.equal(await service.isEnabled("new_booking_experience"), false);
  assert.equal((await service.getExperimentVariant("synthetic-user-id")).variant, undefined);
  assert.equal(logger.warnings.length, 2);
  assert.equal(logger.warnings.some((message) => message.includes("synthetic SDK failure detail")), false);
});
