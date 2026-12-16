import { createServer } from "node:http";
import { timingSafeEqual } from "node:crypto";

const { GROQ_API_KEY, GROQ_MODEL, CHAT_ACCESS_CODE, FRONTEND_ORIGIN } = process.env;

if (!GROQ_API_KEY || !GROQ_MODEL || !CHAT_ACCESS_CODE || !FRONTEND_ORIGIN) {
  throw new Error("Set GROQ_API_KEY, GROQ_MODEL, CHAT_ACCESS_CODE, and FRONTEND_ORIGIN.");
}

function send(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(data));
}

function validCode(value) {
  if (typeof value !== "string") return false;
  const supplied = Buffer.from(value);
  const expected = Buffer.from(CHAT_ACCESS_CODE);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/") {
    return send(res, 200, { status: "Chat server is running" });
  }
  if (req.url !== "/chat") return send(res, 404, { error: "Not found." });

  res.setHeader("Vary", "Origin");
  if (req.headers.origin !== FRONTEND_ORIGIN) {
    return send(res, 403, { error: "This site is not allowed to use the server." });
  }

  res.setHeader("Access-Control-Allow-Origin", FRONTEND_ORIGIN);
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }
  if (req.method !== "POST") return send(res, 405, { error: "Use POST." });

  let body;
  try {
    const chunks = [];
    let bytes = 0;
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      bytes += chunk.length;
      if (bytes > 128 * 1024) {
        res.setHeader("Connection", "close");
        return send(res, 413, { error: "Message is too large." });
      }
      chunks.push(chunk);
    }
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return send(res, 400, { error: "Invalid request." });
  }

  if (!validCode(body?.code)) return send(res, 401, { error: "Incorrect access code." });

  const messages = body.messages;
  if (
    !Array.isArray(messages) ||
    messages.length < 1 ||
    messages.length > 9 ||
    messages.at(-1)?.role !== "user" ||
    messages.some((m) =>
      !["user", "assistant"].includes(m?.role) ||
      typeof m.content !== "string" ||
      !m.content.trim() ||
      m.content.length > 2000
    )
  ) {
    return send(res, 400, { error: "Invalid conversation." });
  }

  try {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${GROQ_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
        messages: messages.map(({ role, content }) => ({ role, content })),
        max_completion_tokens: 400,
      }),
      signal: AbortSignal.timeout(25000),
    });

    if (response.status === 429) {
      return send(res, 429, { error: "Groq's usage limit was reached. Try again later." });
    }
    if (!response.ok) {
      console.error(`Groq returned HTTP ${response.status}`);
      return send(res, 502, { error: "The AI request failed. Check the server logs." });
    }

    const data = await response.json();
    const reply = data.choices?.[0]?.message?.content?.trim();
    if (!reply) return send(res, 502, { error: "The AI returned an empty reply." });

    return send(res, 200, { reply });
  } catch {
    return send(res, 502, { error: "The AI provider didn't respond. Try again." });
  }
}).listen(Number(process.env.PORT || 3000), "0.0.0.0");
