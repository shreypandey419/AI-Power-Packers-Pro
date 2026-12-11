import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
    },

    // Phone/password are mandatory for local (email/password) accounts
    // only. Google OAuth users authenticate via Firebase and must never
    // be forced to supply a phone number or a manually chosen password
    // (and a Firebase ID token must never be stored as a password).
    phone: {
      type: String,
      required: function () {
        return this.provider !== "google";
      },
      default: "",
    },

    password: {
      type: String,
      required: function () {
        return this.provider !== "google";
      },
    },

    profileImage: {
      type: String,
      default: "",
    },

    role: {
      type: String,
      enum: ["customer", "admin"],
      default: "customer",
    },

    provider: {
        type: String,
        enum: ["local", "google"],
        default: "local",
    },

    dob: {
      type: String,
      default: "",
    },

    gender: {
      type: String,
      default: "Male",
    },

    address: {
      type: String,
      default: "",
    },

    city: {
      type: String,
      default: "",
    },

    state: {
      type: String,
      default: "",
    },

    pincode: {
      type: String,
      default: "",
    },
  },
  {
    timestamps: true,
  }
);

export default mongoose.model("User", userSchema);