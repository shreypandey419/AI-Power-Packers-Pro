import { adminAuth } from "../config/firebaseAdmin.js";
import { createAuthController } from "./authControllerFactory.js";

const authController = createAuthController({
  verifyIdToken: (idToken) => adminAuth.verifyIdToken(idToken),
});

export const register = authController.register;
export const login = authController.login;
export const googleLogin = authController.googleLogin;
