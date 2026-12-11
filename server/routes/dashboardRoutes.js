import express from "express";
import { adminAuth } from "../middleware/auth.js";

import {
  getDashboardStats,
  getDashboardOverview,
  getRevenueChart,
} from "../controllers/dashboardController.js";

const router = express.Router();

router.get("/stats", adminAuth, getDashboardStats);

router.get("/overview", adminAuth, getDashboardOverview);

router.get("/revenue-chart", adminAuth, getRevenueChart);

export default router;
