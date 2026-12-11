import { Buffer } from "node:buffer";
import { URL } from "node:url";
import { assertStagingMongoTarget, getAppEnvironment } from "../config/runtimeSecurity.js";

const BOOTSTRAP_LOCK_ID = "initial-admin-provisioning";
const BCRYPT_MAX_PASSWORD_BYTES = 72;
const MIN_PASSWORD_BYTES = 16;

export class AdminBootstrapError extends Error {
  constructor(safeMessage) {
    super(safeMessage);
    this.name = "AdminBootstrapError";
    this.safeMessage = safeMessage;
  }
}

export function readAdminBootstrapConfig(env = process.env) {
  if (env.ALLOW_ADMIN_BOOTSTRAP !== "true") {
    throw new AdminBootstrapError(
      "Admin bootstrap is disabled. Explicitly set ALLOW_ADMIN_BOOTSTRAP=true for the approved one-time run.",
    );
  }

  const username = env.ADMIN_BOOTSTRAP_USERNAME?.trim();
  const password = env.ADMIN_BOOTSTRAP_PASSWORD;
  const mongoUri = env.MONGO_URI?.trim();
  const configuredAppEnvironment = env.APP_ENV?.trim();

  if (!username || !password || !mongoUri || !configuredAppEnvironment) {
    throw new AdminBootstrapError(
      "APP_ENV, ADMIN_BOOTSTRAP_USERNAME, ADMIN_BOOTSTRAP_PASSWORD, and MONGO_URI are required.",
    );
  }

  let appEnvironment;
  try {
    appEnvironment = getAppEnvironment({ ...env, APP_ENV: configuredAppEnvironment, MONGO_URI: mongoUri });
    if (appEnvironment === "staging") assertStagingMongoTarget({ ...env, APP_ENV: appEnvironment, MONGO_URI: mongoUri });
  } catch (error) {
    throw new AdminBootstrapError(error.message);
  }

  if (appEnvironment === "test") {
    throw new AdminBootstrapError("Admin bootstrap is unavailable in the test environment.");
  }

  if (appEnvironment === "development") {
    let mongoHostname;
    try {
      mongoHostname = new URL(mongoUri).hostname.toLowerCase();
    } catch {
      throw new AdminBootstrapError("Admin bootstrap MongoDB configuration is invalid.");
    }
    if (!["localhost", "127.0.0.1", "::1"].includes(mongoHostname)) {
      throw new AdminBootstrapError("Development admin bootstrap is limited to a local MongoDB host.");
    }
  }

  if (appEnvironment === "production" && env.ALLOW_PRODUCTION_ADMIN_BOOTSTRAP !== "true") {
    throw new AdminBootstrapError(
      "Production admin bootstrap requires ALLOW_PRODUCTION_ADMIN_BOOTSTRAP=true.",
    );
  }

  if (username.length < 3 || username.length > 100) {
    throw new AdminBootstrapError("Admin bootstrap username must be between 3 and 100 characters.");
  }

  const passwordBytes = Buffer.byteLength(password, "utf8");
  if (passwordBytes < MIN_PASSWORD_BYTES || passwordBytes > BCRYPT_MAX_PASSWORD_BYTES) {
    throw new AdminBootstrapError(
      "Admin bootstrap password must be between 16 and 72 UTF-8 bytes.",
    );
  }

  return { username, password, mongoUri, appEnvironment };
}

export async function bootstrapFirstAdmin({
  config,
  AdminModel,
  lockCollection,
  hashPassword,
  logger = () => {},
}) {
  if (!config || !AdminModel || !lockCollection || typeof hashPassword !== "function") {
    throw new AdminBootstrapError("Admin bootstrap dependencies are incomplete.");
  }

  try {
    // The unique _id makes concurrent bootstrap attempts mutually exclusive.
    // Keep this lock permanently after acquisition; recovery requires an
    // explicitly authorized operator to inspect the database state.
    await lockCollection.insertOne({ _id: BOOTSTRAP_LOCK_ID });
  } catch {
    throw new AdminBootstrapError(
      "Admin bootstrap lock is unavailable or already used. Contact an authorized database operator.",
    );
  }

  try {
    const existingAdmins = await AdminModel.countDocuments({});
    if (existingAdmins > 0) {
      throw new AdminBootstrapError(
        "Admin bootstrap is disabled because an administrator already exists.",
      );
    }

    const hashedPassword = await hashPassword(config.password);
    await AdminModel.create({
      username: config.username,
      password: hashedPassword,
    });

    logger("Initial admin provisioned. Bootstrap lock retained.");
    return { created: true };
  } catch (error) {
    if (error instanceof AdminBootstrapError) throw error;
    throw new AdminBootstrapError(
      "Admin bootstrap failed. The bootstrap lock was retained for operator review.",
    );
  }
}
