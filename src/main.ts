import { proxyToAnthropic, validateRequest } from "./anthropic_proxy.ts";
import { streamResponse } from "./streaming.ts";

const PORT = Deno.env.get("PORT") || "8000";
const ANTHROPIC_API_KEY = Deno.env.get("ANTHROPIC_API_KEY")!;

if (!ANTHROPIC_API_KEY) {
  console.error("ANTHROPIC_API_KEY environment variable is required");
  Deno.exit(1);
}

async function handleRequest(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname;

  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: getCorsHeaders(),
    });
  }

  if (path === "/health" && req.method === "GET") {
    return new Response(
      JSON.stringify({
        status: "ok",
        timestamp: new Date().toISOString(),
      }),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          ...getCorsHeaders(),
        },
      },
    );
  }

  if (path === "/api/chat" && req.method === "POST") {
    try {
      const body = await req.json();

      if (!validateRequest(body)) {
        return new Response(
          JSON.stringify({ error: "Invalid request body" }),
          {
            status: 400,
            headers: {
              "Content-Type": "application/json",
              ...getCorsHeaders(),
            },
          },
        );
      }

      console.log({
        timestamp: new Date().toISOString(),
        endpoint: path,
        method: req.method,
        model: body.model,
        stream: body.stream || false,
        toolsCount: body.tools?.length || 0,
        hasSystemPrompt: !!body.system,
      });

      const anthropicResponse = await proxyToAnthropic(
        body,
        ANTHROPIC_API_KEY,
      );

      if (!anthropicResponse.ok) {
        const errorText = await anthropicResponse.text();
        console.error({
          timestamp: new Date().toISOString(),
          endpoint: path,
          status: anthropicResponse.status,
          error: errorText,
        });

        return new Response(errorText, {
          status: anthropicResponse.status,
          headers: {
            "Content-Type": "application/json",
            ...getCorsHeaders(),
          },
        });
      }

      if (body.stream) {
        const streamingResponse = await streamResponse(anthropicResponse);
        const headers = new Headers(streamingResponse.headers);
        for (const [key, value] of Object.entries(getCorsHeaders())) {
          headers.set(key, value);
        }
        return new Response(streamingResponse.body, {
          status: 200,
          headers,
        });
      }

      const responseBody = await anthropicResponse.text();

      return new Response(responseBody, {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          ...getCorsHeaders(),
        },
      });
    } catch (error) {
      console.error({
        timestamp: new Date().toISOString(),
        endpoint: path,
        error: error instanceof Error ? error.message : String(error),
      });

      return new Response(
        JSON.stringify({ error: "Internal server error" }),
        {
          status: 500,
          headers: {
            "Content-Type": "application/json",
            ...getCorsHeaders(),
          },
        },
      );
    }
  }

  return new Response("Not Found", {
    status: 404,
    headers: getCorsHeaders(),
  });
}

function getCorsHeaders(): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };
}

console.log(`Server starting on port ${PORT}`);
Deno.serve({ port: parseInt(PORT) }, handleRequest);
