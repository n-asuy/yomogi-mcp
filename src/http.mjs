import { createRemoteHandler, error, invalidRequest, versions } from "./server.mjs";

const methods = "POST, DELETE, OPTIONS";
const maxBytes = 64 * 1024;
const legacyBatchVersions = ["2024-11-05", "2025-03-26"];

function allowedOrigin(value) {
  try {
    const url = new URL(value);
    // Reject paths, userinfo and noncanonical loopback aliases even if URL normalizes them.
    return value === "https://yomogi.ai" ||
      (url.protocol === "http:" && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(value));
  } catch {
    return false;
  }
}

async function readBody(request) {
  if (Number(request.headers.get("Content-Length")) > maxBytes) return;
  if (!request.body) return "";
  const bytes = new Uint8Array(maxBytes);
  let size = 0;
  const reader = request.body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size));
      if (size + value.byteLength > maxBytes) {
        reader.cancel().catch(() => {});
        return;
      }
      bytes.set(value, size);
      size += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
}

export function createHttpHandler() {
  const handle = createRemoteHandler();
  return async request => {
    const headers = { Vary: "Origin", "Cache-Control": "no-store" };
    const origin = request.headers.get("Origin");
    if (origin !== null) {
      if (!allowedOrigin(origin)) return new Response(null, { status: 403, headers });
      headers["Access-Control-Allow-Origin"] = origin;
      headers["Access-Control-Allow-Methods"] = methods;
      headers["Access-Control-Allow-Headers"] = "Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id";
    }
    const json = (value, status = 200) => Response.json(value, { status, headers });
    const version = request.headers.get("MCP-Protocol-Version");
    if (version !== null && !versions.includes(version)) return json(invalidRequest(), 400);
    if (request.method === "OPTIONS" || request.method === "DELETE") {
      return new Response(null, { status: 204, headers });
    }
    if (request.method !== "POST") {
      return new Response(null, { status: 405, headers: { ...headers, Allow: methods } });
    }
    let body;
    try {
      const source = await readBody(request);
      if (source === undefined) return json(error(null, -32600, "Request body too large"), 413);
      body = JSON.parse(source);
    } catch {
      return json(error(null, -32700, "Parse error"), 400);
    }
    const batch = Array.isArray(body);
    if (batch && (!legacyBatchVersions.includes(version) || !body.length || body.length > 16)) {
      return json(invalidRequest(), 400);
    }
    const replies = (batch ? body : [body]).map(handle).filter(reply => reply !== undefined);
    if (!replies.length) return new Response(null, { status: 202, headers });
    return json(batch ? replies : replies[0]);
  };
}
