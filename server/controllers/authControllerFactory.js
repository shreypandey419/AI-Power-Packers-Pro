import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User from "../models/User.js";

export function toSafeUserResponse(user) {
  return {
    _id: user._id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    profileImage: user.profileImage,
    role: user.role,
    provider: user.provider,
    dob: user.dob,
    gender: user.gender,
    address: user.address,
    city: user.city,
    state: user.state,
    pincode: user.pincode,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export function createAuthController({ UserModel = User, verifyIdToken } = {}) {
  const createCustomerToken = (user) => jwt.sign(
    { id: user._id, role: user.role, tokenType: "customer" },
    process.env.JWT_SECRET,
    { expiresIn: "7d" },
  );

  const register = async (req, res) => {
    try {
      const { name, email, phone, password } = req.body;
      const existing = await UserModel.findOne({ email });

      if (existing) {
        return res.status(400).json({
          success: false,
          message: "Email already exists",
        });
      }

      const hashedPassword = await bcrypt.hash(password, 10);
      const user = await UserModel.create({ name, email, phone, password: hashedPassword });

      return res.status(201).json({
        success: true,
        message: "Account created successfully",
        user: toSafeUserResponse(user),
      });
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: err.message,
      });
    }
  };

  const login = async (req, res) => {
    try {
      const { email, password } = req.body;
      const user = await UserModel.findOne({ email });

      if (!user || !(await bcrypt.compare(password, user.password))) {
        return res.status(400).json({
          success: false,
          message: "Invalid credentials",
        });
      }

      return res.json({
        success: true,
        token: createCustomerToken(user),
        user: toSafeUserResponse(user),
      });
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: err.message,
      });
    }
  };

  const googleLogin = async (req, res) => {
    let decoded;
    try {
      if (typeof verifyIdToken !== "function") {
        throw new Error("Firebase Admin verification is unavailable.");
      }
      decoded = await verifyIdToken(req.body?.idToken);
    } catch {
      // Invalid/expired Firebase ID token: fail closed without echoing
      // provider error details.
      return res.status(401).json({
        success: false,
        message: "Invalid Google credentials.",
      });
    }

    try {
      const name = typeof decoded?.name === "string" && decoded.name.trim()
        ? decoded.name.trim()
        : "Google User";
      const email = typeof decoded?.email === "string" ? decoded.email.trim().toLowerCase() : "";
      if (!email) {
        return res.status(401).json({
          success: false,
          message: "Invalid Google credentials.",
        });
      }

      let user = await UserModel.findOne({ email });

      if (!user) {
        // New Google account: no phone, no password (never the Firebase
        // ID token). The User model only requires phone/password for
        // local providers. Booking still requires a phone via
        // validateBookingContact, preserving that business rule.
        user = await UserModel.create({
          name,
          email,
          provider: "google",
        });
      } else if (user.provider !== "google") {
        // Existing local account with the same verified email: link the
        // Google identity by marking the provider. The stored password
        // hash and phone are preserved untouched, so email/password
        // login keeps working and no credential is overwritten.
        user.provider = "google";
        await user.save();
      }

      return res.json({
        success: true,
        token: createCustomerToken(user),
        user: toSafeUserResponse(user),
      });
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: "Unable to complete Google login.",
      });
    }
  };

  return { register, login, googleLogin };
}
