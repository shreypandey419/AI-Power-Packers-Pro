import jwt from "jsonwebtoken";

function unauthorized(res) {
  return res.status(401).json({
    success: false,
    message: "Unauthorized",
  });
}

// Optional authentication: a request without an Authorization header
// continues anonymously. A present header must be a valid Bearer token;
// any malformed, empty, unsupported-scheme, invalid, or expired token
// fails closed with HTTP 401. Identity is taken only from a JWT verified
// with the same secret as middleware/auth.js -- never from client input.
export default function optionalAuth(req, res, next) {
  const authorization = req.headers.authorization;

  if (authorization === undefined) {
    return next();
  }

  const match = typeof authorization === "string"
    ? /^Bearer ([^\s]+)$/i.exec(authorization)
    : null;

  if (!match) {
    return unauthorized(res);
  }

  let decoded;
  try {
    decoded = jwt.verify(match[1], process.env.JWT_SECRET);
  } catch {
    return unauthorized(res);
  }

  if (
    !decoded
    || typeof decoded !== "object"
    || typeof decoded.id !== "string"
    || decoded.id.trim().length === 0
  ) {
    return unauthorized(res);
  }

  req.user = decoded;
  return next();
}