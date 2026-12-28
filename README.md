# yomogi-mcp

[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-n-asuy-yomogi-mcp-f3f1fdc8/badge.svg)](https://www.tensorblock.co/mcp/servers/github-n-asuy-yomogi-mcp-f3f1fdc8)

[Yomogi](https://yomogi.ai) · [Meeting recording](https://yomogi.ai/#recording) · [Voice typing](https://yomogi.ai/#voice-typing) · [Data ownership](https://yomogi.ai/#ownership) · [Teams](https://yomogi.ai/#teams)

Read-only guides to official Yomogi desktop features, shortcuts, privacy and team administration.

Choose one connection per client. Streamable HTTP and stdio offer the same three tools for public guides. Neither connection reads your desktop profile, meeting notes, transcripts or personal dictionaries. The server has no external npm dependencies.

## Remote connection (Streamable HTTP)

Connect to `https://yomogi.ai/mcp` with no installation. The three guide tools cover product features, keyboard shortcuts, data storage, privacy and enterprise administration. In Claude Code, run

```sh
claude mcp add --transport http yomogi https://yomogi.ai/mcp
```

Try asking “Which keyboard shortcut starts voice typing?” Keep confidential text out of queries sent to the public endpoint.

## Local connection (stdio)

With Node.js 20 or later and npm installed, run `npx -y github:n-asuy/yomogi-mcp` to start the server from the [official GitHub repository](https://github.com/n-asuy/yomogi-mcp). The local server searches bundled guides and works without the desktop app.

Use `npx -y yomogi-mcp` only after you confirm that Yomogi has published the official package on npm.

### Claude Desktop

Merge this entry into `claude_desktop_config.json` and restart Claude Desktop.

```json
{
  "mcpServers": {
    "yomogi": {
      "command": "npx",
      "args": ["-y", "github:n-asuy/yomogi-mcp"]
    }
  }
}
```

### Claude Code

```sh
claude mcp add --transport stdio yomogi -- npx -y github:n-asuy/yomogi-mcp
```

### Cursor

Add the server to `.cursor/mcp.json` in your project.

```json
{
  "mcpServers": {
    "yomogi": {
      "command": "npx",
      "args": ["-y", "github:n-asuy/yomogi-mcp"]
    }
  }
}
```

### VS Code

Add the server to `.vscode/mcp.json` in your workspace.

```json
{
  "servers": {
    "yomogi": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "github:n-asuy/yomogi-mcp"]
    }
  }
}
```

## Tools

### Public guides (HTTP and stdio)

| Tool | Arguments | What it does |
| --- | --- | --- |
| `list_guides` | `category` | Browse guides by topic and find their slugs. |
| `search_guides` | `query`, `category`, `limit` | Find guides matching every search word and cap the number of results. |
| `get_guide` | `slug` | Read a guide selected from a list or search result. |

For both list and search, `category` accepts `all`, `overview`, `meetings`, `voice-typing`, `privacy`, `teams` or `local-storage`.

The default category is `all`. Search requires a nonblank `query` of 1 to 200 characters. The optional `limit` is an integer from 1 to 20 and defaults to 10. To read a guide, pass its nonblank `slug` of 1 to 80 characters, such as `privacy-and-ownership`.

## Privacy

Yomogi desktop v0.1.2 enforces workspace visibility and member export restrictions in the app. If your workspace allows exports, you can copy a note as Markdown there. MCP only provides public documentation.

## License

[MIT](LICENSE)

[Yomogi](https://yomogi.ai) · [Meeting recording](https://yomogi.ai/#recording) · [Voice typing](https://yomogi.ai/#voice-typing) · [Data ownership](https://yomogi.ai/#ownership) · [Teams](https://yomogi.ai/#teams)
