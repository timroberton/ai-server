import type { MessagePayload } from "../panther/mod.deno.ts";

const ANTHROPIC_API_URL = "https://api.anthropic.com/v1/messages";
const ANTHROPIC_VERSION = "2023-06-01";

export async function proxyToAnthropic(
  payload: MessagePayload,
  apiKey: string,
): Promise<Response> {
  const { conversationId, ...anthropicPayload } = payload;

  const response = await fetch(ANTHROPIC_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": ANTHROPIC_VERSION,
    },
    body: JSON.stringify(anthropicPayload),
  });

  return response;
}

export function validateRequest(body: unknown): body is MessagePayload {
  if (!body || typeof body !== "object") {
    return false;
  }

  const payload = body as Record<string, unknown>;

  if (!Array.isArray(payload.messages) || payload.messages.length === 0) {
    return false;
  }

  if (!payload.model || typeof payload.model !== "string") {
    return false;
  }

  if (!payload.max_tokens || typeof payload.max_tokens !== "number") {
    return false;
  }

  return true;
}
