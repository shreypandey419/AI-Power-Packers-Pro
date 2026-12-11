import jwt from "jsonwebtoken";
import User from "../models/User.js";
import Admin from "../models/Admin.js";

function extractBearerToken(req, res) {
  const authorization = req.headers.authorization;
  const match = typeof authorization === "string"
    ? /^Bearer ([^\s]+)$/i.exec(authorization)
    : null;

  if (!match) {
    res.status(401).json({
      success: false,
      message: "Unauthorized",
    });
    return null;
  }

  return match[1];
}

function verifyBearerToken(req, res) {
  const token = extractBearerToken(req, res);
  if (!token) return null;

  try {
    return jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    res.status(401).json({
      success: false,
      message: "Invalid Token",
    });
    return null;
  }
}

export default async function auth(req, res, next) {
  const decoded = verifyBearerToken(req, res);
  if (!decoded) return;

  if (decoded.tokenType !== "customer") {
    return res.status(403).json({
      success: false,
      message: "Customer authorization required.",
    });
  }

  try {
    const user = await User.findById(decoded.id).select("_id role");
    if (!user || user.role !== "customer") {
      return res.status(401).json({
        success: false,
        message: "Invalid customer identity.",
      });
    }

    req.user = { id: user._id.toString(), role: "customer", tokenType: "customer" };
    return next();
  } catch {
    return res.status(500).json({
      success: false,
      message: "Unable to authenticate request.",
    });
  }
}

// Admin authorization is based on a signed admin-token type and a live record
// in the Admin collection. A role claim alone never grants administrator access.
export async function adminAuth(req, res, next) {
  const decoded = verifyBearerToken(req, res);
  if (!decoded) return;

  if (decoded.tokenType !== "admin") {
    return res.status(403).json({
      success: false,
      message: "Administrator authorization required.",
    });
  }

  try {
    const admin = await Admin.findById(decoded.id).select("_id username");
    if (!admin) {
      return res.status(403).json({
        success: false,
        message: "Administrator authorization required.",
      });
    }

    req.admin = { id: admin._id.toString(), username: admin.username };
    return next();
  } catch {
    return res.status(500).json({
      success: false,
      message: "Unable to authenticate request.",
    });
  }
}
