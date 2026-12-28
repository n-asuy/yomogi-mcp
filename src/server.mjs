import { categories, findGuides, guides } from "./guides.mjs";

export const versions = ["2024-11-05", "2025-03-26", "2025-06-18"];
const annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const category = { type: "string", enum: categories, default: "all" };
const text = maxLength => ({ type: "string", minLength: 1, maxLength, pattern: "\\S" });

function tool(name, description, properties, required = []) {
  return {
    name, description, annotations,
    inputSchema: { type: "object", properties, required, additionalProperties: false },
  };
}

const tools = [
  tool("list_guides", "List public Yomogi guides and their slugs by category.", { category }),
  tool("search_guides", "Find public guides matching every search word.", {
    query: text(200), category, limit: { type: "integer", minimum: 1, maximum: 20, default: 10 },
  }, ["query"]),
  tool("get_guide", "Read a public Yomogi guide by slug.", { slug: text(80) }, ["slug"]),
];

const object = value => value !== null && typeof value === "object" && !Array.isArray(value);

function validate({ properties }, args = {}) {
  if (!object(args) || Object.keys(args).some(key => !Object.hasOwn(properties, key))) return;
  const options = {};
  for (const [key, rule] of Object.entries(properties)) {
    const value = Object.hasOwn(args, key) ? args[key] : rule.default;
    if (rule.type === "integer") {
      if (!Number.isInteger(value) || value < rule.minimum || value > rule.maximum) return;
    } else if (rule.enum) {
      if (!rule.enum.includes(value)) return;
    } else {
      if (typeof value !== "string" || !value.trim() || [...value].length > rule.maxLength) return;
    }
    options[key] = typeof value === "string" ? value.trim() : value;
  }
  return options;
}

export const error = (id, code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });
export const invalidRequest = () => error(null, -32600, "Invalid request");

// Keep both entry points for callers of the original module. Neither takes a store.
export function createHandler() {
  return handle;
}
export { createHandler as createRemoteHandler };

function handle(request) {
  if (!object(request) || request.jsonrpc !== "2.0") return invalidRequest();
  const { id, method, params = {} } = request;
  if (id !== undefined && typeof id !== "string" && !Number.isInteger(id)) return invalidRequest();

  // A client response, like a notification, never receives a JSON-RPC reply.
  if (method === undefined && id !== undefined) {
    if (object(request.result) && request.error === undefined) return;
    if (request.result === undefined && Number.isInteger(request.error?.code) &&
        typeof request.error.message === "string") return;
  }
  if (typeof method !== "string") return invalidRequest();
  if (id === undefined) return;
  const reply = result => ({ jsonrpc: "2.0", id, result });
  const invalid = () => error(id, -32602, "Invalid parameters");
  if (!object(params)) return invalid();

  switch (method) {
    case "initialize":
      return reply({
        protocolVersion: versions.includes(params.protocolVersion) ? params.protocolVersion : versions.at(-1),
        capabilities: { tools: {} }, serverInfo: { name: "yomogi-mcp", version: "0.1.0" },
      });
    case "ping": return reply({});
    case "tools/list": return reply({ tools });
    case "tools/call": {
      const spec = tools.find(tool => tool.name === params.name);
      if (!spec) return invalid();
      const options = validate(spec.inputSchema, params.arguments);
      if (!options) return invalid();
      const data = spec.name === "get_guide"
        ? guides.find(guide => guide.slug === options.slug)
        : findGuides(guides, options);
      if (!data) return reply({ isError: true, content: [{ type: "text", text: "Guide not found." }] });
      return reply({ content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data });
    }
    default: return error(id, -32601, "Method not found");
  }
}
