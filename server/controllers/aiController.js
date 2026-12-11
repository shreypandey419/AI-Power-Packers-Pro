import { isEnabled } from "../services/flagsmithService.js";
import { generateGeminiResponse } from "../services/geminiService.js";

export const AI_MESSAGE_MAX_BYTES = 4000;
const CHATBOT_FLAG = "ai_chatbot_enabled";
const UNAVAILABLE_MESSAGE = "AI assistant is currently unavailable.";

export function createAIController({
  isFeatureEnabled = isEnabled,
  generateResponse = generateGeminiResponse,
} = {}) {
  const chat = async (req, res) => {
    const message = req.body?.message;
    if (
      typeof message !== "string" ||
      !message.trim() ||
      Buffer.byteLength(message, "utf8") > AI_MESSAGE_MAX_BYTES
    ) {
      return res.status(400).json({
        success: false,
        message: "A valid message within the size limit is required.",
      });
    }

    try {
      if (await isFeatureEnabled(CHATBOT_FLAG) !== true) {
        return res.status(403).json({
          success: false,
          message: UNAVAILABLE_MESSAGE,
        });
      }

      const reply = await generateResponse(message.trim());
      if (typeof reply !== "string" || !reply.trim()) {
        throw new Error("Invalid AI response.");
      }

      return res.status(200).json({ success: true, reply });
    } catch {
      return res.status(503).json({
        success: false,
        message: UNAVAILABLE_MESSAGE,
      });
    }
  };

  return { chat };
}

export default createAIController();
