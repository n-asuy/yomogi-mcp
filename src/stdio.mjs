import { Buffer } from "node:buffer";
import { once } from "node:events";
import { createHandler, error, invalidRequest } from "./server.mjs";

const maxBytes = 256 * 1024;

// Keep one bounded byte buffer for newline frames and legacy Content-Length bodies.
// On overflow, stop reading rather than interpret a partial body as a new request.
async function* frames(input) {
  const buffer = Buffer.alloc(maxBytes);
  let used = 0;
  let length;
  let headerBytes = 0;
  for await (const chunk of input) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    let offset = 0;
    while (offset < bytes.length) {
      if (length !== undefined && !headerBytes) {
        const count = Math.min(length - used, bytes.length - offset);
        bytes.copy(buffer, used, offset, offset + count);
        used += count;
        offset += count;
        if (used === length) {
          yield buffer.toString("utf8", 0, used);
          used = 0;
          length = undefined;
        }
        continue;
      }
      const newline = bytes.indexOf(10, offset);
      const end = newline < 0 ? bytes.length : newline;
      if (headerBytes + used + end - offset > maxBytes) {
        yield null;
        return;
      }
      used += bytes.copy(buffer, used, offset, end);
      if (newline < 0) break;
      offset = newline + 1;
      const line = buffer.toString("utf8", 0, used).trim();
      const lineBytes = used + 1;
      used = 0;
      if (/^Content-Length:/i.test(line)) {
        const match = /^Content-Length:\s*(\d+)$/i.exec(line);
        length = Number(match?.[1]);
        if (headerBytes || !length || length > maxBytes) {
          yield null;
          return;
        }
        headerBytes = lineBytes;
      } else if (headerBytes) {
        headerBytes = line ? headerBytes + lineBytes : 0;
      } else if (line) {
        yield line;
      }
    }
  }
  if (length !== undefined) yield "";
  else if (used) {
    const line = buffer.toString("utf8", 0, used).trim();
    if (line) yield /^Content-Length:/i.test(line) ? null : line;
  }
}

export async function serve(input = process.stdin, output = process.stdout) {
  const handle = createHandler();
  for await (const frame of frames(input)) {
    let response;
    try {
      response = frame === null ? invalidRequest() : handle(JSON.parse(frame));
    } catch {
      response = error(null, -32700, "Parse error");
    }
    if (response && output.write(JSON.stringify(response) + "\n") === false) {
      await once(output, "drain");
    }
  }
}
