import { createHttpHandler } from "./http.mjs";

const handle = createHttpHandler();

export default {
  fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === "/mcp" || pathname === "/mcp/") return handle(request);
    return env.ASSETS.fetch(request);
  },
};
