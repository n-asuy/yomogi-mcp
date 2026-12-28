import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { Readable } from "node:stream";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createHttpHandler } from "../src/http.mjs";
import { createHandler } from "../src/server.mjs";
import { serve } from "../src/stdio.mjs";

const website = "https://yomogi.ai";
const endpoint = website + "/mcp";
const send = createHttpHandler();
const handle = createHandler();
const rpc = (method, params = {}, id = 1) => ({ jsonrpc: "2.0", method, params, id });
const call = (name, args = {}) => rpc("tools/call", { name, arguments: args });
const notification = { jsonrpc: "2.0", method: "notifications/initialized" };
const publicNames = ["list_guides", "search_guides", "get_guide"];
const removedNames = ["list_meetings", "search_meetings", "get_meeting", "list_dictionary"];
const versions = ["2024-11-05", "2025-03-26", "2025-06-18"];
const versionHeader = version => ({ "MCP-Protocol-Version": version });
const post = (message, headers = {}, url = endpoint) => new Request(url, {
  method: "POST",
  headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...headers },
  body: JSON.stringify(message),
});

function data(name, args) {
  const { result, error } = handle(call(name, args));
  assert.equal(error, undefined);
  assert.ok(!result.isError, result.content[0].text);
  assert.equal(result.content[0].text, JSON.stringify(result.structuredContent));
  return result.structuredContent;
}

test("initialize negotiates supported versions and defaults to 2025-06-18", () => {
  for (const version of [...versions, "2099-01-01", undefined]) {
    const { result } = handle(rpc("initialize", { protocolVersion: version }, 0));
    assert.deepEqual(result.serverInfo, { name: "yomogi-mcp", version: "0.1.0" });
    assert.equal(result.protocolVersion, versions.includes(version) ? version : "2025-06-18");
    assert.deepEqual(result.capabilities, { tools: {} });
  }
});

test("only strings and integers are valid request IDs", () => {
  for (const id of [null, 1.5, true, false, {}, [], Infinity]) {
    assert.deepEqual(handle(rpc("ping", {}, id)), {
      jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid request" },
    });
  }
  for (const id of ["", "音声", 0, -2]) {
    assert.deepEqual(handle(rpc("ping", {}, id)), { jsonrpc: "2.0", id, result: {} });
  }
  assert.equal(handle(notification), undefined);
});

test("only the three read-only public guide tools have schemas", () => {
  const { tools } = handle(rpc("tools/list")).result;
  assert.deepEqual(tools.map(t => t.name), publicNames);
  const category = {
    type: "string", default: "all",
    enum: ["all", "overview", "meetings", "voice-typing", "privacy", "teams", "local-storage"],
  };
  const expected = [
    [{ category }, []],
    [{
      query: { type: "string", minLength: 1, maxLength: 200, pattern: "\\S" },
      category, limit: { type: "integer", minimum: 1, maximum: 20, default: 10 },
    }, ["query"]],
    [{ slug: { type: "string", minLength: 1, maxLength: 80, pattern: "\\S" } }, ["slug"]],
  ];
  for (const [i, tool] of tools.entries()) {
    assert.deepEqual(tool.annotations, {
      readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false,
    });
    const [properties, required] = expected[i];
    assert.deepEqual(tool.inputSchema, { type: "object", properties, required, additionalProperties: false });
  }
});

test("public guide links, category filters and normalized multi-word search", () => {
  const expected = {
    overview: ["overview", "top", "Yomogi-arm64-setup.exe"],
    meetings: ["meetings", "recording", "WebRTC AEC3"],
    "after-the-call": ["meetings", "tour-title", "Markdown"],
    "voice-typing": ["voice-typing", "voice-typing", "Left Shift + Left Alt + Z"],
    "privacy-and-ownership": ["privacy", "ownership", "Qwen3-ASR"],
    "teams-and-admin": ["teams", "teams", "/scim/v2/Users"],
    "local-storage-and-mcp": ["local-storage", "faq", "v0.1.2"],
  };
  const { guides } = data("list_guides");
  assert.deepEqual(guides.map(g => g.slug), Object.keys(expected));
  for (const { slug } of guides) {
    const guide = data("get_guide", { slug });
    const [category, anchor, fact] = expected[slug];
    assert.equal(guide.category, category);
    assert.equal(guide.url, website + "/#" + anchor);
    assert.ok(JSON.stringify(guide).includes(fact));
  }
  assert.equal(data("list_guides", { category: "meetings" }).guides.length, 2);
  const search = args => data("search_guides", args).guides.map(g => g.slug);
  assert.deepEqual(search({ query: "ＣＴＲＬ   STARRED" }), ["voice-typing"]);
  assert.deepEqual(search({ query: "SCIM", category: "meetings" }), []);
  assert.equal(search({ query: "yomogi", limit: 1 }).length, 1);
  assert.equal(search({ query: "yomogi", limit: 20 }).length, guides.length);
});

test("v0.1.2 distinguishes the two dictionaries, retry audio, shortcuts and profile boundaries", () => {
  const check = (slug, facts) => {
    const { content } = data("get_guide", { slug });
    for (const fact of facts) assert.ok(content.includes(fact), fact);
  };
  check("voice-typing", [
    "personal dictionary of up to 300 terms in voice-typing.db", "2 to 50 characters", "up to 6 words",
    "Starred terms", "replacements", "misspellings", "40 context terms from the active screen",
    "Meeting transcription and AI notes use a separate personal glossary of up to 30 terms",
    "userDictionary in yomogi.db", "300 ms", "fn on macOS", "Left Ctrl + Left Win on Windows",
    "Left Ctrl + Left Super on Linux", "Double-tap", "hands-free", "Left Ctrl + Left Cmd + V",
    "Left Shift + Left Alt + Z", "Wayland", "modifier-only", "Ctrl+Super", "desktop portal shortcut dialog",
    "non-modifier key",
  ]);
  check("privacy-and-ownership", [
    "server never saves audio", "within seconds", "on-device Qwen3-ASR", "stays on your Mac",
    "does not save meeting audio", "voice typing fails or is cancelled", "locally for retry",
    "eligible for deletion after 24 hours and removed during the next cleanup",
    "encrypts", "OS keychain", "Auto-deletion period for voice typing history to Delete immediately",
  ]);
  check("local-storage-and-mcp", [
    "~/Library/Application Support/yomogi", "%APPDATA%\\yomogi", "$XDG_CONFIG_HOME/yomogi",
    "~/.config/yomogi", "YOMOGI_PROFILE", "v0.1.2", "workspace visibility", "member export restrictions",
    "does not expose personal meeting notes or dictionaries through MCP", "Markdown", endpoint,
    "local stdio server", "official GitHub repository", "https://github.com/n-asuy/yomogi-mcp",
  ]);
  assert.doesNotMatch(JSON.stringify(data("get_guide", { slug: "privacy-and-ownership" })), /up to 24 hours/i);
  for (const { slug } of data("list_guides").guides) {
    assert.doesNotMatch(JSON.stringify(data("get_guide", { slug })),
      /share(?:d|s)? (?:a )?(?:300[- ]term )?dictionary|Yomogi (?:does not|never) (?:retain|save)s? audio/i);
  }
});

test("guides never direct users to run the unverified npm package name", () => {
  const source = readFileSync(new URL("../src/guides.mjs", import.meta.url), "utf8");
  const npmCommand = /\bnpx\s+(?:(?:-y|--yes)\s+)?yomogi-mcp\b/i;
  assert.doesNotMatch(source, npmCommand);
  for (const { slug } of data("list_guides").guides) {
    assert.doesNotMatch(JSON.stringify(data("get_guide", { slug })), npmCommand, slug);
  }
});

test("check tool bounds in Unicode characters before trimming and reject unknown arguments", () => {
  for (const [name, key, max] of [["get_guide", "slug", 80], ["search_guides", "query", 200]]) {
    const valid = "🍃".repeat(max);
    assert.ok(handle(call(name, { [key]: valid })).result);
    for (const value of ["", " \n", null, 1, valid + " ", valid + "a"]) {
      assert.equal(handle(call(name, { [key]: value })).error.code, -32602);
    }
  }
  for (const limit of [0, 1.5, 21, "1", null]) {
    assert.equal(handle(call("search_guides", { query: "x", limit })).error.code, -32602);
  }
  const value = "untrusted-value";
  for (const message of [
    null, {}, rpc("ping", null), rpc(value), rpc("ping", {}, [value]),
    call(value), call("list_guides", { [value]: true }), call("list_guides", { category: value }),
    call("search_guides"), call("get_guide"), call("get_guide", null),
    call("list_guides", JSON.parse('{"__proto__":"untrusted-value"}')),
  ]) {
    const reply = handle(message);
    assert.ok(reply.error);
    assert.ok(!JSON.stringify(reply).includes(value));
  }
  const missing = handle(call("get_guide", { slug: value }));
  assert.equal(missing.result.isError, true);
  assert.ok(!JSON.stringify(missing).includes(value));
});

function framed(json) {
  return "Content-Length: " + Buffer.byteLength(json) + "\r\nContent-Type: application/json\r\n\r\n" + json;
}

async function stdio(chunks) {
  const replies = [];
  await serve(Readable.from(chunks), { write: line => replies.push(JSON.parse(line)) });
  return replies;
}

test("stdio accepts byte-split UTF-8, adjacent frames and a final line without newline", async () => {
  const ping = id => JSON.stringify(rpc("ping", {}, id));
  const input = Buffer.from(framed(ping("音声🍃")) + framed(ping("会議")) + ping("辞書") + "\n" + ping(0));
  const replies = await stdio([...input].map(byte => Buffer.from([byte])));
  assert.deepEqual(replies.map(r => r.id), ["音声🍃", "会議", "辞書", 0]);
});

function paddedPing(bytes) {
  const json = JSON.stringify(rpc("ping", { text: "音声" }));
  return json + " ".repeat(bytes - Buffer.byteLength(json));
}

test("stdio accepts 256 KiB and terminates safely on oversized lengths and unterminated lines", async () => {
  const max = 262144;
  const exact = paddedPing(max);
  const accepted = await stdio([exact, "\n", framed(exact)]);
  assert.deepEqual(accepted.map(reply => reply.result), [{}, {}]);
  for (const chunks of [
    ["Content-Length: 262145"],
    ["Content-Length: 262145\r\n"],
    ["Content-Length: 5\nContent-Length: 262145\n\n"],
    ["Content-Length: 999999999999999999999\n\n"],
    [exact, " "],
    [paddedPing(max + 1) + "\n" + JSON.stringify(rpc("ping"))],
    Array(257).fill(Buffer.alloc(1024, 97)),
  ]) {
    const replies = await stdio(chunks);
    assert.deepEqual(replies, [{ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid request" } }]);
  }
});

test("the real CLI and HTTP return identical schemas, results and errors for removed tools", async () => {
  const messages = [
    rpc("initialize"), rpc("tools/list"), call("list_guides"), call("search_guides", { query: "privacy" }),
    call("get_guide", { slug: "overview" }), ...removedNames.map(name => call(name)),
  ];
  const path = fileURLToPath(new URL("../bin/yomogi-mcp.mjs", import.meta.url));
  const child = spawnSync(process.execPath, [path], {
    input: [JSON.stringify(notification), "{invalid", ...messages.map(m => JSON.stringify(m)), ""].join("\n"),
    timeout: 10000, encoding: "utf8",
  });
  assert.equal(child.status, 0, child.stderr);
  assert.equal(child.stderr, "");
  const [parseError, ...local] = child.stdout.trim().split("\n").map(line => JSON.parse(line));
  assert.equal(parseError.error.code, -32700);
  const remote = await Promise.all(messages.map(async message => (await send(post(message))).json()));
  assert.deepEqual(local, remote);
  assert.deepEqual(local[1].result.tools.map(tool => tool.name), publicNames);
  for (const reply of local.slice(-removedNames.length)) assert.equal(reply.error.code, -32602);
});

async function checkRemote(send) {
  let headers = {};
  const invoke = async (message, url) => {
    const response = await send(post(message, headers, url));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.match(response.headers.get("Content-Type"), /^application\/json/);
    const reply = await response.json();
    assert.equal(reply.jsonrpc, "2.0");
    assert.equal(reply.id, message.id);
    return reply;
  };
  const init = await invoke(rpc("initialize", {
    protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "guide-test", version: "1.0.0" },
  }), endpoint + "/");
  assert.equal(init.result.protocolVersion, "2025-06-18");
  assert.equal(init.result.serverInfo.name, "yomogi-mcp");
  headers = versionHeader(init.result.protocolVersion);
  const initialized = await send(post(notification, headers));
  assert.equal(initialized.status, 202);
  assert.equal(await initialized.text(), "");
  const list = await invoke(rpc("tools/list", {}, 2));
  assert.deepEqual(list.result.tools.map(t => t.name), publicNames);
  const args = { slug: "local-storage-and-mcp" };
  const guide = await invoke(rpc("tools/call", { name: "get_guide", arguments: args }, 3));
  assert.deepEqual(guide.result.structuredContent, data("get_guide", args));
  for (const [index, name] of removedNames.entries()) {
    assert.equal((await invoke(rpc("tools/call", { name }, 4 + index))).error.code, -32602);
  }
  assert.equal((await send(post(rpc("ping"), { Origin: "https://evil.example" }))).status, 403);
  assert.equal((await send(post(rpc("ping"), versionHeader("2099-01-01")))).status, 400);
  assert.equal((await send(post([rpc("ping")]))).status, 400);
}

test("HTTP handles JSON, notifications, client responses, parse failures and unsupported methods", async () => {
  await checkRemote(send);
  for (const msg of [notification, { jsonrpc: "2.0", id: 1, result: {} },
    { jsonrpc: "2.0", id: 2, error: { code: -32601, message: "Method not found" } }]) {
    const response = await send(post(msg));
    assert.equal(response.status, 202);
    assert.equal(await response.text(), "");
  }
  for (const method of ["GET", "PUT", "HEAD"]) {
    const response = await send(new Request(endpoint, { method }));
    assert.equal(response.status, 405);
    assert.equal(response.headers.get("Allow"), "POST, DELETE, OPTIONS");
  }
  const invalid = await send(new Request(endpoint, { method: "POST", body: "{" }));
  assert.equal(invalid.status, 400);
  assert.equal((await invalid.json()).error.code, -32700);
});

function request(method, headers) {
  return method === "POST" ? post(rpc("ping"), headers) : new Request(endpoint, { method, headers });
}

test("HTTP validates Origin before method dispatch and only reflects allowed origins", async () => {
  for (const method of ["POST", "OPTIONS", "DELETE", "GET"]) {
    for (const origin of [null, website, "http://localhost:4321", "http://localhost", "http://127.0.0.1:8000"]) {
      const response = await send(request(method, origin === null ? {} : { Origin: origin }));
      assert.equal(response.status, method === "POST" ? 200 : method === "GET" ? 405 : 204);
      assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin);
      assert.equal(response.headers.get("Vary"), "Origin");
      if (origin && method === "OPTIONS") {
        assert.match(response.headers.get("Access-Control-Allow-Headers"), /MCP-Protocol-Version/);
        assert.match(response.headers.get("Access-Control-Allow-Methods"), /POST/);
      }
    }
    for (const Origin of ["https://evil.example", "", "null", website + ".evil.example", website + "/path",
      "http://yomogi.ai", "https://localhost", "http://localhost:65536", "http://evil.example@localhost"]) {
      const response = await send(request(method, { Origin }));
      assert.equal(response.status, 403, Origin);
      assert.equal(response.headers.get("Access-Control-Allow-Origin"), null);
    }
  }
});

async function invalidRequest(response) {
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error.code, -32600);
}

test("HTTP accepts an absent or supported protocol version and rejects empty or unknown versions", async () => {
  for (const headers of [{}, ...versions.map(versionHeader)]) {
    assert.equal((await send(post(rpc("ping"), headers))).status, 200);
  }
  for (const method of ["POST", "OPTIONS", "DELETE", "GET"]) {
    for (const version of ["", "2099-01-01"]) {
      await invalidRequest(await send(request(method, versionHeader(version))));
    }
  }
});

test("only explicit legacy versions allow 1 to 16 requests per batch", async () => {
  for (const headers of [{}, versionHeader("2025-06-18")]) {
    await invalidRequest(await send(post([rpc("ping")], headers)));
  }
  for (const version of ["2024-11-05", "2025-03-26"]) {
    const batch = messages => send(post(messages, versionHeader(version)));
    await invalidRequest(await batch([]));
    await invalidRequest(await batch(Array(17).fill(notification)));
    assert.equal((await batch([notification])).status, 202);
    for (const count of [1, 16]) {
      const messages = Array.from({ length: count }, (_, i) => rpc("ping", {}, i));
      const response = await batch(messages);
      assert.equal(response.status, 200);
      assert.deepEqual((await response.json()).map(r => r.id), messages.map(m => m.id));
    }
    const mixed = await batch([notification, rpc("ping", {}, 2), call("list_guides")]);
    assert.deepEqual((await mixed.json()).map(r => r.id), [2, 1]);
  }
});

test("HTTP enforces 64 KiB on declared and streamed bytes, including split UTF-8", async () => {
  const max = 65536;
  const declared = post(rpc("ping"), { "Content-Length": "65537" });
  assert.equal((await send(declared)).status, 413);
  assert.equal(declared.bodyUsed, false);
  for (const size of [max, max + 1]) {
    const bytes = Buffer.from(paddedPing(size));
    const split = bytes.indexOf("音") + 1;
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(bytes.subarray(0, split));
        controller.enqueue(bytes.subarray(split, max));
        if (size > max) controller.enqueue(bytes.subarray(max));
        controller.close();
      },
    });
    const response = await send(new Request(endpoint, { method: "POST", body, duplex: "half" }));
    assert.equal(response.status, size === max ? 200 : 413);
  }
  const understated = new Request(endpoint, {
    method: "POST", headers: { "Content-Length": "1" }, body: paddedPing(max + 1),
  });
  assert.equal((await send(understated)).status, 413);
});

// The standalone server distribution has no adjacent Pages build.
const dist = new URL("../../site/dist/", import.meta.url);
test("built Pages worker completes initialize, notifications/initialized, tools/list and tools/call", {
  skip: !existsSync(dist),
}, async () => {
  const { default: worker } = await import(new URL("_worker.js", dist));
  await checkRemote(request => worker.fetch(request, {}));
});

test("built Pages worker is self-contained, routes only MCP, and ships the 512px PNG", {
  skip: !existsSync(dist),
}, async () => {
  const asset = path => readFileSync(new URL(path, dist));
  assert.deepEqual(JSON.parse(asset("_routes.json")), { version: 1, include: ["/mcp", "/mcp/"], exclude: [] });
  const icon = asset("icon-512.png");
  assert.equal(icon.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.equal(icon.readUInt32BE(16), 512);
  assert.equal(icon.readUInt32BE(20), 512);
  const code = asset("_worker.js").toString();
  assert.doesNotMatch(code, /\bimport\b|\brequire\(|node:|\bBuffer\b|\bprocess\.|DatabaseSync|local-store/);
  const { default: worker } = await import(new URL("_worker.js", dist));
  for (const path of ["/", "/mcp/other", "/mcp.txt", "/icon-512.png"]) {
    const request = new Request(website + path);
    const response = new Response("static");
    const env = { ASSETS: { fetch(input) {
      assert.equal(input, request);
      return response;
    } } };
    assert.equal(await worker.fetch(request, env), response);
  }
});
