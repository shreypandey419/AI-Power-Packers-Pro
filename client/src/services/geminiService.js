import { API_URL } from "../config/api";

const REQUEST_ERROR = "Sorry, I'm unable to answer right now.";

export async function askGemini(message) {
  let customerToken;
  try {
    customerToken = localStorage.getItem("customerToken");
  } catch {
    return "Please sign in to use the AI assistant.";
  }

  if (!customerToken) return "Please sign in to use the AI assistant.";

  try {
    const response = await fetch(`${API_URL}/api/ai/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${customerToken}`,
      },
      body: JSON.stringify({ message }),
    });

    if (response.status === 401) {
      return "Please sign in to use the AI assistant.";
    }
    if (!response.ok) return REQUEST_ERROR;

    const data = await response.json();
    if (data?.success !== true || typeof data.reply !== "string" || !data.reply.trim()) {
      return REQUEST_ERROR;
    }
    return data.reply;
  } catch {
    return REQUEST_ERROR;
  }
}
