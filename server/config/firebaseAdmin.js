import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

export function isLocalFirebaseAuthDisabled(env = process.env) {
  return ["development", "test"].includes(env.APP_ENV?.trim().toLowerCase())
    && env.FIREBASE_AUTH_MODE?.trim().toLowerCase() === "disabled";
}

export function createDisabledFirebaseAdminAuth() {
  return {
    async verifyIdToken() {
      throw new Error("Firebase authentication is disabled in local development.");
    },
  };
}

const projectId = process.env.GOOGLE_CLOUD_PROJECT || process.env.GCLOUD_PROJECT;
const unavailableCredentialsMessage =
  "Firebase Admin requires Application Default Credentials. Configure GOOGLE_APPLICATION_CREDENTIALS or a managed runtime identity.";

const localAuthDisabled = isLocalFirebaseAuthDisabled();
let app = null;
let credential;

if (localAuthDisabled) {
  console.warn("[Firebase Admin] Google authentication is disabled in local development.");
} else if (!projectId) {
  throw new Error(
    "Firebase Admin requires GOOGLE_CLOUD_PROJECT (or GCLOUD_PROJECT) and Application Default Credentials."
  );
} else {
  try {
    credential = applicationDefault();
    await credential.getAccessToken();
  } catch {
    throw new Error(unavailableCredentialsMessage);
  }

  try {
    app = initializeApp({ credential, projectId });
  } catch {
    throw new Error(
      "Firebase Admin initialization failed. Verify the project ID and Application Default Credentials configuration."
    );
  }
}

export const adminAuth = localAuthDisabled
  ? createDisabledFirebaseAdminAuth()
  : getAuth(app);
export default app;
