---
title: GitHub Action
description: Check traits in CI, paying only for what changed.
section: Running Traits
order: 2
---

# GitHub Action

The action checks a repository against its traits in GitHub Actions. Runs share
their decisions, so a run only pays the decision model for files and traits that
changed since an earlier run.

## Set it up

1. Commit `traits.json` and your trait files.
2. Add an `OPENROUTER_API_KEY` Actions secret to the repository. For another
   provider, pass its [credentials](configuration.md#models) through the step's
   `env` instead.
3. Save this workflow as `.github/workflows/traits.yml`. Replace `<commit-sha>`
   with the full SHA of the commit tagged for a
   [Traits release](https://github.com/crosshatch/traits/releases), 0.7.0 or
   later. The action runs the published package of that release, so a commit
   between releases can differ from the package it runs.

```yaml
name: Traits
on: workflow_dispatch
jobs:
  check:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      actions: read
    concurrency:
      group: traits
      queue: max
    steps:
      - uses: actions/checkout@v4
        with:
          persist-credentials: false
      - uses: crosshatch/traits@<commit-sha>
        with:
          allowance: "2.50"
          openrouter-api-key: ${{ secrets.OPENROUTER_API_KEY }}
```

The action installs its own CLI. Your repository does not need a Node project.
Only run with secrets on trusted code, since a project can configure agent
commands.

### What the workflow settings do

| Setting                        | Why it is there                                                                      |
| ------------------------------ | ------------------------------------------------------------------------------------ |
| `actions: read`                | Lets the run find and download the decisions an earlier run saved.                   |
| `concurrency` with one `group` | Makes runs take turns, so two runs never save over each other's decisions.           |
| `queue: max`                   | Keeps up to 100 waiting runs in order. Without it a newer run cancels a waiting one. |
| `persist-credentials: false`   | Keeps the checkout token away from the check, which never pushes.                    |

A narrower group, such as `traits-${{ github.ref }}`, lets branches run side by
side. Runs that overlap then each save a copy without the other's new decisions,
and the later copy wins.

### Inputs

| Input                | Default            | Meaning                                                                                                   |
| -------------------- | ------------------ | --------------------------------------------------------------------------------------------------------- |
| `allowance`          | required           | Decision model spending limit in USD for one run, or `-1` for no limit. In-flight requests can exceed it. |
| `openrouter-api-key` | none               | OpenRouter credential for the decision model. The agent process inherits it.                              |
| `review`             | `false`            | Ask the agent to review suspicions and dismiss false positives. It runs with its read arguments.          |
| `frozen`             | `true`             | Fail before checking when an [acquired trait](sharing.md) awaits review or cannot be read. `false` warns. |
| `baseline`           | `false`            | Take the codebase as it stands as the baseline, passing every trait, in place of checking. Needs `cache`. |
| `agent`              | none               | The agent preset for this run, such as `opencode`, in place of `agent` in `traits.json`.                  |
| `agent-args`         | none               | Extra arguments for that preset, one per line. Applies only with `agent`.                                 |
| `agent-timeout`      | none               | Maximum duration of one agent invocation, such as `15 minutes`. Applies only with `agent`.                |
| `cache`              | `true`             | Restore and save decisions as a workflow artifact.                                                        |
| `cache-key`          | `default`          | Namespace for saved decisions. Change it to start fresh.                                                  |
| `from-source`        | `false`            | Run the CLI from the action's own revision, for developing Traits.                                        |
| `github-token`       | the workflow token | Token that finds and downloads saved decisions.                                                           |

The `state-restored` output is `true` when the run restored saved decisions.

### Acquired traits

A project that [acquires traits](sharing.md) from a submodule has to fetch it,
since `actions/checkout` leaves submodules out unless asked. Fetch all of them
with `submodules: true` on the checkout step, or only the one that holds traits:

```yaml
- uses: actions/checkout@v4
  with:
    persist-credentials: false
- run: git submodule update --init --depth 1 shared
```

A submodule in a private repository needs credentials the workflow token does
not have, such as a deploy key, and a submodule given as an SSH URL needs to be
fetched over HTTPS or with a key. Traits published in a package need the package
installed before the action runs.

The action runs the check with `--frozen`. An acquired trait that awaits review
or cannot be read, or a ruling in `traits-lock.json` that no longer applies,
fails the run before anything is checked, with a message naming the traits. This
is what keeps a missing submodule from passing quietly with fewer traits. Set
`frozen: "false"` to leave such traits out with a warning. A frozen check looks
only in the places `traits-lock.json` has rulings for, so a newly added
submodule is not noticed until its traits have been reviewed once.

## What one run does

1. **Install.** The action sets up Node and installs the published Traits CLI of
   the release it is pinned to.
2. **Find.** It lists the repository's artifacts named
   `traits-decisions-<cache-key>` and takes the newest one that has not expired
   and was uploaded by a run of the repository itself. Artifacts from runs of
   forks are never used.
3. **Restore.** It downloads that artifact, a `traits.sqlite` holding models,
   assessments and segments. A failed lookup or download only warns, and the run
   continues without saved decisions.
4. **Check.** It runs `traits check --frozen` with a database of its own outside
   the checkout. That database starts with the restored decisions, or with those
   of a `traits.sqlite` in the checkout when there is one. Unchanged files and
   traits reuse their decisions, including suspicions and dismissals. Anything
   else goes to the decision model, within the run's allowance.
5. **Review.** With `review: "true"`, [the reviewer](#the-reviewer) reads each
   suspicion and dismisses the ones it judges false.
6. **Save.** The action copies models, assessments and segments into a fresh
   `traits.sqlite` and uploads it as the artifact when it holds assessments and
   differs from the restored copy. This happens even when the check reports
   suspicions or finishes incomplete.
7. **Exit.** The step fails when the check reports suspicions or cannot run. The
   action restores the workspace configuration, removes the database it created
   and never commits changes.

## How decisions carry across runs

| Run                                 | Restores        | Pays for                      | Saves            |
| ----------------------------------- | --------------- | ----------------------------- | ---------------- |
| First run                           | nothing         | every file and trait          | a first snapshot |
| Later run, nothing changed          | newest snapshot | nothing                       | nothing          |
| Later run, some files changed       | newest snapshot | the changed files             | a new snapshot   |
| Later run, a trait or model changed | newest snapshot | every file the change affects | a new snapshot   |

A decision is reused only for the same file content, the same trait criteria
(subject, assertion, purpose and body) and the same decision model. Incomplete
checks and traits with preludes run again every time.

Each snapshot is a whole copy, and a run always restores the newest one whatever
branch or pull request uploaded it. Older snapshots stay until GitHub's
[artifact retention](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/remove-workflow-artifacts)
removes them, 90 days by default. When every snapshot has expired the next run
starts from nothing.

A run with `baseline: "true"` checks nothing. It saves a snapshot in which every
file passes every trait as both stand, so later runs check only what has changed
since. The baseline lives only in the snapshot: once every snapshot has expired,
the next run checks the whole codebase again unless you take a baseline again
first.

A snapshot is the decision part of [the local database](local-database.md), so a
run in CI and a check on a laptop read decisions in the same form.

To reuse the newest snapshot on your own machine, run `traits pull`. See
[Pulling decisions from the GitHub Action](local-database.md#pulling-decisions-from-the-github-action).

Nothing travels the other way. Only runs of the action add to the snapshot, so
it holds decisions made in CI and none made on a developer's machine, which the
repository has no way to verify. See
[why local decisions are not shared](local-database.md#why-local-decisions-are-not-shared).

## The reviewer

The decision model flags more than it should, so a check can report suspicions
that are not real. The reviewer is an agent that reads the source and decides
which reported suspicions are false positives. It is off unless you set
`review: "true"`.

### Choosing the agent

The reviewer is whatever [agent](configuration.md#agent) the run is configured
with. The action knows nothing about any particular one, so your workflow does
three things:

1. **Install it** in a step before the action.
2. **Name it.** Leave the `agent` input out to use the `agent` setting in
   `traits.json`, or set it to a preset name to use a different agent in CI than
   locally. A custom command can only come from `traits.json`.
3. **Configure it its own way.** The model comes from the agent's own
   configuration, or from `agent-args`, which Traits passes through untouched.
   Credentials and any stricter permissions go in the job's `env`.

```yaml
env:
  OPENCODE_CONFIG_CONTENT: '{"permission":{"*":"deny","read":"allow","glob":"allow","grep":"allow"}}'
steps:
  - uses: actions/checkout@v4
    with:
      persist-credentials: false
  - run: |
      npm install --prefix "$RUNNER_TEMP/opencode" @opencode/cli
      echo "$RUNNER_TEMP/opencode/node_modules/.bin" >> "$GITHUB_PATH"
  - uses: crosshatch/traits@<commit-sha>
    with:
      allowance: "2.50"
      openrouter-api-key: ${{ secrets.OPENROUTER_API_KEY }}
      review: "true"
      agent: opencode
      agent-args: |
        --model
        openrouter/<model>
      agent-timeout: 15 minutes
```

Set `agent-timeout`. When it passes, the run fails but still saves its
decisions. A reviewer with no limit can hold the job until GitHub cancels it,
which saves nothing.

### What it does

1. Traits runs the agent that `traits.json` configures, or the one the `agent`
   input names. The action installs no agent and sets no model: see
   [Choosing the agent](#choosing-the-agent).
2. After the check, every dismissible suspicion goes to the reviewer in one
   prompt, with the trait's guidance and the location of each finding.
3. The reviewer runs read-only. It opens the cited files and traits, then writes
   a summary with one line for each finding: a false positive with its evidence,
   a fix it thinks is needed, or a case it is unsure about.
4. Traits prints that summary in the log and passes it to the decision model,
   which picks out the line that dismisses each finding. A finding is dismissed
   only when its line starts with that finding's ID, gives a false-positive
   verdict and states concrete evidence. Anything else stays a suspicion.
5. The dismissals are saved in the snapshot with the reviewer's evidence.

### What to expect

- **Time.** One review of about 60 suspicions takes around five minutes. When
  `agent-timeout` passes, Traits stops the reviewer and the run fails with no
  dismissals saved.
- **Cost.** The reviewer's model usage is billed by the agent's own provider and
  is not counted against `allowance`. Picking out the dismissals is, and costs a
  few cents.
- **The log.** Between `Agent (<name>) started` and `Agent finished`, each line
  starting with `│` is the reviewer's own output, such as the files it reads and
  the searches it runs. The summary follows, then the report with dismissed
  findings marked, and a line such as
  `Reported: 57 · Dismissed: 43 · Remaining: 14`.
- **Later runs.** A dismissal holds until its file or its trait's criteria
  change. Only dismissals are saved, so the reviewer sees every suspicion it
  kept again on the next review run, along with new ones.
- **Consistency.** The reviewer can judge the same finding differently from one
  run to the next. A finding it keeps today may be dismissed on a later run, and
  once dismissed it stays dismissed.
- **Exit status.** The step still fails while any suspicion remains after the
  review.

### When it keeps a suspicion

Read its reason in the summary, then do one of these:

- Fix the code when the reason is right.
- Reword the trait when the reason shows the trait is unclear. Changing a
  trait's criteria makes the reviewer look again at everything dismissed under
  it.
- Run again with `review: "true"` when the reason is wrong.

## Getting to a passing check

A run starts with no dismissals, because the ones made on a developer's machine
live in that machine's `traits.sqlite`. Findings dismissed locally as false
positives are therefore reported again in CI. To settle them:

- Fix the suspicions that are real.
- Run once with `review: "true"` so the reviewer dismisses false positives. The
  dismissals are saved with the snapshot, and later runs reuse them until the
  file or the trait's criteria change.
- Reword or remove a trait that keeps producing false positives.

## Limits

- **Forks.** Runs of forks usually have no secrets and cannot restore, so they
  start from the checkout.
- **Privacy.** Anyone who can read the repository's workflow runs can download
  the snapshot, which contains file paths and dismissal explanations. Set
  `cache: "false"` to keep them out of artifacts.
- **Agents.** The runner has no agent unless your workflow installs one, so
  review and traits with preludes cannot run without it.
- **Serialization is opt-in.** The action cannot set `concurrency` for you. A
  workflow without the block lets overlapping runs drop each other's decisions.
