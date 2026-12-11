import express from "express";
import auth from "../middleware/auth.js";
import { createAIController } from "../controllers/aiController.js";

export function createAIRouter({
  authenticateCustomer = auth,
  controller = createAIController(),
} = {}) {
  const router = express.Router();
  router.post("/chat", authenticateCustomer, controller.chat);
  return router;
}

export default createAIRouter();
