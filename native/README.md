# LuciStudio Native (Rust/Tauri)

Standalone Windows desktop app for LuciStudio. It ships as a single Rust binary and opens the existing UI from `src/` in a native Tauri window. The legacy Node.js / PowerShell patch flow in the repository root is untouched and still works while the native app replaces it feature by feature.

At runtime the native app needs none of Node.js, PowerShell or the original `LuciStudio.exe`. The provider CLIs (`claude.exe`, `codex.exe`, `agy.exe`) are still the agents that run turns, so install the ones you want to use.

## Requirements

- Windows 10/11 with Microsoft Edge WebView2 Runtime (preinstalled on Windows 11; install the Evergreen runtime on Windows 10 if missing)
- Rust stable toolchain with Cargo and the MSVC build tools (`rustup` default host toolchain on Windows)
- Optional: Tauri CLI 2 (`cargo install tauri-cli --version "^2"`) for `cargo tauri dev` / `cargo tauri build`
- Provider CLIs found automatically on `PATH` and in their usual install folders:
  - Claude Code: `%USERPROFILE%\.local\bin\claude.exe`
  - Codex: `%LOCALAPPDATA%\OpenAI\Codex\bin\codex.exe`
  - Antigravity: `%LOCALAPPDATA%\agy\bin\agy.exe`

## Run and build

```powershell
cd native\src-tauri

# Debug run: embeds ../../src and opens the app window
cargo run

# Or with Tauri CLI
cargo tauri dev

# Release build and Windows installer bundle
cargo tauri build
```

`cargo build --release` also produces a working standalone executable at `native\src-tauri\target\release\luci-studio-native.exe`. `tauri.conf.json` points `frontendDist` at `../../src`, so edits to the HTML/CSS/JS assets are picked up on the next Rust build. `build.rs` regenerates `icons/icon.ico` and `icons/icon.png` from `src/assets/lucistudio-mark-CU3AFxKx.png`; both the generated icons folder and Cargo's `target/` folder are ignored by git.

## What this first native build implements

- **Native window and assets**: Tauri 2 creates the main window and serves the existing `src/index.html` UI bundle. `src/assets/native-shim.js` is loaded first; it seeds `localStorage` from Rust and mirrors changes back to Rust. In a browser preview it is a harmless no-op.
- **Chat and agent turns**: an in-process Rust HTTP bridge listens on `127.0.0.1:49353` for the same routes the UI uses:
  - `GET /health` reports which CLIs are installed.
  - `POST /probe` checks an endpoint and API key against the provider model list.
  - `POST /chat` runs the text-only Claude Code, Codex or Antigravity turn.
  - `POST /agent` runs the chosen CLI in the workspace folder and streams NDJSON events (`session`, `text`, `thought`, `tool`, `tool_update`, `permission`, `audit`, `error`, `end`). Claude Code, Codex and Antigravity command lines, session resume and hook files match the legacy bridge.
  - `POST /agent-decision` and `POST /agent-remembered` resolve Allow/Deny approvals and remembered MCP tools for the active thread.
  - `POST /permission-request` is called by the `--permission-hook` mode of this same executable. It checks workspace path boundaries and enforces the permission modes (`read-only`, `ask`, `auto-edit`), then waits for the user's Allow/Deny decision.
  - `POST /workspace-files`, `/workspace-file`, `/workspace-search`, `/workspace-write`, `/workspace-delete`, `/workspace-rename`, `/workspace-create`, `/workspace-folder` and `/workspace-duplicate` power the Files panel and `@` file picker in Rust: listing skips the ignored folders and symlinks, previews and searches are size-capped, writes are atomic and bounded to 64 KB, and every path is checked against the workspace boundary. `@` mentions in `/agent` and `/chat` read the mentioned files inside the workspace (64 KB per file, 8000 characters per file, 16000 characters total) and add them to the prompt; `/agent` also emits the `context` event with mention metadata.
  - `POST /checkpoint-list`, `/checkpoint-rollback` and `/checkpoint-restore` move checkpoints into Rust. Agent turns snapshot the workspace first (skipping ignored folders and symlinks, 4000 files / 4 MB per file / 64 MB total), diff changed, added and deleted files with additions/deletions and bounded previews after the turn, emit the `checkpoint` event, and store per-thread records under `%LOCALAPPDATA%\LuciStudio\native\checkpoints` (newest 30 per thread). Roll back and per-file Restore/Delete are enforced against workspace paths, while imported checkpoint summaries continue to display from the UI's local history.
  - `POST /skills` returns all 30 vendored Roblox skills compiled into the Rust binary (frontmatter parsed in Rust), the workspace `AGENTS.md` / `CLAUDE.md` project instruction metadata, Studio MCP info, the `/` picker command catalog and the persisted template list.
  - **Templates, skills, slash commands and the `/` picker**: prompt templates live in Rust under `%LOCALAPPDATA%\LuciStudio\native\templates.json` (migrated from the previous webview `lu.prompt.templates` storage on first run). `POST /template-list`, `/template-save`, `/template-delete`, `/template-duplicate`, `/template-reorder`, `/template-restore-defaults`, `/template-parse-import`, `/template-import` and `/template-export` implement save, edit, delete, duplicate, filtering, import/export with validation, restore defaults and Move up/Move down ordering that preserves every template without duplicates. `POST /slash-commands` returns the picker commands, skill metadata and ordered templates; `POST /slash-command` parses `/skill`, `/clear` and `/compact` in Rust and resolves `/skill <name>` against the merged enabled skill library. Agent turns in `/agent` load project `AGENTS.md` / `CLAUDE.md`, active skills, the routing skill, the skill library summary and recap into the prompt, and emit the full `context` event. Custom skills are managed through Tauri commands `skills_list`, `skill_save`, `skill_delete`, `skills_scan_folder`, `skills_fetch_url`, `skills_import` and `skill_set_enabled`: custom `SKILL.md` files live under `%LOCALAPPDATA%\LuciStudio\native\skills\<id>\SKILL.md` with a 64 KB per-skill cap, imports scan a folder or Markdown/GitHub URL, custom skills merge with the embedded vendored skills in `/skills`, the slash picker, `/skill` resolution and agent context, vendored skills stay non-deletable while their enable toggles persist in `settings.json` (`disabledSkills`), and the folder picker uses the Tauri dialog plugin.
  - **Roblox Studio MCP and approvals**: the app locates Roblox's official Studio MCP launcher itself (`%LOCALAPPDATA%\Roblox\mcp.bat` via `ComSpec` on Windows, `LUCI_STUDIO_MCP` override, or `StudioMCP` on macOS) with no Node helper scripts. The `Roblox_Studio` server is passed to Claude Code via `--mcp-config`/`--strict-mcp-config`, to Codex via `-c mcp_servers.Roblox_Studio.*`, and to Antigravity through a temporary workspace `.agents/mcp_config.json` that is restored after the turn alongside `.agents/hooks.json`. Tool approvals classify Studio tools as read (`mcp-read`) or edit (`mcp-edit`), allow read-only Studio tools in `read-only` mode while denying Studio edits, remember per-thread MCP approvals (`rememberedMcp`), and emit audit entries for policy, remembered and user decisions.
  - **Agent lifecycle commands**: `agent_start` reports the provider label and whether a turn is running, `agent_cancel` signals the in-flight turn (the turn loop selects on a watch channel, kills the CLI process tree and ends with `stopReason: "cancelled"`), and `agent_permission` stays a no-op acknowledgement because approvals travel over `/agent-decision`.
  - **Studio snapshot service**: a second in-process Rust HTTP service listens on `127.0.0.1:49352` for `GET /snapshot` (Tauri origins only, optional `LUCI_BRIDGE_TOKEN` check) and speaks JSON-RPC over stdio to the Studio MCP launcher. It only calls `list_roblox_studios`, `get_studio_state` and `search_game_tree` with `max_depth: 1` and `head_limit: 400`, returning read-only counts for `Workspace`, `StarterGui`, `ServerScriptService` and `ReplicatedStorage` (with `countsIncomplete` when the limit is hit) and `503` when Studio is unavailable.
- **Settings and thread history in Rust**: Tauri commands `get_settings`, `save_settings`, `reset_settings`, `settings_path`, `threads_list`, `thread_get`, `thread_save`, `thread_delete` persist data under `%LOCALAPPDATA%\LuciStudio\native`:
  - `settings.json`
  - `threads\<id>.json`
  - `webview-storage.json` (localStorage mirror via `storage_save`)
- Tauri commands `skills_list` returns all vendored Roblox skills (frontmatter parsed in Rust, with bodies for the Skills editor); `subagent_models` and `studio_set_target` remain lightweight stubs so the existing UI mounts cleanly.
- **Studio panels and Changes panel in Rust**: the Studio header, console, explorer and asset panels call Tauri commands instead of the legacy exe, so they work without the bridge:
  - `studio_connect` starts one read-only Studio MCP session and returns the tool list; `studio_disconnect` drops it.
  - `studio_call_json` runs one permitted tool and returns the parsed result (used by `list_roblox_studios`, `search_game_tree`, `inspect_instance`).
  - `studio_call` runs the same tool but returns the raw MCP envelope (`content: [{type, text}]`), which is what the console, explorer, asset and animation panels read.
  - Only the panel tools are reachable (no `subagent`, `submit_feedback`, `open_place`/`close_place`, `character_navigation`, `user_keyboard_input`/`user_mouse_input`, `insert_asset`, `upload_image`, `store_image`, `generate_*`); anything else is rejected. Transport failures retry once with a fresh MCP session and log to `app.log`.
  - `checkpoint_list` returns the Changes panel summaries (added/modified/deleted counts, additions/deletions, reverted flag), `checkpoint_diff` returns per-file hunks parsed from the stored preview, and `checkpoint_revert` restores one file and reports `{done, missed}`. Checkpoints are located by ID across threads, so the panel does not need the thread ID on the diff/revert calls.
- **Local folders under `%LOCALAPPDATA%`**: by default app data lives in `%LOCALAPPDATA%\LuciStudio\native` (`settings.json`, `threads\<id>.json`, `webview-storage.json`, `templates.json`, `skills\`, `checkpoints\`), logs in `%LOCALAPPDATA%\LuciStudio\logs` (`app.log`, `qwen.log`, `llama-server.log`, rotated at 5 MB), and the optional local model/engine in `%LOCALAPPDATA%\LuciStudio\inference` (`cpu\llama-server.exe` and `Qwen2.5-Coder-1.5B-Instruct-Q4_K_M.gguf`). With a `portable.flag` file beside the executable or the `--portable` argument, all of those folders live under `data\` next to the executable instead (`data\native`, `data\logs`, `data\inference`), starting empty with no migration from the per-user folders. `app_paths` and `qwen_status` report the active `baseDir`, data, logs and inference paths plus the `portable` flag.
- **Native Qwen / llama-server runner**: on launch Rust checks for an already running `luci-qwen-coder` server on `127.0.0.1:49351`, otherwise verifies the default model file SHA-256 and starts `llama-server.exe` with the same offline flags as `inference.ps1` (hidden, 4 threads, 4096 context, Tauri CORS origins). The runner monitors the process and health endpoint, logs start/stop/errors, kills the process tree when the app exits, and exposes Tauri commands `qwen_status`, `qwen_start` and `qwen_stop`. No PowerShell or Node.js is needed to run the model. Optional overrides: `LUCI_INFERENCE_DIR`, `LUCI_LLAMA_SERVER`, `LUCI_QWEN_MODEL`. Settings → Local AI shows the live status, PID, endpoint, active model and engine paths plus Start, Stop and Restart controls, surfaces missing-file or startup errors, and stays in sync with the composer's Ask Qwen button and status indicator. When the engine or model is missing, **Set up Local AI** opens a full-window setup wizard backed by Tauri commands `qwen_setup_status`, `qwen_setup_start`, `qwen_setup_cancel` and `qwen_setup_open_folder`: it downloads the pinned llama.cpp Windows CPU archive and extracts `llama-server.exe` with its DLLs under `%LOCALAPPDATA%\LuciStudio\inference\cpu`, downloads `Qwen2.5-Coder-1.5B-Instruct-Q4_K_M.gguf` into `%LOCALAPPDATA%\LuciStudio\inference` when that default model is active, checks free disk space, verifies the default model SHA-256 (custom GGUF models skip the hash check), reports percentage, speed and ETA, supports cancel, retry and resumable `.part` downloads, shows a collapsible `llama-server.log` tail, and starts the runner with Continue before closing. The **Models** section in Settings → Local AI lists installed `.gguf` files with size and path, imports a `.gguf` file into the active inference folder after checking free disk space, stores the selected filename in `settings.json` (`localModel`), switches the active model with `qwen_model_select`, and removes inactive models with `qwen_model_remove` (backed by `qwen_models_list` and `qwen_model_import`).

## Packaging

- **Portable build gotcha (Windows without UCRT)**: `RUSTFLAGS='-C target-feature=+crt-static'` is required on Windows images that do not ship the app-local UCRT DLLs (`api-ms-win-crt-*-l1-1-0.dll`). Without it the release exe exits immediately with `0xC0000135` (STATUS_DLL_NOT_FOUND). `WebView2Loader.dll` must also sit next to the exe; `package-windows.ps1` sets the flag and copies both.


- **Windows installer**: `cargo tauri build` in `native\src-tauri` (or step 3 of `native\package-windows.ps1`) creates an NSIS installer at `native\src-tauri\target\release\bundle\nsis\LuciStudio_0.1.0_x64-setup.exe` using the per-user install mode.
- **Portable build**: run `native\package-windows.ps1`. It runs `cargo build --release`, copies the self-contained executable to `native\dist\LuciStudio-portable\LuciStudio.exe` (the UI and all 30 skills are embedded; only WebView2 and optional provider CLIs are needed), includes `portable.flag` so the app stores its data in `data\` next to the executable, and creates `native\dist\LuciStudio-portable.zip`.
- To use local Qwen with the portable/installed app, use **Set up Local AI** in Settings → Local AI, or place `llama-server.exe` under the active `inference\cpu\` folder (`%LOCALAPPDATA%\LuciStudio\inference\cpu\` by default, or `data\inference\cpu\` beside a portable executable) and the model `.gguf` next to it under `inference\`.

The legacy patch site and desktop integration remain available in the repository root (`npm run check`, `npm test`, `node desktop.cjs`, `npm run build`).
