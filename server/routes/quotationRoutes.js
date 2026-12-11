import express from "express";
import { adminAuth } from "../middleware/auth.js";

import {
  createQuotation,
  getLeadQuotations,
  deleteQuotation,
  getQuotation,
  emailQuotation,
} from "../controllers/quotationController.js";

const router = express.Router();

router.post("/", adminAuth, createQuotation);

router.get(
  "/lead/:id",
  adminAuth,
  getLeadQuotations
);

router.get(
  "/:id",
  adminAuth,
  getQuotation
);

router.delete(
  "/:id",
  adminAuth,
  deleteQuotation
);

router.post("/send-email", adminAuth, emailQuotation);

router.post("/test-email", adminAuth, (req, res) => {

  res.json({
    success: true,
  });
});

export default router;
