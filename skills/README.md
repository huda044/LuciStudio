# Roblox Studio Skill Library

Curated 2026-12-22 from GitHub and the Roblox creator ecosystem. Selection
criteria: MIT license (safe to vendor), actively maintained in December 2026,
SKILL.md format usable by Claude Code, Codex, and Antigravity, and coverage
without installing several packs that contradict each other on the same topic.

## Vendored packs (30 skills)

| Pack | Skills | Source | License |
|---|---|---|---|
| EL4CTEO/roblox-skills | 23 domain skills: `roblox-luau`, `roblox-architecture`, `roblox-data-stores`, `roblox-networking`, `roblox-security`, `roblox-performance`, `roblox-ui`, `roblox-monetization`, `roblox-input`, `roblox-physics`, `roblox-npc-ai`, `roblox-characters-animation`, `roblox-audio`, `roblox-world-building`, `roblox-game-systems`, `roblox-teleport-matchmaking`, `roblox-text-chat`, `roblox-analytics-liveops`, `roblox-open-cloud`, `roblox-tooling`, `roblox-testing`, `roblox-code-review`, `roblox-studio-mcp` | https://github.com/EL4CTEO/roblox-skills @ fce4e12 (2026-12-20) | MIT, see `_provenance/LICENSE-EL4CTEO-roblox-skills.txt` |
| m4bwav/roblox-agent | 5 evergreen workflow skills: `roblox-agent-studio`, `roblox-agent-project`, `roblox-agent-checks`, `roblox-agent-cloud`, `roblox-agent-workflow` | https://github.com/m4bwav/roblox-agent @ 2b401a3 (2026-12-21) | MIT, see `_provenance/LICENSE-m4bwav-roblox-agent.txt` |
| Roblox/roblox-studio-agent-plugin | `roblox-get-started` (official) | https://github.com/Roblox/roblox-studio-agent-plugin @ 57d7204 | MIT, see `_provenance/LICENSE-Roblox-roblox-studio-agent-plugin.txt` |
| LuciStudio | `lucistudio-roblox` routing skill written for this repo | this repo | same as repo |

Start with `lucistudio-roblox/SKILL.md`; it routes to the narrowest skill and
states LuciStudio's read-only Studio rules.

## Also use Studio's built-in skills

Roblox Studio ships its own agent skills through its MCP server
(`list_roblox_skills` / `get_roblox_skill`, the `rbx-*` set: debugging,
profiling, scene analysis, unit tests, docs search). Enable Studio as MCP
server (Assistant > ... > Manage MCP Servers) and prefer those for live-Studio
questions; they update with Studio itself. Docs: https://create.roblox.com/docs/studio/mcp

## Using these skills with the original CLIs

LuciStudio's Agent mode loads this library automatically: the bridge adds the
library index, `lucistudio-roblox` routing skill and the full text of skills
active for the thread (chosen from the composer `/` picker or `/skill <name>`)
to the prompt, together with the project's `AGENTS.md` / `CLAUDE.md`. Text-only
CLI chat and Qwen chat do not load skill files. To use the same library with
standalone CLIs in your game project folder, copy or link the skills where that
CLI looks:

```powershell
# Claude Code (project-local)
mkdir .claude\skills -Force
Copy-Item -Recurse C:\path\to\LuciStudio\skills\roblox-* .claude\skills\
Copy-Item -Recurse C:\path\to\LuciStudio\skills\lucistudio-roblox .claude\skills\

# Codex / Antigravity: copy the same folders into the skills directory
# your CLI documents (e.g. .agents\skills\ for Codex-style loaders).
```

Connect Studio MCP once (official plugin or one manual entry, never two) and
verify with `list_roblox_studios` before any edit, per `roblox-agent-studio`.

## Evaluated but not vendored

- `nonlooped/roblox-suite` (MIT, 53 stars): good, but overlaps the EL4CTEO
  domain pack; installing both gives conflicting rules. Alternative if you
  prefer its structure: `npx skills add nonlooped/roblox-suite`.
- `SyphoDev-yt/roblox-ai-skills` (453 stars): license not clearly asserted on
  GitHub, so not copied here.
- `brockmartin/roblox-game-skill` (678 stars): no license file and not updated
  since March 2026, so not copied here.
- `tlipe/based-rbx-skills` (MPL-2.0, 3 skills, Dec 2026): promising API-safety
  focus; MPL terms make vendoring heavier than the MIT packs above.
- `TabooHarmony/roblox-brain` (MIT, 291 stars): large knowledge library
  (~10 MB); useful reference, too heavy to vendor wholesale.

## Updating

Re-clone the upstream repos, replace the skill folders, update the commit
hashes above, and keep the license files in `_provenance/`. Roblox ships
weekly; treat version claims inside skills as dated and re-check the official
docs (`create.roblox.com/docs`, agent-ready via `llms.txt`) for anything
load-bearing.
