import express from "express";
import { loginAdmin, getDashboardStats} from "../controllers/adminController.js";
import { adminAuth } from "../middleware/auth.js";

const router = express.Router();

router.post("/login", loginAdmin);
router.get("/dashboard", adminAuth, getDashboardStats);

export default router;
