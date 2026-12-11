import dotenv from "dotenv";
import { Flagsmith } from "@flagsmith/nodejs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  assertFlagsmithReady,
  getAppEnvironment,
  isFlagsmithRequiredEnvironment,
} from "./runtimeSecurity.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const envPath = join(__dirname, "..", ".env");

dotenv.config({ path: envPath });

const FLAGSMITH_SERVER_KEY = process.env.FLAGSMITH_SERVER_KEY;
const APP_ENVIRONMENT = getAppEnvironment(process.env);
assertFlagsmithReady(process.env);

// Safe fallback shape that mirrors the Flagsmith client/flags interface.
// Every flag resolves to disabled / null so the rest of the app never crashes
// when Flagsmith is unavailable or unconfigured.
const createFallbackFlags = () => ({
  isFeatureEnabled: () => false,
  getFeatureValue: (_key, defaultValue) => defaultValue ?? null,
  getFeature: () => null,
  hasFeature: () => false,
});

const createFallbackClient = () => ({
  getEnvironmentFlags: async () => createFallbackFlags(),
  getIdentityFlags: async () => createFallbackFlags(),
  getExperimentFlag: async () => ({
    enabled: false,
    variant: undefined,
    experiment: undefined,
    isDefault: true,
  }),
  // No-op so the fallback client mirrors the real SDK surface without
  // recording anything while Flagsmith is unconfigured.
  trackEvent: () => {},
  offlineMode: true,
});

let flagsmith;
let flagsmithReady = false;

if (!FLAGSMITH_SERVER_KEY) {
  // Key missing: never log the key value. Fall back to safe defaults.
  console.warn(
    "[Flagsmith] FLAGSMITH_SERVER_KEY is not set. Running in fallback mode (all flags disabled)."
  );
  flagsmith = createFallbackClient();
} else {
  try {
    flagsmith = new Flagsmith({
      environmentKey: FLAGSMITH_SERVER_KEY,
      enableEvents: true,
    });
    flagsmithReady = true;
    console.log("[Flagsmith] Initialized successfully.");
  } catch {
    if (isFlagsmithRequiredEnvironment(process.env)) {
      throw new Error(`Flagsmith initialization failed in ${APP_ENVIRONMENT}.`);
    }
    // Initialization failed: never log credentials, only a safe message.
    console.warn(
      "[Flagsmith] Initialization failed. Running in fallback mode."
    );
    flagsmith = createFallbackClient();
  }
}

export { flagsmith, flagsmithReady };
export default flagsmith;
