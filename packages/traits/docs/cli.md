---
title: CLI
description: Every traits command and flag, with its exit codes.
section: Reference
order: 1
---

# CLI

Run the CLI from anywhere in the repository with your package manager's runner,
such as `npx traits check`. `traits <command> --help` describes any command.
Settings that commands save, such as the allowance and the journal, live in the
main working tree's `traits.sqlite`, so every worktree of the repository shares
them. `traits --version` prints the installed version.

## traits check

Checks the integrity of all the traits, then checks files against traits, asking
the decision model in the project configuration whether each trait applies and
whether its assertion holds.

```sh
traits check
traits check --allowance 2.50
traits check --fix-violations --loop=3
traits check packages/core "docs/*.md" --trait std.traits/reuse-branded-domain-types.md
```

Paths narrow one run to some files, and `--trait` to some traits. Both take
paths or globs relative to the current directory, and a directory stands for
everything under it. They narrow what the project selects: a file that `include`
leaves out or `exclude` removes stays unchecked, so passing a list of changed
files is safe. Quote a glob to keep the shell from expanding it. Narrowed runs
read and fill the same saved decisions as full ones.

| Flag               | Meaning                                                                                                                                                          |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--trait path`     | Check only against these trait files. Repeat it to select more. Fails when one matches no trait file.                                                            |
| `--frozen`         | Fail before checking when a [shared trait](sharing.md) awaits review or cannot be read, or a ruling on one no longer applies. Use it in CI.                      |
| `--allowance usd`  | Save a weekly USD limit shared across worktrees, such as `2.50`. `0` blocks spending and `-1` removes the limit. Required on the first run unless it can prompt. |
| `--unpriced`       | Save how to handle missing prices: `block` (the default) stops further requests, `warn` counts only known costs.                                                 |
| `--dotenv file`    | The `.env` file to read the model's credentials from. A variable already set in the environment wins.                                                            |
| `--review`         | Review suspicions for false positives with read access. Cannot be combined with fix flags.                                                                       |
| `--fix-violations` | Fix source violations, dismiss false positives and verify the edits.                                                                                             |
| `--fix-uncertain`  | Clarify ambiguous trait wording and recheck, after any violation fixes.                                                                                          |
| `--loop[=passes]`  | Repeat the selected fixes, without a limit or for up to the given number of passes. Needs a fix flag.                                                            |
| `--verbose`        | Show all assessed segments and scores.                                                                                                                           |

`--dotenv` looks for the file from the current directory, then the workspace
root, then the root of the repository's main worktree. Without it, Traits reads
`.env` when there is one. With `--fix-uncertain`, validated refinements and
their reasons are recorded in [the journal](cli.md#traits-journal) when it is
on. A loop stops early when a pass leaves the check result unchanged.

| Exit code | Meaning                                                                                                                                                                                                                   |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0`       | No suspicions.                                                                                                                                                                                                            |
| `1`       | A suspicion was found, or traits contradict each other and were not checked.                                                                                                                                              |
| `2`       | Something could not be assessed, the allowance ran out, or the agent failed.                                                                                                                                              |
| `3`       | The setup has to be fixed: invalid configuration or state, traits that fail the integrity check, unreviewed shared traits with `--frozen`, or credentials, credits or a model the provider rejects. The message says how. |

Conflicting flags, such as `--review` with a fix flag or `--loop` without one,
also exit with `3`.

## traits tensions

Finds traits that duplicate, contradict or overlap one another. Traits asks the
decision model how each pair of traits relates and saves every answer, so a
later run asks only about traits changed since. See [Tensions](tensions.md).

| Flag                                    | Meaning                                                               |
| --------------------------------------- | --------------------------------------------------------------------- |
| `--resolve`                             | Have the agent resolve tensions by revising traits, then check again. |
| `--verbose`                             | Show saved tension dismissals and their reasons.                      |
| `--allowance`, `--unpriced`, `--dotenv` | As for `traits check`.                                                |

Exits with `1` when tensions remain, `2` when some pairs could not be compared
or resolution failed, and `3` when the setup has to be fixed.

## traits inheritance

Traits in places Git does not list for the project, such as submodules and
`node_modules`, are checked against only once enabled. See
[sharing traits](sharing.md).

```sh
traits inheritance review node_modules/some-library   # the first time
traits inheritance review                             # after an upgrade
traits inheritance status
traits inheritance disable std.traits/tabs.md         # change one ruling
traits inheritance enable std.traits/tabs.md
traits inheritance verify                             # in a pre-commit hook
```

`review` goes through the traits without a ruling, one at a time. For each it
shows the definition, the traits already checked against that it duplicates,
contradicts or overlaps, and the files it would flag, then asks whether to
enable it, disable it or skip it. A trait that duplicates another, or that has a
prelude, is checked against only after you enable it, so a prelude never has an
agent act on a definition you have not approved. Each ruling is saved in
`traits.json` with the digest of the definition it was given on. Comparing and
checking a trait count against the [allowance](allowance.md). Suspicions against
an enabled trait do not stop the review, which names those traits when it ends.

| Flag                        | Meaning                                                                                                    |
| --------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `--unattended`              | Give the recommended ruling without asking: disable duplicates, enable the rest. Stops at a contradiction. |
| `--fix-violations`          | After a trait is enabled, have the agent fix what it flags, dismiss false positives and verify the edits.  |
| `--allowance`, `--unpriced` | As for [`traits check`](#traits-check).                                                                    |
| `--dotenv file`             | The `.env` file to read the model's credentials from.                                                      |

`review` ends by saying how many traits it reviewed and how many are left. It
exits with `1` when a trait needs attention: a contradiction in an unattended
review or checks that could not be finished, which stop it, or suspicions that
remain once it is through. Stopping or skipping by choice exits with `0`, and
`3` means the setup has to be fixed. `status` lists the enabled, disabled,
pending, unreadable and removed traits without calling the model or changing
`traits.json`. `review` drops the rulings on removed traits, which
`traits check` only warns about. Both take a directory to look in, which is
needed only the first time traits are taken from a place: after that the
submodule or package of every reviewed trait is looked in.

`enable` and `disable` give a ruling on one trait file, whatever ruling it had,
on the definition the file holds now. They compare and check nothing first, so
use `review` to see what a trait duplicates and flags before ruling on it.

`verify` is for a pre-commit hook. It exits with `3` when the rulings staged in
`traits.json` changed for a submodule whose current state a fresh clone would
not get: uncommitted changes, a commit that is not staged, or one that was not
pushed. It calls neither the model nor the network. See
[committing rulings on a submodule's traits](sharing.md#committing-rulings-on-a-submodules-traits).

## traits list

Shows trait files or check targets as a tree.

```sh
traits list traits   # the trait files that apply, then those disable turns off
traits list files    # the files that are checked
```

## traits baseline

Records every file a check would assess as passing every trait that applies to
it, without asking the decision model. Use it to start using Traits in a
codebase you trust, so that checks cover only what changes afterwards. A
baseline pass holds for one version of a file, one version of a trait's criteria
and the configured decision model. See
[saved decisions](local-database.md#taking-the-existing-codebase-as-the-baseline).

## traits pull

Downloads the newest decisions the [GitHub Action](github-action.md) saved for
this repository and adds them to `traits.sqlite`, so a local check reuses them.
Decisions already saved locally are kept, with their dismissals. Needs the
GitHub CLI, `gh`, signed in with access to the repository.

| Flag              | Meaning                                                                               |
| ----------------- | ------------------------------------------------------------------------------------- |
| `--cache-key key` | The namespace the action saved the decisions under, its `cache-key` input. `default`. |

## traits prune

Deletes every saved assessment and trait comparison that the current checkout
would not reuse: those of files no longer checked, of other decision models, of
earlier versions of files and of criteria no trait holds now. `--dry-run` prints
what would be deleted without deleting anything. See
[saved decisions](local-database.md#pruning-saved-assessments).

## traits allowance

```sh
traits allowance status                  # the weekly limit and the last seven days' use, as JSON
traits allowance set --usd 5             # replace the weekly limit
traits allowance set --unpriced warn     # change the missing-price policy
traits allowance clear-unpriced          # acknowledge current missing prices once
```

`set` takes `--usd`, `--unpriced` or both. See [the allowance](allowance.md).

## traits journal

```sh
traits journal enable    # start recording trait changes in traits.journal
traits journal status    # say whether they are recorded
traits journal disable   # stop, and delete traits.journal
```

The journal is experimental: every `traits journal` command warns that it may
change or be removed in any release. `disable` asks for confirmation when
`traits.journal` exists. Pass `--yes` where there is no prompt to answer.

## traits telemetry

```sh
traits telemetry status
traits telemetry disable
traits telemetry enable
```

Telemetry stays off while `DO_NOT_TRACK` is set. This command works outside a
repository. See [telemetry](telemetry.md).

## traits mcp

Runs the Traits MCP server over standard input and output. Your agent's harness
starts it; see [install](install.md#the-command). `--dotenv` works as for
`traits check`.

The environment variables Traits reads are listed under
[environment](environment.md).
