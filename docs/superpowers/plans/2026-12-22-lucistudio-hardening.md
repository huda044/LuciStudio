# LuciStudio Hardening + Custom Endpoints + Roblox Skills Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the 2026-12-22 audit findings, keep the original Claude Code / Codex / Antigravity CLIs as the agent brain while allowing custom Anthropic-compatible / OpenAI-Responses-compatible / Gemini-compatible base URLs + API keys, and vendor a curated Roblox Studio skill library.

**Architecture:** Three independent domains edited in parallel: (A) `agent-bridge.cjs` endpoint normalization + `/probe` + robustness, (B) `cli-ui.cjs` + `mcp-probe.cjs` UX/safety, (C) `desktop.cjs` + `inference.ps1` reproducibility/rollback. Skills vendored under `skills/` with provenance; no native-shell changes.

**Tech Stack:** Node.js >=20 CommonJS, PowerShell, Tauri webview UI patch strings, SKILL.md packs (MIT).

## Global Constraints

- Original CLI executables only; no reimplementation of agent brains, no tool access added to CLI chat (text-only stays).
- API keys session-only, never persisted/logged; endpoint HTTPS or loopback only.
- No code execution of the desktop binary, inference engine, or Studio MCP during development on non-Windows; syntax + unit tests with mocks only.
- User instructions outrank skill text; do not commit or push without the owner's word.

## Tasks

- [ ] A1. agent-bridge: env guards, endpoint normalization per provider, `--check` without requiring all CLIs, already-aborted handling, process-tree kill, content-type charset, 413 handling, optional `LUCI_BRIDGE_TOKEN` header check, `/probe` models-endpoint validation, unit tests.
- [ ] B1. cli-ui: dirty-state indicator, health race cleanup, safe JSON parsing, Test endpoint button, prompt-injection framing for Studio context, protocol hints/presets.
- [ ] B2. mcp-probe: env guards, overall snapshot timeout, placeId as string, incomplete-count flag, unknown server-request handling, optional token check.
- [ ] C1. desktop.cjs: extract baseline from unpatched exe when `frontend.bak` missing, refuse already-patched baseline, unique `range()` anchors, existence asserts, rollback on failure, `--check-baseline`.
- [ ] C2. inference.ps1/.cmd: existence checks, strict null guards, both-bridge readiness, tree kill with timeout, per-launch bridge token env, execution-policy-safe launcher.
- [ ] D1. Vendor Roblox skills: EL4CTEO/roblox-skills (23, MIT), m4bwav/roblox-agent (5, MIT), Roblox/roblox-studio-agent-plugin `roblox-get-started` (MIT) into `skills/`, with licenses + catalog README + LuciStudio routing skill.
- [ ] E1. package.json (engines, scripts), README update, diff review, static verification, report with Windows verification steps.
