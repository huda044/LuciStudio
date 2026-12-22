# LuciStudio

Windows desktop integration source and generated frontend assets. This is not a standalone Tauri source distribution. The native shell, original frontend baseline, Qwen weights and local credentials are not included.

## Local environment

Use Windows, Node.js, PowerShell and a compatible local LuciStudio installation. The launcher expects `LuciStudio.exe` next to it and the Qwen model and llama-server under `%LOCALAPPDATA%\LuciStudio\inference`. Roblox Studio integration requires its official local MCP launcher.

```powershell
node .\agent-bridge.cjs --check
# On an existing local installation only:
node .\desktop.cjs --check
& '.\LuciStudio AI.cmd'
```

## Components

- `agent-bridge.cjs`: localhost CLI chat bridge, port 49353. Supports Claude Code (Anthropic Messages), Codex (OpenAI Responses) and Antigravity (Gemini API).
- `cli-ui.cjs`: Settings > Agent. Choose a CLI, enter its compatible base URL, model ID and session-only API key, then select Apply CLI.
- `mcp-probe.cjs`: read-only Roblox Studio snapshots, port 49352. Sharing with a CLI is opt-in.
- `inference.ps1`: starts Qwen locally on port 49351 and manages the bridges.
- `desktop.cjs`: patches the embedded UI in a specific existing desktop binary. Requires the original matching baseline in `backup/frontend.bak`; not a native compiler.
- `src/`: desktop entry page, generated JS/CSS and artwork.
