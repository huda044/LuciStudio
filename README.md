# LuciStudio

Windows desktop integration source and generated frontend assets. This is not a standalone Tauri source distribution. The native shell, Qwen weights and local credentials are not included; the original frontend baseline is extracted from your own unpatched `LuciStudio.exe` on first patch (see below).

## Local environment

Use Windows, Node.js 20 or newer, PowerShell and a compatible local LuciStudio installation. The launcher expects `LuciStudio.exe` next to it and the Qwen model and llama-server under `%LOCALAPPDATA%\LuciStudio\inference`. Roblox Studio integration requires its official local MCP launcher (`%LOCALAPPDATA%\Roblox\mcp.bat`).

```powershell
npm run check          # bridge validation + syntax checks, no CLIs required
npm test               # unit tests (endpoint normalization/validation)
node .\desktop.cjs --check-baseline   # verify unpatched baseline, writes nothing
node .\desktop.cjs                    # patch the embedded UI (backs up first)
node .\desktop.cjs --check            # verify the patched exe matches src/
& '.\LuciStudio AI.cmd'
```

## Agents: original CLIs, custom endpoints

The agent brain is always the **original CLI** you installed (`claude.exe`,
`codex.exe`, `agy.exe`), run text-only with tools disabled. Only the endpoint
and API key are custom, per protocol:

| CLI | Protocol | Base URL example | Notes |
|---|---|---|---|
| Claude Code | Anthropic-compatible | `https://api.anthropic.com` or `http://localhost:20128` | CLI appends `/v1/messages`; a pasted `/v1` or `/v1/messages` suffix is stripped automatically |
| Codex | OpenAI Responses-compatible | `https://api.openai.com/v1` or `http://localhost:20128/v1` | Needs the Responses API; a chat-completions-only endpoint is not enough. A pasted `/responses` suffix is stripped |
| Antigravity | Gemini-compatible | `https://generativelanguage.googleapis.com` | A pasted `/v1beta` suffix is stripped |

In Settings > Agent, enter base URL, model ID and session-only API key, use
**Test endpoint** to validate endpoint + key against the provider's model list
(no generation tokens spent), then **Apply CLI**. Keys stay in memory for the
session and are never written to disk. Endpoints must be HTTPS or loopback.

## Components

- `agent-bridge.cjs`: localhost CLI chat bridge, port 49353. `POST /chat`, `POST /probe` (endpoint/key test), `GET /health`. Optional bridge token: if `LUCI_BRIDGE_TOKEN` is set in its environment, `/chat` and `/probe` require header `x-luci-token`.
- `cli-ui.cjs`: Settings > Agent UI patch (CLI picker, endpoint/model/key form, Test endpoint, dirty-state indicator).
- `mcp-probe.cjs`: read-only Roblox Studio snapshots, port 49352. Sharing with a CLI is opt-in; snapshot data is framed as untrusted data in prompts.
- `inference.ps1`: starts Qwen locally on port 49351 and manages the bridges. Optional bridge token is opt-in: set `LUCI_REQUIRE_BRIDGE_TOKEN=1` before launching and paste the generated token into the app's localStorage `lu.bridge.token`, or CLI chat will be rejected.
- `desktop.cjs`: patches the embedded UI in a specific existing desktop binary. On first run it extracts the unpatched frontend baseline from the exe into `backup/frontend.bak` and the original binary into `backup/LuciStudio.bak`; it refuses an already-patched baseline and rolls back on failure. Patching invalidates the exe signature. Not a native compiler.
- `skills/`: curated Roblox Studio skill library (30 SKILL.md skills, MIT packs; see `skills/README.md`). LuciStudio's in-app CLI chat is text-only and does not load skills; use them with the original CLIs in your game project folder, plus Studio's built-in `rbx-*` MCP skills.
- `src/`: desktop entry page, generated JS/CSS and artwork.
- `tests/`: unit tests runnable anywhere with Node 20+.
