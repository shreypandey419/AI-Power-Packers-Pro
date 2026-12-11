import express from "express";
import { adminAuth } from "../middleware/auth.js";

import {
  getNotifications,
  markAsRead,
} from "../controllers/notificationController.js";

const router = express.Router();

router.get("/", adminAuth, getNotifications);

router.put("/:id/read", adminAuth, markAsRead);

export default router;
