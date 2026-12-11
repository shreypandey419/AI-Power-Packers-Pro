import { runtimeSecurityConfig } from "./config/preflight.js";
import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import { flagsmithReady } from "./config/flagsmith.js";
import { createReadinessHandler } from "./config/readiness.js";
import {
  CORS_ALLOWED_HEADERS,
  CORS_ALLOWED_METHODS,
  createCorsOriginGuard,
  isFlagsmithRequiredEnvironment,
} from "./config/runtimeSecurity.js";

import adminRoutes from "./routes/adminRoutes.js";
import leadRoutes from "./routes/leadRoutes.js";
import dashboardRoutes from "./routes/dashboardRoutes.js";
import quotationRoutes from "./routes/quotationRoutes.js";
import authRoutes from "./routes/authRoutes.js";
import bookingRoutes from "./routes/bookingRoutes.js";
import userRoutes from "./routes/userRoutes.js";
import uploadRoutes from "./routes/uploadRoutes.js";
import notificationRoutes from "./routes/notificationRoutes.js";
import reviewRoutes from "./routes/reviewRoutes.js";
import featuresRoutes from "./routes/featuresRoutes.js";
import aiRoutes from "./routes/aiRoutes.js";

console.log("✅ SERVER FILE LOADED");
const app = express();
// Readiness must not report healthy when a mandatory dependency is down:
// in staging/production the real Flagsmith client must be initialized.
const startupChecksPassed = Boolean(runtimeSecurityConfig)
  && (!isFlagsmithRequiredEnvironment(process.env) || flagsmithReady);

const allowedOrigins = new Set(runtimeSecurityConfig.corsAllowedOrigins);
app.use(createCorsOriginGuard(allowedOrigins));
app.use(cors({
  origin: (origin, callback) => callback(null, Boolean(origin && allowedOrigins.has(origin))),
  methods: CORS_ALLOWED_METHODS,
  allowedHeaders: CORS_ALLOWED_HEADERS,
  credentials: false,
  optionsSuccessStatus: 204,
}));
app.use(express.json());

// MongoDB
mongoose
  .connect(process.env.MONGO_URI)
  .then(() => console.log("✅ MongoDB Connected"))
  .catch(() => console.error("MongoDB connection failed."));

// Home Route
app.get("/", (req, res) => {
  res.send("Server Running Successfully");
});

// Readiness is distinct from liveness: the API is ready only after startup
// validation and a successful MongoDB connection.
app.get("/ready", createReadinessHandler({
  getMongoReadyState: () => mongoose.connection.readyState,
  startupChecksPassed,
}));

// Debug Route
app.get("/test", (req, res) => {
  res.send("Server Test Working");
});

// Routes
app.use("/api/leads", (req, res, next) => {
  console.log("Lead Route Hit:", req.method, req.originalUrl);
  next();
});

app.use("/api/leads", leadRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/quotations", quotationRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/bookings", bookingRoutes);
app.use("/api/users", userRoutes);
app.use("/api/uploads", uploadRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/features", featuresRoutes);
app.use("/api/ai", aiRoutes);
// 404 Handler
app.use((req, res) => {
  res.status(404).send(`Cannot ${req.method} ${req.originalUrl}`);
});

// Start Server
const PORT = process.env.PORT || 5001;

const onServerStarted = () => {
  console.log(`🚀 Server Running on Port ${PORT}`);
};

if (["development", "test"].includes(runtimeSecurityConfig.appEnvironment)) {
  app.listen(PORT, "127.0.0.1", onServerStarted);
} else {
  app.listen(PORT, onServerStarted);
}
