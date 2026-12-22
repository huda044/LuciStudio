# Changelog: roblox-agent-checks

Every change to [SKILL.md](SKILL.md) and its companions, newest first, each with the reason. Reasons cite findings in [RESEARCH.md](RESEARCH.md) (`R-`), lessons in [LEARNINGS.md](LEARNINGS.md) (`L-`), and test runs in [TESTS.md](TESTS.md) (`T-`). State in `evergreen.json`. Protocol: MAINTENANCE.md.

Entry shape: `### C-YYYYMMDD-n · date · one-line summary`, then `because:` (IDs or "user request"), `files:` (file and section), and a sentence on what changed. Cite section headings, not line numbers.

### C-20261221-3 · 2026-12-21 · The fixture place runs on the current tools
- because: R-20261221-1, R-20261221-2 (their open question)
- files: ../../tests/fixtures/place/rokit.toml, ../../README.md (Verified on a real machine), RESEARCH.md
- Pins moved to rojo 7.8.1, StyLua 2.7.0, selene 0.33.0, luau-lsp 1.71.0 and lune 0.11.2. rbx_check.py is unchanged and still tells the clean place from the broken one, with luau-lsp's new default solver.

### C-20261221-2 · 2026-12-21 · The skill loads for type errors after a luau-lsp upgrade
- because: T-20261221-1
- files: SKILL.md (description), evals/evals.json (trigger-3, outcome-new-solver)
- Step 2 explains the new default solver, but the description did not mention upgrades and the skill stayed unloaded. One trigger phrase added.

### C-20261221-1 · 2026-12-21 · luau-lsp's new default solver; setup-rokit 0.2.2
- because: R-20261221-1, R-20261221-2
- files: SKILL.md (Step 2: what each check means), references/roblox-ci.yml
- Step 2 says what a luau-lsp upgrade to 1.71.0 does to the types check and how to keep the old solver. The CI template uses setup-rokit 0.2.2. rbx_check.py is unchanged.

### C-20261023-1 · 2026-10-23 · Link the playtest protocol
- because: owner request (book-learnings track 9); roblox-agent-workflow C-20261023-1
- files: SKILL.md
- The verification ladder's last rung now links the human playtest checklist in roblox-agent-workflow's game-design reference. No trigger or decision change, so the evals were not re-run.

### C-20261011-2 · 2026-10-11 · Learning: a clean type check does not prove engine writes work
- because: L-001
- files: LEARNINGS.md
- First real entry, from a terrain builder that type-checked but threw in Studio.

### C-20261010-2 · 2026-10-10 · A missing --defs file is a usage error
- because: the 0.1.1 wiki run (ai-docs/notes/2026-10-10-wiki-run, gap 1): `--defs missing.d.luau` skipped the types check and reported ok true with exit 0
- files: scripts/rbx_check.py (main), SKILL.md Step 1, tests/test_scripts.py
- A path the user named that does not exist now prints `{"ok": false, "error": "--defs file not found: ..."}` and exits 2.

### C-20261010-1 · 2026-10-10 · Created as an evergreen unit
- because: user request
- files: SKILL.md, RESEARCH.md, LEARNINGS.md, evergreen.json (skills: also TESTS.md and evals/evals.json)
- Initial version. Tier `moderate`, interval 30d. See R-20261010-1 for the research basis; the first test run, for a skill, is logged in TESTS.md.
