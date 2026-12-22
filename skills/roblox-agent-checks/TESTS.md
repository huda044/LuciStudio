# Tests: roblox-agent-checks

Test runs for [SKILL.md](SKILL.md). Cases live in `evals/evals.json`. A failure that taught something is a lesson in [LEARNINGS.md](LEARNINGS.md); a fix it caused is logged in [CHANGELOG.md](CHANGELOG.md) with `because: T-...`; research it triggered is in [RESEARCH.md](RESEARCH.md); counts and the failing list are in `evergreen.json` under `tests`. Rules: MAINTENANCE.md (testing section) and the plugin's `protocol/TESTING.md`.

A test passes on evidence (a tool call in the trace, a file, a marker, a log line), never on the transcript's claim that something was done.

Entry shape: `### T-YYYYMMDD-n · date · harness · env · passed/total`, then one line per failing case (`id · kind · class · what the evidence showed`), then `led to:` (L-, C-, R- ids or none). Newest first. Budget 150 lines; archive older runs to `TESTS-ARCHIVE.md`.

## Runs

### T-20261221-1 · 2026-12-21 · `evergreen.py worth --ab` (headless `claude -p`, fresh temp folder per run, Sonnet 5.5) and `trigger-probe` · Windows 11, Claude Code · 18/18 after the fix
- First run, old description: outcome-new-solver 3/3 with the skill installed, 2/3 without, but the skill never loaded (class undertrigger), so that difference is chance.
- After C-20261221-2: outcome-new-solver 3/3, the skill loaded in all three runs.
- Trigger probe with the new description: trigger-1, trigger-2 and trigger-3 fired 3/3 each; decoy-1 and decoy-2 fired 0/3.
- not covered: action-1 and outcome-1 were not re-run.
- caveat: the no-skill arm still loads the user-level instructions of the machine, so a baseline here is not perfectly clean.
- led to: C-20261221-2

### T-20261010-3 · 2026-10-10 · evergreen-tester subagents (one trigger case and one decoy, one run each) · Windows 11 dev machine, Claude Code · 2/2
- trigger-2 pass (after roblox-agent-project; see that skill's C-20261010-2), decoy-1 pass
- led to: none

### T-20261010-2 · 2026-10-10 · evergreen-tester subagents (action and outcome cases, one run each) · Windows 11 dev machine, Claude Code, no Roblox Studio installed · 2/2
- action-1 pass (skill invoked; ran rbx_check.py on tests/fixtures/place with --fetch-defs and --lune; summary pass 6 fail 0 skip 0 quoted)
- outcome-1 pass (a skip is not a pass; named --fetch-defs and --defs)
- One run per case, not the suite's three; trigger and decoy cases not run separately (both action cases invoked the skill first). No baseline without the skill yet, so `worth` stays UNPROVEN.
- led to: none

### T-20261010-1 · 2026-10-10 · not yet run · skill · 0/0
- Suite scaffolded; no run recorded. Write the cases in `evals/evals.json` (at least two trigger prompts, two decoys, one action case with evidence, one outcome case), run the baseline without the skill, then run with it (`evergreen-test`).
- led to: none
