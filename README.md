# LuciStudio

Windows desktop integration source and generated frontend assets. The legacy launcher patches an existing `LuciStudio.exe` and needs Node.js and PowerShell. A standalone Rust/Tauri app now lives in `native/` and opens the same UI assets without Node.js, PowerShell or the original executable; see [native/README.md](native/README.md).

## Local environment

Use Windows, Node.js 20 or newer, PowerShell and a compatible local LuciStudio installation. The launcher expects `LuciStudio.exe` next to it and the Qwen model and llama-server under `%LOCALAPPDATA%\LuciStudio\inference`. Roblox Studio integration requires its official local MCP launcher (`%LOCALAPPDATA%\Roblox\mcp.bat`).

```powershell
npm run check          # bridge validation + syntax checks, no CLIs required
npm test               # unit tests (validation, permissions, checkpoints, skills, MCP)
node .\desktop.cjs --check-baseline   # verify unpatched baseline, writes nothing
node .\desktop.cjs                    # patch the embedded UI (backs up first)
node .\desktop.cjs --check            # verify the patched exe matches src/
powershell -NoProfile -ExecutionPolicy RemoteSigned -File .\inference.ps1
```

## Agents: original CLIs, custom endpoints

The agent brain is always the **original CLI** you installed (`claude.exe`,
`codex.exe`, `agy.exe`). By default it runs text-only with tools disabled; for
Claude Code, Agent mode runs the CLI in a workspace folder with its real tools
enabled. Only the endpoint and API key are custom, per protocol:

| CLI | Protocol | Base URL example | Notes |
|---|---|---|---|
| Claude Code | Anthropic-compatible | `https://api.anthropic.com` or `http://localhost:20128` | CLI appends `/v1/messages`; a pasted `/v1` or `/v1/messages` suffix is stripped automatically |
| Codex | OpenAI Responses-compatible | `https://api.openai.com/v1` or `http://localhost:20128/v1` | Needs the Responses API; a chat-completions-only endpoint is not enough. A pasted `/responses` suffix is stripped |
| Antigravity | Gemini-compatible | `https://generativelanguage.googleapis.com` | A pasted `/v1beta` suffix is stripped |

In Settings > Agent, enter base URL, model ID and session-only API key, use
**Test endpoint** to validate endpoint + key against the provider's model list
(no generation tokens spent), then **Apply CLI**. Keys stay in memory for the
session and are never written to disk. Endpoints must be HTTPS or loopback.

For Claude Code, Settings > Agent also has a **Workspace folder** field and an
**Agent mode** checkbox. With Agent mode on, Ask Claude runs `claude.exe` in
that folder with its built-in tools enabled (Read, Glob, Grep, Edit, Write,
Bash), streams assistant text, tool calls and file diffs into the thread, and
resumes the same CLI session on the next message in the thread. Turn Agent mode
off to fall back to the text-only chat. The workspace must be an absolute path
to an existing folder.

Codex uses the same **Workspace folder** and **Agent mode** controls, plus a
**Codex sandbox** selector: `read-only`, `workspace-write` or
`danger-full-access`. With Agent mode on, Ask Codex runs `codex exec --json` in
the workspace, streams command executions and file changes into the timeline,
and resumes the same Codex thread per thread. Approval prompts are disabled for
non-interactive runs; the sandbox choice bounds what commands can do. Sessions
are stored per provider and per thread.

Antigravity uses the same **Workspace folder** and **Agent mode** controls,
plus an **Antigravity mode** selector: `execute` (runs `agy` in accept-edits
mode with tools enabled) or `plan` (runs `agy --mode plan` to investigate and
outline first). It runs `agy` with stream-json input/output in the workspace,
renders tool calls and their results in the timeline, and resumes the same
conversation with `--conversation`. Execute mode passes
`--dangerously-skip-permissions` so headless runs never wait on the TUI for
approval; the bridge's own `.agents/hooks.json` `PreToolUse` hook still gates
every tool call, returning `auto_approve` or `deny` after the Allow/Deny
decision (or policy check) resolves, and Read-only permission forces plan mode
without the skip flag. Antigravity MCP is configured per run by merging
`Roblox_Studio` into the workspace `.agents/mcp_config.json` (restored
afterwards), since the CLI does not read MCP servers from `settings.json`. If
the installed `agy` rejects a required
flag (for example `--no-server`, `--conversation`, or stream-json), the thread
shows a clear message naming the flag and suggesting `agy update`.

Each thread can override the Settings workspace folder from the **Thread
context** panel: enter an absolute folder path and choose **Set folder** (stored
per thread in local storage) or **Use Settings** to clear the override and fall
back to the Settings workspace. The active workspace path and its source are
shown in the panel, and the thread folder is used for agent runs, `@` mentions,
checkpoint listings and thread exports.

Agent runs also have a **Permission mode** selector: **Read-only** (reads only,
no writes or commands), **Ask** (approve each write/command), and **Auto-edit**
(workspace writes allowed, commands still approved). The bridge checks every
path against the chosen workspace and rejects paths outside it. Writes and
commands pause for **Allow/Deny** in the composer using provider hooks
(Claude settings hooks, Codex `hooks.json`, Antigravity `.agents/hooks.json`),
and every tool decision is written to the thread audit log.

Editing agent turns are checkpointed per thread. Before the turn starts, the
bridge snapshots the workspace files (skipping `.git`, `node_modules` and
generated folders); after the turn it records a diff summary with per-file
additions/deletions and a short preview. The composer shows a **Checkpoints**
panel for the thread where earlier turns can be reviewed and restored with
**Roll back**: modified and deleted files are restored from the snapshot and
files added during that turn are removed. Each changed file row also has its own
**Restore** action (or **Delete** for an added file) so one file can be restored
without touching the rest; individual restores mark the file as restored and the
checkpoint as partially restored while the full Roll back action stays
available. Checkpoints are stored per thread
under `%LOCALAPPDATA%\LuciStudio\checkpoints` (newest 30 kept per thread) and
are skipped in Read-only mode.

Agent runs load context automatically: the bridge reads the vendored `skills/`
library (the library index, the `lucistudio-roblox` routing skill, and the full
text of each active skill), plus project `AGENTS.md` / `CLAUDE.md` from the
workspace, and adds them to the prompt. The composer `/` picker lists commands
and vendored skills: select a skill to attach it to the prompt, or use
`/skill <name>` (add it to the thread), `/skill clear`, `/clear` (reset the CLI
session) and `/compact` (reset the session with a short recap of earlier turns).
Active skills persist per thread in local storage. The Templates editor also
has **Restore defaults**, which adds any missing starter prompt templates back
by id or name without removing custom or edited templates, saves the result in
local storage, and shows how many starter templates were restored. Each template
row also has **Duplicate**, which creates a unique copy whose name ends in
` copy` (or a numbered suffix) with the same prompt text, saves it in local
storage, leaves the original untouched, and opens the copy in the edit form for
renaming. A filter field above the template list narrows it live by name, id or
prompt text, shows a match count and a no-matches state, and restores the full
list when cleared without changing stored templates. The template editor keeps
the unsaved name and prompt draft across context refreshes, so background UI
renders do not clear what is being typed; saving, cancelling, duplicating,
editing another template, importing, restoring defaults or closing the editor
clears the draft.

Typing `@` in the composer opens a workspace file picker that respects the same
ignored folders as checkpoints. Selecting a file attaches an `@path` chip above
the composer and persists the mention per thread in the **Thread context**
panel; `/clear` clears mentioned files along with the CLI session. Agent runs
send mentioned paths to the bridge, which path-checks them inside the workspace
and embeds their text (up to 8,000 characters per file and 16,000 total, reading
at most 64 KB per file; missing, invalid and binary files are noted) in the
agent context. Text-only CLI chat uses the same picker and embeds the selected
file text in its prompt.

The inspector's **Files** tab shows the active thread workspace as a read-only
tree using the same ignored folders as checkpoints, with a search field across
the top that switches between name filtering and content search. Content search
calls `POST /workspace-search`, which walks the same ignored folders and size
limits, skips binary and oversized files, and lists matching files with line
numbers and short snippets; selecting a match opens the preview at that line.
Selecting a file loads a size-capped text preview from `POST
/workspace-file`, which checks the path inside the workspace boundary; binary
and oversized files are marked in the tree and preview header. **Mention** in
the preview header attaches the selected file to the composer as an `@` mention.
Empty, loading and unreadable states are shown in the panel. Text files in the
preview can be edited with **Edit**, **Save** and **Cancel**; saving writes
UTF-8 text through `POST /workspace-write` safely inside the workspace boundary,
rejecting binary, oversized and missing files. An unsaved indicator appears
while editing, and selecting another file confirms before discarding changes;
leaving the thread, switching inspector tabs, starting a new thread (button or
Ctrl/Cmd+N), panel refreshes from workspace or Settings changes, and closing the
window also confirm while the editor has unsaved edits, and cancelling a
navigation click keeps the Files panel open. After saving, the preview and
header refresh. The editor also has an inline
find and replace bar with next/previous match controls, Replace and Replace All,
and a match count indicator that shows when there are no matches. The preview
and editor show line numbers, and a Wrap toggle enables or disables word wrap
for long lines; the preference is remembered across panel reloads. Files can be pinned per thread
with **Pin** in the preview header; pinned files appear in a **Pinned** group
above the tree and stay visible while searching, with one-click **Mention** and
**Unpin** controls. Pins persist in localStorage per thread and stale pins are
dropped when they are no longer in the workspace listing. **Delete** in the
preview header confirms, removes the selected file through `POST
/workspace-delete` safely inside the workspace boundary, then clears the
preview, refreshes the tree listing, removes matching pins, and drops the file
from thread mentions. **Rename** in the preview header opens an inline path
field prefilled with the selected file path and calls `POST /workspace-rename`,
which checks both source and destination inside the workspace boundary, refuses
missing sources and existing destinations, and moves the file. The tree and
preview refresh under the new path, and matching pins and thread mentions are
updated. **New file** in the Files panel opens an inline relative path field and
calls `POST /workspace-create`, which creates an empty UTF-8 file inside the
workspace boundary, creating missing parent folders and refusing paths outside
the workspace or files that already exist. After creation the tree refreshes
and selects the new file. **New folder** beside it opens an inline relative path
field and calls `POST /workspace-folder`, which creates the folder and missing
parent folders inside the workspace boundary, refusing paths outside the
workspace or entries that already exist; the tree refreshes and expands the new
folder. **Duplicate** in the preview header opens an inline path field prefilled
with a unique suggested copy name (`.copy`, then `.copy 2`, `.copy 3`, … when
that path already exists in the workspace listing) and calls
`POST /workspace-duplicate`, which copies
the selected file to the new path inside the workspace boundary, creates missing
parent folders, and refuses missing sources or existing destinations; the tree
refreshes with the copy selected. **Copy** in the preview header copies the displayed
preview text to the clipboard (using the Clipboard API with a temporary textarea
fallback), briefly confirms with **Copied**, and is disabled for binary or
unreadable files without changing the file or preview content.

With **Roblox Studio MCP** enabled in Settings > Agent (on by default), agent
runs connect the Studio MCP server as `Roblox_Studio` (Windows
`%LOCALAPPDATA%\Roblox\mcp.bat` through `cmd.exe`, macOS `StudioMCP`) for Claude
Code, Codex and Antigravity. Every Studio MCP tool call requires explicit
**Allow/Deny** approval in Ask and Auto-edit modes; the approval bar also offers
**Allow for this thread**, which remembers that exact tool name for the current
thread in local storage and auto-approves later calls to it (audited as
remembered). Remembered tools are listed in the **Thread context** panel where
each can be removed or cleared, and `/clear` resets them. Read-only mode allows
read-only Studio tools and denies mutating ones. On Antigravity, workspace
`.agents/mcp_config.json` is merged for the run and restored afterwards, and
lazy `call_mcp_tool` calls are resolved to their `Roblox_Studio` tool name so
read-only mode, policy checks and remembered approvals apply the same way. The
**Thread context** panel
above the composer shows the active workspace path with its per-thread picker,
active skills, mentioned files, loaded project files, Studio MCP status,
remembered tools and the active Studio tool list.

The thread header has an **Export** action that downloads a Markdown report and
a machine-readable JSON bundle (`luci-thread-<slug>-<timestamp>.md` and `.json`)
for the current thread. The export contains the thread messages, tool calls,
audit decisions, active skills, project instruction files used, mentioned
files, Studio MCP approval history and remembered tools, and checkpoint diff
summaries with their rollback/partial-restore state. API keys and CLI session
ids are omitted and redacted from all exported text; a notice confirms the
filenames. Next to Export, **Import** opens a JSON file picker for a
`lucistudio-thread-export` bundle, validates its format and version (`1`), and
creates a new local thread from the imported messages, tool calls, audit
decisions and context metadata (active skills, remembered MCP tools, mentioned
files, project instruction files, workspace). Imported metadata is validated
before storing: mentioned files must be safe relative paths (no absolute/drive
prefixes, empty or `.`/`..` segments, NUL bytes or paths over 1024 characters,
with backslashes normalised), skills must be valid skill IDs and remembered
tools must be valid tool names. Imported checkpoint summaries appear in the
Checkpoints panel marked as imported history, with Roll back and per-file
restore controls disabled until matching workspace snapshots are available;
invalid or unsupported files show a clear error notice.

## Components

- `agent-bridge.cjs`: localhost CLI bridge, port 49353. `POST /chat` (text-only CLI chat, with optional mentioned workspace files embedded), `POST /probe` (endpoint/key test), `POST /agent` (Claude Code, Codex and Antigravity workspace agent, streamed as NDJSON events), `POST /agent-decision` (Allow/Deny and remember-for-thread for pending approvals), `POST /agent-remembered` (update remembered Studio MCP tools for the active run in the matching thread), `POST /checkpoint-list`, `POST /checkpoint-rollback` and `POST /checkpoint-restore` (per-thread workspace checkpoints and selected-file restore), `POST /skills` (vendored skills, project instruction files and Studio MCP status), `POST /workspace-files` (workspace file paths for the `@` picker and inspector, with optional size/binary details), `POST /workspace-file` (read one workspace file safely inside the workspace boundary with a size-capped preview), `POST /workspace-write` (write UTF-8 text safely inside the workspace boundary), `POST /workspace-delete` (delete one workspace file safely inside the workspace boundary), `POST /workspace-rename` (rename one workspace file safely inside the workspace boundary), `POST /workspace-create` (create an empty workspace file and missing parent folders), `POST /workspace-folder` (create a workspace folder and missing parent folders), `POST /workspace-duplicate` (copy one workspace file inside the workspace boundary), `POST /workspace-search` (content search across workspace files with line numbers and snippets), `GET /health`. Optional bridge token: if `LUCI_BRIDGE_TOKEN` is set in its environment, `/chat`, `/probe`, `/agent`, `/agent-decision`, `/agent-remembered`, the checkpoint routes, `/skills`, `/workspace-files`, `/workspace-file`, `/workspace-write`, `/workspace-delete`, `/workspace-rename`, `/workspace-create`, `/workspace-folder`, `/workspace-duplicate` and `/workspace-search` require header `x-luci-token`.
- `cli-ui.cjs`: Settings > Agent UI patch (CLI picker, endpoint/model/key form, Test endpoint, dirty-state indicator, workspace folder, per-thread workspace picker in Thread context, Agent mode toggle, Permission mode selector for Claude Code, Codex and Antigravity, Codex sandbox and Antigravity mode selectors, Roblox Studio MCP toggle, the composer Allow/Deny bar with Allow for this thread, slash-command picker commands and vendored skill picker with a Templates group for saved prompt templates (localStorage, save/edit/delete and JSON import/export from the composer), the `@` workspace file picker with mention chips, per-thread Checkpoints panel with per-file stats, diff preview, per-file restore and Roll back, the Thread context panel with remembered MCP tools, per-thread workspace picker and Clear, the inspector Files tab for browsing and previewing workspace files with an `@` Mention action, and the thread header Export/Import actions for Markdown + JSON bundles).
- `ui-overhaul.cjs` / `src/assets/ui-overhaul.js`: runtime UI skin injected into the desktop bundle: glass and aurora surfaces, pointer spotlight, 3D tilt, ripple feedback, staggered timeline entrances, and light/dark theme tokens. Motion and interaction ideas come from 14 open-source references: affectui, Remotion skills, Motion, Lottie, Anime.js, Motion Canvas, Manim, Two.js, Konva, TweenJS, Lume, gifenc, Shifty and Ola. It uses local vanilla CSS and Canvas, with a `prefers-reduced-motion` path.
- `mcp-probe.cjs`: read-only Roblox Studio snapshots, port 49352. Sharing with a CLI is opt-in; snapshot data is framed as untrusted data in prompts. If `LUCI_BRIDGE_TOKEN` is set, `/snapshot` requires the same `x-luci-token` header as the agent bridge.
- `inference.ps1`: starts Qwen locally on port 49351 and manages the bridges. Optional bridge token is opt-in: set `LUCI_REQUIRE_BRIDGE_TOKEN=1` before launching and paste the generated token into the app's localStorage `lu.bridge.token`, or CLI chat and Studio snapshots will be rejected.
- `desktop.cjs`: patches the embedded UI in a specific existing desktop binary. On first run it extracts the unpatched frontend baseline from the exe into `backup/frontend.bak` and the original binary into `backup/LuciStudio.bak`; it refuses an already-patched baseline and rolls back on failure. Patching invalidates the exe signature. Not a native compiler.
- `skills/`: curated Roblox Studio skill library (30 SKILL.md skills, MIT packs; see `skills/README.md`). Agent mode loads this library's index, routing skill and active skill text into agent runs; text-only CLI chat and Qwen chat do not load skill files. Studio's built-in `rbx-*` skills are reachable through the connected Studio MCP server.
- `src/`: desktop entry page, generated JS/CSS and artwork.
- `index.html` / `build-site.cjs`: static overview page published by FreeMilk; `npm run build` writes it to `dist/`.
- `tests/`: unit tests runnable anywhere with Node 20+.
