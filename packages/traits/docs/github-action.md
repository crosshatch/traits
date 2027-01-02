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
2. Add the [credentials](configuration.md#models) of your decision model's
   provider as Actions secrets, such as `OPENROUTER_API_KEY`. The action has no
   input for them: set them in the `env` of the step or the job, under the names
   the provider reads, and the CLI and the agent inherit them.
3. Save this workflow as `.github/workflows/traits.yml`.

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
      - uses: crosshatch/traits@v0
        env:
          OPENROUTER_API_KEY: ${{ secrets.OPENROUTER_API_KEY }}
```

Your repository does not need a Node project: without one the action installs
the CLI itself. See [which version runs](#which-version-runs). Only run with
secrets on trusted code, since a project can configure agent commands and choose
the CLI that runs.

### Which version runs

The [action](https://github.com/crosshatch/traits/blob/main/action.yml) is a
thin wrapper. The checking, the reviewing and the saving of decisions are all
done by the Traits CLI, so CI behaves like the version you run locally. The
action picks the CLI in this order:

1. The `version` input, when set: an npm version or tag such as `0.7.0`, or a
   package URL.
2. The CLI the repository has installed, when `node_modules/.bin/traits` exists
   at the repository root. Install your dependencies in an earlier step.
3. The release the action's own revision belongs to.

Each release is tagged `v<version>`, and the major tag, such as `v0`, moves to
the newest release of that major. Pin the action to a full commit SHA instead
when your workflow must not change without a commit of your own.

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

| Input          | Default            | Meaning                                                                                                   |
| -------------- | ------------------ | --------------------------------------------------------------------------------------------------------- |
| `version`      | see above          | The Traits CLI to run. See [which version runs](#which-version-runs).                                     |
| `review`       | `false`            | Ask the agent to review suspicions and dismiss false positives. It runs with its read arguments.          |
| `frozen`       | `true`             | Fail before checking when an [acquired trait](sharing.md) awaits review or cannot be read. `false` warns. |
| `baseline`     | `false`            | Take the codebase as it stands as the baseline, passing every trait, in place of checking. Needs `cache`. |
| `cache`        | `true`             | Restore and save decisions as a workflow artifact.                                                        |
| `cache-key`    | `default`          | Namespace for saved decisions. Change it to start fresh.                                                  |
| `github-token` | the workflow token | Token that finds and downloads saved decisions.                                                           |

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
`frozen: "false"` to leave such traits out with a warning.

## What one run does

1. **Restore.** The action downloads the newest decisions an earlier run of the
   repository itself saved, into a database of the run's own. Artifacts from
   runs of forks are never used. A failed download only warns, and the run
   continues without saved decisions.
2. **Check.** It runs `traits check --frozen`. Unchanged files and traits reuse
   their decisions, including suspicions and dismissals. Anything else goes to
   the decision model.
3. **Review.** With `review: "true"`, [the reviewer](#the-reviewer) reads each
   suspicion and dismisses the ones it judges false.
4. **Save.** When the run added or changed any decisions, the action uploads
   them as a workflow artifact, even when the check reports suspicions or
   finishes incomplete.
5. **Exit.** The step fails when the check reports suspicions or cannot run. The
   action writes nothing in the checkout and never commits changes.

## How decisions carry across runs

| Run                                 | Restores        | Pays for                      | Saves            |
| ----------------------------------- | --------------- | ----------------------------- | ---------------- |
| First run                           | nothing         | every file and trait          | a first snapshot |
| Later run, nothing changed          | newest snapshot | nothing                       | nothing          |
| Later run, some files changed       | newest snapshot | the changed segments          | a new snapshot   |
| Later run, a trait or model changed | newest snapshot | every file the change affects | a new snapshot   |

A decision is reused only for the same file path and segment text, the same
trait criteria and the same decision model. Incomplete checks run again every
time.

A run always restores the newest snapshot, whatever branch or pull request
uploaded it. Snapshots stay until GitHub's
[artifact retention](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/remove-workflow-artifacts)
removes them, 90 days by default. When every snapshot has expired the next run
starts from nothing.

A run with `baseline: "true"` checks nothing. It saves a snapshot in which every
file passes every trait as both stand, so later runs check only what has changed
since. The baseline lives only in the snapshot, so take it again if every
snapshot expires.

To reuse the newest snapshot on your own machine, run
[`traits pull`](local-database.md#pulling-decisions-from-the-github-action).
Nothing travels the other way; see
[why local decisions are not shared](local-database.md#why-local-decisions-are-not-shared).

## The reviewer

The decision model flags more than it should, so a check can report suspicions
that are not real. The reviewer is an agent that reads the source and decides
which reported suspicions are false positives. It is off unless you set
`review: "true"`.

### Choosing the agent

The reviewer is the [agent](configuration.md#agent) that `traits.json`
configures, with its arguments and time limit. The action knows nothing about
any particular one and has no inputs for it, so CI and a local
`traits check --review` run the same agent the same way. Your workflow does two
things:

1. **Install it** in a step before the action.
2. **Give it what it needs.** Credentials and any stricter permissions go in the
   job's `env`. The model comes from the agent's own configuration, or from the
   `args` of the `agent` setting, which Traits passes through untouched.

```json
{
  "agent": {
    "preset": "opencode",
    "args": ["--model", "openrouter/<model>"],
    "timeout": "15 minutes"
  }
}
```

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
  - uses: crosshatch/traits@v0
    env:
      OPENROUTER_API_KEY: ${{ secrets.OPENROUTER_API_KEY }}
    with:
      review: "true"
```

Set a `timeout`. When it passes, the run fails with no dismissals saved, but
still saves its decisions. A reviewer with no limit can hold the job until
GitHub cancels it, which saves nothing.

### What to expect

The reviewer runs read-only. It opens the cited files and traits and writes a
summary with one line for each finding, which Traits prints in the log. A
finding is dismissed only when its line gives a false-positive verdict with
concrete evidence; see
[how Traits reads the agent's dismissals](fixing.md#how-traits-reads-the-agents-dismissals).

- **Time.** One review of about 60 suspicions takes around five minutes.
- **Cost.** The reviewer's model usage is billed by the agent's own provider.
  Picking out the dismissals asks the decision model, and costs a few cents.
- **Later runs.** A dismissal holds until its segment, file path or trait's
  criteria change. Only dismissals are saved, so the reviewer sees every
  suspicion it kept again on the next review run, along with new ones.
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
  segment, file path or trait criteria change.
- Reword or remove a trait that keeps producing false positives.

## Limits

- **Forks.** Runs of forks usually have no secrets and cannot restore, so they
  start from the checkout.
- **Privacy.** Anyone who can read the repository's workflow runs can download
  the snapshot, which contains file paths and dismissal explanations. Set
  `cache: "false"` to keep them out of artifacts.
- **Restoring.** Saved decisions are restored with the GitHub CLI, `gh`, which
  GitHub's own runners have. A self-hosted runner without it starts every run
  from nothing.
- **Serialization is opt-in.** The action cannot set `concurrency` for you. A
  workflow without the block lets overlapping runs drop each other's decisions.
