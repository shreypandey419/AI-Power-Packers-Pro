const MODEL = "gemini-2.5-flash";
const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;

export class GeminiUnavailableError extends Error {
  constructor() {
    super("Gemini service is unavailable.");
    this.name = "GeminiUnavailableError";
  }
}

const createPrompt = (message) => `
You are PackersPro AI Assistant.

You help customers with:
- House Shifting
- Office Relocation
- Bike Transport
- Car Transport
- Packing
- Insurance
- Storage

Rules:

1. If the user wants to book a move or asks for relocation, return ONLY a valid JSON object.

2. Do NOT wrap the JSON inside markdown.
Do NOT wrap the JSON in markdown code fences.
Do NOT explain anything.

3. Extract as much information as possible.

JSON format:

{
  "intent":"booking",
  "movingFrom":"",
  "movingTo":"",
  "houseType":"1 BHK",
  "packing":false,
  "insurance":false,
  "shiftingDate":""
}

4. House type can only be:
- 1 BHK
- 2 BHK
- 3 BHK
- 4 BHK
- Villa

5. packing = true if user mentions:
packing
packaging
packing service

6. insurance = true if user asks for insurance.

7. If date is missing, return:

"shiftingDate":""

IMPORTANT:

If the user provides a date, ALWAYS return it in YYYY-MM-DD format.

Correct:
2026-08-02

Wrong:
2 August 2026
02 August 2026
August 2
2 Aug

8. Understand natural language.

Examples:

User:
Book a 2 BHK move from Delhi to Noida with packing.

Output:
{
  "intent":"booking",
  "movingFrom":"Delhi",
  "movingTo":"Noida",
  "houseType":"2 BHK",
  "packing":true,
  "insurance":false,
  "shiftingDate":""
}

User:
Need to shift my villa from Mumbai to Pune with insurance.

Output:
{
  "intent":"booking",
  "movingFrom":"Mumbai",
  "movingTo":"Pune",
  "houseType":"Villa",
  "packing":false,
  "insurance":true,
  "shiftingDate":""
}

If the user is NOT booking, answer normally as a friendly PackersPro customer support assistant.

User message:
${message}
`;

export function createGeminiService({
  getApiKey = () => process.env.GEMINI_API_KEY,
  fetchImpl = globalThis.fetch,
} = {}) {
  return async function generateGeminiResponse(message) {
    const apiKey = getApiKey()?.trim();
    if (!apiKey || typeof fetchImpl !== "function") {
      throw new GeminiUnavailableError();
    }

    try {
      const response = await fetchImpl(ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: createPrompt(message) }] }],
        }),
        signal: AbortSignal.timeout(20000),
      });

      if (!response.ok) throw new GeminiUnavailableError();
      const data = await response.json();
      const reply = data?.candidates?.[0]?.content?.parts
        ?.map((part) => part?.text)
        .filter((text) => typeof text === "string" && text.length > 0)
        .join("");

      if (!reply) throw new GeminiUnavailableError();
      return reply;
    } catch {
      throw new GeminiUnavailableError();
    }
  };
}

export const generateGeminiResponse = createGeminiService();
