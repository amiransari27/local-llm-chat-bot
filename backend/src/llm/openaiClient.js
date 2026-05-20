import OpenAI from "openai";

const openaiBaseUrl = process.env.OPENAI_BASE_URL || process.env.LLM_URL || "https://api.openai.com/v1";

export const llmModel = process.env.OPENAI_MODEL || process.env.LLM_MODEL || "gpt-4.1-mini";

export const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY || "local-dev-key",
  baseURL: openaiBaseUrl.replace(/\/$/, "")
});

export function getLlmEndpointLabel() {
  return openaiBaseUrl;
}
