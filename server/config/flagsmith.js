import dotenv from "dotenv";
import { Flagsmith } from "@flagsmith/nodejs";

dotenv.config();

const FLAGSMITH_SERVER_KEY = process.env.FLAGSMITH_SERVER_KEY;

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
    flagsmith = new Flagsmith({ environmentKey: FLAGSMITH_SERVER_KEY });
    flagsmithReady = true;
    console.log("[Flagsmith] Initialized successfully.");
  } catch (err) {
    // Initialization failed: never log credentials, only a safe message.
    console.warn(
      "[Flagsmith] Initialization failed. Running in fallback mode.",
      err.message
    );
    flagsmith = createFallbackClient();
  }
}

export { flagsmith, flagsmithReady };
export default flagsmith;
