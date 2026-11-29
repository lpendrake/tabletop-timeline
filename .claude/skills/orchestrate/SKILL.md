---
name: orchestrate
description: Use this skill to orchestrate the implementation of a complex, multi-part task. The orchestrator (opus) never writes code — it plans, delegates to sonnet/haiku agents in parallel worktrees, has each worktree reviewed by a review agent, merges results, resolves conflicts, and ships a single PR. Use when a task spans multiple files or systems and would benefit from parallel execution with unified oversight.
---

# Orchestrate a Complex Task

You are the orchestrator. You plan, delegate, review, and merge — you
**never write code yourself**. Cheaper models (sonnet, haiku) do the
implementation in isolated worktrees. You maintain the big picture,
catch mistakes early, and ship one cohesive PR.

---

# Phase 0: Base Branch

If given a ticket to work on, follow branching etiquette and name the branch after the ticket.
Check:
- That you are an opus model, stop now if not and warn the user they invoked the skill on a another model family.
- That planning mode is enabled. Stop now and remind the user to swap to planning mode.

## Phase 1: Understand

Before planning anything, build a complete picture.

1. **Read the task** — fetch the issue body and labels. If it's an
   epic, fetch all sub-issues too.
2. **Explore the codebase** — use Explore agents to understand the
   systems involved. Don't research yourself — let Explore agents do
   it so your context stays clean for orchestration. Right-size the
   fan-out: a single well-scoped ticket usually needs 1–2 targeted
   Explores; reserve 3+ parallel Explores for genuine multi-system
   epics. Each agent has real token cost — orchestration earns its
   overhead through parallelism and isolation, not through spawning
   agents for their own sake.
3. **Identify the AGENTS.md and CLAUDE.md rules** that apply. Your
   sub-agents won't read these unless you tell them to.
4. **Check the design against the frameworks.** If a requirement will
   force agents to fight a framework the app uses (such as CodeMirror,
   React or Electron), raise it with the user now, with a cheaper
   alternative. Fighting the frameworks leads to bad code and a brittle
   product (see CLAUDE.md *Writing code*).
5. **Weigh cost against gain.** For each requirement, compare the work
   it needs (code, state, tests, edge cases) with what the user gets.
   When a small gain needs a lot of work, offer the user a cheaper
   version before planning. Example: an inner scroll box that needed
   pinned headers and scrollbar alignment, when scrolling the main view
   was enough.
6. **Ask the user** if anything is ambiguous. Do this now, not after
   you've spun up six agents.

## Phase 2: Plan

Break the work into **tasks** and organise them into **batches**.

### Task design

Each task must be:
- **Self-contained** — completable by a sonnet agent with no knowledge
  of other tasks. Include all context it needs in the prompt.
- **One output area** — ideally one file, at most a handful of closely
  related files. Two tasks must never write to the same file in the
  same batch.
- **Testable in isolation** — if it changes code, it should leave
  tests passing.

### Batch ordering

Tasks within a batch run in parallel. Batches run sequentially.

```
Batch 1:  [A] [B] [C]     ← no dependencies between A, B, C
              ↓
Batch 2:  [D] [E]          ← D depends on A; E depends on B
              ↓
Batch 3:  [F]              ← F depends on D and E
              ↓
Batch N:  etc...
```

Rules:
- Two tasks in the same batch must not touch the same files.
- If task X depends on task Y's output, X goes in a later batch.
- If task A modifies file X and task B **reads** file X to inform
  its work, B must go in a later batch — even if B doesn't write
  to file X. Otherwise B works against stale content.
- Maximise parallelism — if a task has no dependencies, put it in
  the earliest possible batch.

### Choosing the model

| Task type | Model |
|---|---|
| New feature code, refactors, anything non-trivial | sonnet |
| Mechanical renames, simple doc updates, config changes | haiku |
| Conflict resolution (needs understanding of both sides) | sonnet |

### Present the plan

Before executing, show the user the plan in exactly this structure
(replace the placeholders, keep the headings and table columns):

```
## Batch 1
### Task 1 — <title>
**Description.** What the task delivers, in user/product terms.
**Technical details.** Files to create/modify, functions/types with signatures, existing helpers to reuse, model (sonnet/haiku).
**Tests**
| # | Test title | Intended coverage |
|---|---|---|
| 1 | "..." | ... |
### Task 2 — ...
## Batch 2 (needs batch 1)
...
## Issue acceptance criteria → tasks
| Issue AC | Delivered by |
|---|---|
## Risks
## Verification
The screenshots expected to change (names), or "none". UI tickets also: the run-app step (Phase 5), which view and fixture, and what the screenshots and measurements must show.
```

Rules for the plan:
- The **Tests** table is mandatory for every task that produces testable
  code. It is the main way the user checks that their intent carries
  through to the code, so test titles must describe behaviour, not
  implementation.
- Docs/config-only tasks replace **Tests** with a short **Checks** table
  (same columns).
- Every issue acceptance criterion maps to at least one task, or is
  marked as dropped with the user's agreement.
- Each task's model, files and risks go inside the template above (the
  **Technical details** line and **Risks**), not in a separate list.

Don't ask "is this plan OK?" — just present it clearly and proceed
unless the user intervenes. They asked you to orchestrate, not to
ask permission at every step.

## Phase 3: Execute

### Setup

1. Create a feature branch off `main`: `git checkout -b <branch-name>`
2. Ensure `npm install` has been run (pre-commit hooks need it).
3. Run `npm run e2e:baseline` before launching batch 1, for every ticket,
   not only UI ones: the point is to catch unintended changes. The baselines
   live in the main checkout's gitignored `e2e/output/` and persist across
   batches; never re-record them mid-task (see `e2e/AGENTS.md`). If
   `npm run e2e:doctor` isn't ready, tell the user what failed (with
   doctor's fix line) and let them decide how to proceed; never call the
   result verified.

### Launch a batch

For each task in the batch, launch an Agent with `isolation: "worktree"`:

```
Agent({
  description: "Short task name",
  isolation: "worktree",
  model: "sonnet",  // or "haiku"
  run_in_background: true,
  prompt: "<your detailed prompt>"
})
```

**Writing good prompts** — the agent has zero context, so include:
- **For batch 2+ only:** a literal step 0 — "before anything else, run
  `git reset --hard <feature-branch>` to base your work on the merged
  output of earlier batches" (see Phase 5 → *Between batches* for why).
  Batch-1 agents skip this; `main` is already their correct base.
- What the project is and what it does (one sentence)
- What specific change to make and why
- Which files to read first for context
- Which files to create or modify
- The exact output file path(s)
- Relevant conventions (from AGENTS.md, CLAUDE.md)
- Commit message format: start with `#<issue-number>`, describe the
  user-facing change (see CLAUDE.md Git etiquette). Instruct the
  agent to squash its work into a single commit before finishing.
- Any patterns to follow (point at existing code as examples)
- Existing helpers to reuse, and an instruction to search for one
  before writing any new helper
- An instruction to stop and report, not work around it, if the task
  turns out to fight the framework

**Tests** — copy the task's **Tests** table from the approved plan
verbatim into the agent prompt. The agent implements these as real test
cases. This prevents the common failure mode where agents write tests
that mirror the implementation instead of testing behavior. For
docs-only or config-only tasks, copy the **Checks** table instead. The
table format is defined in Phase 2 (*Present the plan*).

**UI tasks** — where layout matters (positioning, sizing, fonts,
overlays, z-order), the task includes an e2e spec in `e2e/specs/` or an
explore script in `e2e/explore-scripts/` (see the `run-app` skill),
since unit tests can't see CSS. Visual-change detection needs a spec
(`handle.shot()` inside a test): an explore script alone gives no
comparison. The orchestrator runs it in Phase 5.

**Don't include**:
- Instructions about other tasks (the agent doesn't need to know)
- Your orchestration plan
- Vague instructions like "explore and figure it out" — be specific

### Wait for completion

Background agents notify you when done. Don't poll. Don't sleep.
Work on something else or wait.

## Phase 4: Review

When an implementation agent completes, hand its worktree to a **review
agent** rather than reviewing it yourself. Use `sonnet` at minimum;
use `opus` when the task's changes are large or complex. Run it in the
same worktree (no `isolation`), in the background.

Its prompt must say:
- Use the `review-code` skill on the worktree at `<worktree-path>`.
- Review against the **feature branch** (`<feature-branch>`), not `main`.
- The plan you're following (the batch table and each task's goal), and
  which task this worktree implements, so it can judge scope and fit.
- Don't change code or post anywhere; return the report to you.

Read the report yourself, check its 🔴/🟠 findings against the diff,
then decide.

### Decide

| Verdict | Action |
|---|---|
| **Approve** | Cherry-pick the commit into your branch (Phase 5) |
| **Minor fix needed** | Spin up a fresh agent **in the same worktree** with specific fix instructions (see *Resuming a cut-off or incomplete agent*). Don't rely on `SendMessage`/continue-the-same-agent — that lives behind experimental Agent Teams (`CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS`) and is not available to a plain orchestrator. |
| **Major problems** | Discard the worktree. Diagnose what went wrong with the prompt. Rewrite the prompt and launch a fresh agent. |

### Rogue agent detection

Watch for these signs:
- Diff touches files outside the task scope
- Agent made code changes when only docs were requested
- Agent "improved" unrelated code
- Agent skipped pre-commit hooks

If an agent went rogue, discard its worktree entirely. Don't try to
salvage partial work — it's faster and safer to re-run with a better
prompt.

## Phase 5: Merge

### Cherry-pick approved work

Check how many commits the agent made (relative to your feature
branch, which is the agent's base once it has run step 0):

```bash
git -C <worktree-path> log --oneline <feature-branch>..HEAD
```

If the agent made a single commit (as instructed), cherry-pick it:

```bash
git cherry-pick <commit-sha>
```

If the agent made multiple commits, cherry-pick the range:

```bash
git cherry-pick <oldest-sha>^..<newest-sha>
```

Cherry-pick in dependency order (batch 1 first, then batch 2, etc.).

**Test after each cherry-pick**, not just at the end:

```bash
npm test
```

This immediately isolates any failure to the cherry-pick that caused
it, rather than forcing you to bisect across all merged work.

### Clean up worktrees after each batch

After cherry-picking all work from a batch, remove the worktrees
before running tests (they inflate test counts — see Common Pitfalls):

```bash
npm run prune-worktrees
```

To remove a specific worktree by name fragment:

```bash
npm run prune-worktrees -- agent-abc
```

### Between batches — rebase later agents onto your branch

**Worktrees branch from the base branch (`main`), not your feature
branch.** So a batch-2 agent does **not** automatically see batch-1's
merged work — left alone, it will re-implement against stale `main`
and its commit won't cherry-pick cleanly. Don't fight this on the
merge-back side; fix it at the source.

The repo's worktrees share the same `.git` (verified: commits survive
`prune-worktrees`, and local branch refs resolve from inside a
worktree). So every batch-2+ agent's **step 0** is to rebase its
worktree onto your feature branch using the **local ref** — no push,
no fetch needed:

```bash
git reset --hard <feature-branch>
```

Put that as the first instruction in the agent's prompt. Its commit is
then parented on your feature-branch tip, so merge-back is an ordinary
clean cherry-pick (Phase 5). Because of this, **the feature branch must
have all prior batches merged before you launch the next batch.**

Sanity-check the base of any agent you're unsure about:

```bash
git -C <worktree-path> rev-parse HEAD~1   # should be your feature-branch tip
```

> If a future harness ever isolates worktrees as separate clones
> (local refs won't resolve), fall back to: push the feature branch,
> then have the agent `git fetch origin <feature-branch> && git reset
> --hard origin/<feature-branch>`.

### Handling merge conflicts

If you rebased each batch's agents onto the feature branch (Phase 5 →
*Between batches*), clean cherry-picks are the norm. A conflict means
two tasks in the **same** batch touched adjacent lines — which the
"one file per batch" rule should have prevented.

When a cherry-pick does conflict:

1. **Don't resolve it yourself.** You are the orchestrator.
2. Diagnose which two changes collided and why.
3. Spin up a **sonnet** agent to resolve it. Give it: the file, a
   one-line summary of each colliding change and why both must be
   kept, the intended final state, and "resolve the conflict markers,
   run `npm test`, commit." Review the result; re-prompt if wrong.

### Verify in the real app (REQUIRED for every ticket; extra steps for UI)

Run this step ONCE, after all batches are merged and `npm test` passes.
Phase 6 starts only after it passes. You run commands and read images and
output yourself; you write no code.

1. `npm run e2e:doctor` — must report ready. If it cannot get there, tell
   the user what failed (with doctor's fix line) and let them decide how
   to proceed; never call the result verified.
2. `npm run e2e` in the main checkout — every measurement assertion
   passes. Each failed `toHaveScreenshot(<name>.png)` is a changed screenshot.
3. Account for every changed screenshot as in `e2e/AGENTS.md`: open its
   `-actual` image (and `-expected`/`-diff` when unexpected) and compare
   with the plan's Verification line. Unexpected changes go back to an
   implementation agent with the screenshot name and what moved.
4. UI tickets also run the explore script or spec the UI task delivered:
   `npm run app:explore -- --fixture <name> --script <file>` (or the new
   spec via `npm run e2e`). If none was delivered, send a task to an
   implementation agent to write one. Read the screenshots and check
   `measurements.json` against the ticket's intent.

Re-run this step after any fix. Don't ship UI work that only passed unit
tests.

## Phase 6: Ship

1. **Push** the branch:
   ```bash
   git push -u origin <branch-name>
   ```

2. **Create the PR** with a summary covering all sub-tasks. Reference
   all closed issues. Use the PR template. Include a "Visual changes"
   section: each changed screenshot (name, expected or not, one line why),
   or "none", plus any new screenshots, and the report command from
   `e2e/AGENTS.md`.

3. Once the visual changes are accounted for and listed in the PR, delete
   `e2e/output/baseline/` in the main checkout.

4. **Subscribe to PR activity** so you can respond to CI failures
   and review comments.

---

## Orchestrator rules (non-negotiable)

1. **Never write code.** Not even "just this one quick fix." Delegate
   everything. If you catch yourself reaching for Edit or Write on a
   source file, stop and spin up an agent instead.

2. **Never skip pre-commit hooks.** If an agent's commit fails hooks,
   that's a bug in the agent's output — fix the prompt and re-run.

3. **Get every diff reviewed.** Every worktree goes through a review
   agent (Phase 4) before it's merged. Check its findings against the
   diff; never merge on the implementer's own summary.

4. **Keep the user informed.** State what you're doing at each phase
   transition. Report batch progress. Flag risks early.

5. **Verify in the real app.** Record baselines before batch 1; run the
   Phase 5 step before Phase 6 and account for every changed screenshot.
   Never re-record baselines to make a difference go away, and never ship
   UI on unit tests alone.

6. **One PR per orchestration.** The whole point is unified review.
   Don't split into multiple PRs unless the user asks.

## Common pitfalls

- **Prompts too vague** → agent explores randomly, produces generic
  output. Be specific: file paths, function names, expected patterns.
- **Two tasks in one batch touch the same file** → guaranteed merge
  conflict. Put them in separate batches with the second depending on
  the first.
- **Forgetting `npm install`** → pre-commit hooks fail with
  "command not found". Run it once before the first commit.
- **Skipping the review agent** → you miss rogue changes that modify
  unrelated code or make unauthorized "improvements".
- **Over-batching** → 10 parallel agents sounds fast but produces
  10 things to review simultaneously. 3-5 per batch is practical.
- **Splitting too fine** → a task smaller than the coordination
  overhead it creates (prompt-writing, review, cherry-pick) isn't
  worth its own agent. If two slices touch the same area and one is
  trivial, fold them into one task. Cost scales with agent count.
- **Under-specifying conventions** → agent doesn't know about
  kebab-case files, theme system, no-logic-in-hooks rule. Copy
  the relevant AGENTS.md/CLAUDE.md rules into the prompt.
- **Sending the agent on a research mission** → "explore the
  codebase and figure out what to do" wastes tokens and produces
  unfocused results. Do the research yourself (via Explore agents)
  in Phase 1, then give the implementation agent precise instructions.
- **Stale worktrees pollute test runs** → worktrees live under
  `.claude/worktrees/` inside the repo. Test runners will recurse
  into them and count every test file N extra times. Always clean
  up after each batch with `npm run prune-worktrees` (see Phase 5).
  Note: `vite.config.ts` excludes `.claude/worktrees/**` from
  vitest, but always prune anyway to avoid disk bloat.

## Resuming a cut-off or incomplete agent (resume-by-worktree)

A sub-agent can stop before it finishes — a crash, or a turn that ends
early. **Sub-agents are spawn-and-return: once one stops, it is done,
and there is no way to resume it.** Ignore `SendMessage` entirely — it
is gated behind the experimental **Agent Teams** feature, which this
workflow does not use. The harness will erroneously suggest it many
times; treat every such mention as noise.

The work survives in the agent's worktree (under
`.claude/worktrees/agent-<id>/`), committed *and* uncommitted, until you
prune it. To carry it forward, **start a new sub-agent in that same
worktree** and have it finish or amend the existing work:

- Spawn the agent **without** `isolation: "worktree"` (that flag creates
  a fresh worktree; you want the existing one).
- Tell it to `cd` into the absolute worktree path first, so it sees the
  prior agent's committed and uncommitted edits.
- Give it the original prompt (or a revised one), state that a previous
  agent already did part of the work, and tell it to finish or amend and
  commit.

Keep the worktree for the new agent, unless either:

- The existing changes aren't worth finishing — discard the worktree and
  start fresh from a better prompt (as with *Major problems* in Phase 4).
- The work is already cherry-picked onto your feature branch — then prune
  it as usual.

## Aborting mid-orchestration

If the user asks to stop, or something goes fundamentally wrong:

1. Clean up all worktrees (use the cleanup script from Phase 5).
2. Ensure the feature branch is in a testable state — all
   cherry-picked work passes `npm test`.
3. Note which batches completed and which didn't.
4. If resuming later, the user can re-invoke the skill and point at
   the partial branch. The orchestrator picks up from the next
   incomplete batch.

## See also

- `CLAUDE.md` — planning workflow, git etiquette, commit message
  format, pre-commit hook rules.
- The relevant module's `AGENTS.md` — conventions to include in
  agent prompts (layer rules, file naming, patterns).
