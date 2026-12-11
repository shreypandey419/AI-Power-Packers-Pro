import assert from "node:assert/strict";
import test from "node:test";
import {
  createDisabledFirebaseAdminAuth,
  isLocalFirebaseAuthDisabled,
} from "../config/firebaseAdmin.js";

test("Firebase Admin can be explicitly disabled only in local/test environments", () => {
  assert.equal(isLocalFirebaseAuthDisabled({ APP_ENV: "development", FIREBASE_AUTH_MODE: "disabled" }), true);
  assert.equal(isLocalFirebaseAuthDisabled({ APP_ENV: "test", FIREBASE_AUTH_MODE: "disabled" }), true);
  assert.equal(isLocalFirebaseAuthDisabled({ APP_ENV: "staging", FIREBASE_AUTH_MODE: "disabled" }), false);
  assert.equal(isLocalFirebaseAuthDisabled({ APP_ENV: "production", FIREBASE_AUTH_MODE: "disabled" }), false);
  assert.equal(isLocalFirebaseAuthDisabled({ APP_ENV: "development" }), false);
});

test("disabled local Firebase Admin rejects all token verification", async () => {
  const auth = createDisabledFirebaseAdminAuth();
  await assert.rejects(
    auth.verifyIdToken("synthetic-token"),
    /Firebase authentication is disabled in local development/,
  );
});
