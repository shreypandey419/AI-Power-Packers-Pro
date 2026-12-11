import { URL } from "node:url";

const DEVELOPMENT_ORIGINS = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
];

export const CORS_ALLOWED_METHODS = [
  "GET",
  "HEAD",
  "POST",
  "PUT",
  "DELETE",
  "OPTIONS",
];

export const CORS_ALLOWED_HEADERS = ["Authorization", "Content-Type"];

function parseMongoTarget(uri) {
  if (typeof uri !== "string" || !uri.trim()) {
    throw new Error("MongoDB connection configuration is required.");
  }

  try {
    const parsed = new URL(uri);
    if (!new Set(["mongodb:", "mongodb+srv:"]).has(parsed.protocol)) {
      throw new Error("Unsupported MongoDB protocol.");
    }

    const database = decodeURIComponent(parsed.pathname.replace(/^\/+/, "").split("/")[0]);
    if (!parsed.host || !database) throw new Error("Incomplete MongoDB target.");

    return { host: parsed.host.toLowerCase(), database };
  } catch {
    throw new Error("MongoDB connection configuration is invalid.");
  }
}

function isLoopbackMongoTarget(uri) {
  try {
    const { host } = parseMongoTarget(uri);
    return ["localhost", "localhost:27017", "127.0.0.1", "127.0.0.1:27017", "[::1]", "[::1]:27017"]
      .includes(host);
  } catch {
    return false;
  }
}

export function getAppEnvironment(env = process.env) {
  const configuredEnvironment = env.APP_ENV?.trim().toLowerCase();
  if (configuredEnvironment) {
    if (!["development", "test", "staging", "production"].includes(configuredEnvironment)) {
      throw new Error("APP_ENV must be development, test, staging, or production.");
    }
    return configuredEnvironment;
  }

  const nodeEnvironment = env.NODE_ENV?.trim().toLowerCase();
  if (nodeEnvironment === "production") return "production";
  if (nodeEnvironment === "test") return "test";
  if (nodeEnvironment === "development") return "development";

  if (env.MONGO_URI && !isLoopbackMongoTarget(env.MONGO_URI)) {
    throw new Error("APP_ENV must be explicit when connecting to a non-local MongoDB host.");
  }
  return "development";
}

export function getCorsAllowedOrigins(env = process.env, appEnvironment = getAppEnvironment(env)) {
  const configuredOrigins = env.CORS_ALLOWED_ORIGINS?.trim();
  if (!configuredOrigins) {
    if (["development", "test"].includes(appEnvironment)) return [...DEVELOPMENT_ORIGINS];
    throw new Error("CORS_ALLOWED_ORIGINS is required for staging and production.");
  }

  const origins = configuredOrigins.split(",").map((origin) => origin.trim());
  if (origins.some((origin) => !origin || origin === "*")) {
    throw new Error("CORS_ALLOWED_ORIGINS must contain explicit origins only.");
  }

  const validatedOrigins = origins.map((origin) => {
    try {
      const parsed = new URL(origin);
      if (
        !["http:", "https:"].includes(parsed.protocol) ||
        parsed.origin !== origin ||
        parsed.username ||
        parsed.password
      ) {
        throw new Error("Invalid origin.");
      }
      return parsed.origin;
    } catch {
      throw new Error("CORS_ALLOWED_ORIGINS contains an invalid origin.");
    }
  });

  return [...new Set(validatedOrigins)];
}

export function createCorsOriginGuard(allowedOrigins) {
  const allowed = new Set(allowedOrigins);
  return (req, res, next) => {
    const origin = req.headers.origin;
    if (!origin || allowed.has(origin)) return next();
    return res.status(403).json({ success: false, message: "Origin not allowed." });
  };
}

export function assertStagingMongoTarget(env = process.env) {
  if (getAppEnvironment(env) !== "staging") return;

  const required = [
    "MONGO_URI",
    "STAGING_MONGO_HOST",
    "STAGING_MONGO_DATABASE",
    "PRODUCTION_MONGO_HOST",
  ];
  if (required.some((key) => !env[key]?.trim())) {
    throw new Error("Staging MongoDB isolation configuration is incomplete.");
  }

  const actual = parseMongoTarget(env.MONGO_URI);
  const stagingHost = env.STAGING_MONGO_HOST.trim().toLowerCase();
  const stagingDatabase = env.STAGING_MONGO_DATABASE.trim();
  const productionHost = env.PRODUCTION_MONGO_HOST.trim().toLowerCase();
  if (stagingHost === productionHost) {
    throw new Error("Staging and production MongoDB targets must be different.");
  }

  if (actual.host !== stagingHost || actual.database !== stagingDatabase) {
    throw new Error("MONGO_URI does not match the approved staging MongoDB target.");
  }

  if (actual.host === productionHost) {
    throw new Error("Staging cannot connect to the production MongoDB target.");
  }
}

// Shared predicate for environments where Flagsmith is a hard dependency.
// Production and staging must fail fast at boot rather than silently
// degrading to disabled flags / control-only experiment assignment.
export function isFlagsmithRequiredEnvironment(env = process.env) {
  return ["staging", "production"].includes(getAppEnvironment(env));
}

export function assertFlagsmithReady(env = process.env) {
  const appEnvironment = getAppEnvironment(env);
  if (isFlagsmithRequiredEnvironment(env) && !env.FLAGSMITH_SERVER_KEY?.trim()) {
    throw new Error(`FLAGSMITH_SERVER_KEY is required in ${appEnvironment}.`);
  }
}

// Production must fail fast at boot when mandatory configuration is
// absent or malformed, instead of starting in a degraded state.
// Error messages deliberately never echo supplied values.
export function assertProductionConfig(env = process.env) {
  if (getAppEnvironment(env) !== "production") return;

  if (!env.MONGO_URI?.trim()) {
    throw new Error("MONGO_URI is required in production.");
  }
  parseMongoTarget(env.MONGO_URI);

  if (!env.JWT_SECRET?.trim()) {
    throw new Error("JWT_SECRET is required in production.");
  }
}

export function getRuntimeSecurityConfig(env = process.env) {
  const appEnvironment = getAppEnvironment(env);
  const corsAllowedOrigins = getCorsAllowedOrigins(env, appEnvironment);

  if (appEnvironment === "staging") {
    assertStagingMongoTarget(env);
  }
  assertFlagsmithReady(env);
  assertProductionConfig(env);

  return { appEnvironment, corsAllowedOrigins };
}

