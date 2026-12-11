import express from "express";
import optionalAuth from "../middleware/optionalAuth.js";
import { getAllFlags, getExperimentVariant } from "../services/flagsmithService.js";
import { runtimeSecurityConfig } from "../config/preflight.js";

const router = express.Router();
const flagsmithUnavailableStatus = runtimeSecurityConfig.appEnvironment === "staging" ? 503 : 500;

// Public endpoint: returns evaluated feature flag states for frontend consumption.
// No SDK key, environment variables, or internal secrets are ever returned.
router.get("/", async (_req, res) => {
  try {
    const flags = await getAllFlags();
    return res.status(200).json(flags);
  } catch {
    // Generic error response: no stack traces, no secrets.
    return res.status(flagsmithUnavailableStatus).json({
      success: false,
      message: "Unable to fetch feature flags.",
    });
  }
});

// Experiment assignment endpoint.
// Supports two identity methods:
// 1. Authenticated: identity from verified JWT (req.user.id) — always wins
// 2. Anonymous: identity from anonymousId query parameter — used when no auth
// Never accepts client-supplied customer IDs — prevents identity impersonation.
router.get("/experiment", optionalAuth, async (req, res) => {
  // 1. Authenticated identity — always wins when present
  const authIdentifier = req.user?.id;

  // 2. Anonymous identity — only used when no authenticated identity exists
  const anonymousId = req.query.anonymousId;
  let identifier;

  const hasAnonymousId = Object.prototype.hasOwnProperty.call(req.query, "anonymousId");

  // Ignore client-provided identity whenever a verified user identity exists.
  if (!authIdentifier && hasAnonymousId && typeof anonymousId !== "string") {
    return res.status(400).json({
      success: false,
      message: "Invalid anonymousId — must be a string.",
    });
  }

  // 6. Strict UUID v4 validation:
  // /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
  const uuidV4Pattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  // 3. If no authenticated identity exists, accept anonymousId only when it is a strict UUID v4
  if (typeof authIdentifier === "string" && authIdentifier.trim()) {
    identifier = authIdentifier;
  } else if (!authIdentifier && typeof anonymousId === "string" && uuidV4Pattern.test(anonymousId)) {
    identifier = anonymousId;
  }

  if (!authIdentifier && hasAnonymousId && typeof anonymousId === "string" && !uuidV4Pattern.test(anonymousId)) {
    return res.status(400).json({
      success: false,
      message: "Invalid anonymousId — must be a UUID v4.",
    });
  }

  // 7. Validate identifier is a non-empty string
  if (!identifier || typeof identifier !== "string") {
    return res.status(401).json({
      success: false,
      message: "Authenticated or valid anonymous identity required.",
    });
  }

  try {
    const result = await getExperimentVariant(identifier);

    return res.status(200).json({
      success: true,
      variant: result.variant,
      experimentId: result.experimentId,
      experimentName: result.experimentName,
      inExperiment: result.inExperiment,
    });
  } catch {
    console.warn("[Flagsmith] Experiment endpoint evaluation failed.");
    return res.status(flagsmithUnavailableStatus).json({
      success: false,
      message: "Unable to evaluate experiment assignment.",
    });
  }
});

export default router;
