---
title: CLI
description: Every traits command and flag, with its exit codes.
section: Reference
order: 1
---

# CLI

Run the CLI from anywhere in the repository with your package manager's runner,
such as `npx traits check`. `traits <command> --help` describes any command.
Settings that commands save, such as the allowance, live in the main working
tree's `traits.sqlite`, so every worktree of the repository shares them.
`traits --version` prints the installed version.

No command edits code or trait files. The CLI checks, reports and records
rulings. Fixing findings, sharpening traits and resolving tensions is the work
of your own agent, connected to the [Traits MCP server](mcp.md); see
[who does what](introduction.md#who-does-what).

## traits check

Checks the integrity of all the traits, then checks files against traits, asking
the decision model in the project configuration whether each trait applies and
whether its assertion holds.

```sh
traits check
traits check --allowance 2.50
traits check --review
traits check packages/core "docs/*.md" --trait std.traits/reuse-branded-domain-types.md
```

Paths narrow one run to some files, and `--trait` to some traits. Both take
paths or globs relative to the current directory, and a directory stands for
everything under it. They narrow what the project selects: a file that `include`
leaves out or `exclude` removes stays unchecked, so passing a list of changed
files is safe. Quote a glob to keep the shell from expanding it. Narrowed runs
read and fill the same saved decisions as full ones.

| Flag                   | Meaning                                                                                                                                                          |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--trait path`         | Check only against these trait files. Repeat it to select more. Fails when one matches no trait file.                                                            |
| `--frozen`             | Fail before checking when an [acquired trait](sharing.md) awaits review or cannot be read, or a ruling on one no longer applies. Use it in CI.                   |
| `--allowance usd`      | Save a weekly USD limit shared across worktrees, such as `2.50`. `0` blocks spending and `-1` removes the limit. Required on the first run unless it can prompt. |
| `--dotenv file`        | The `.env` file to read the model's credentials from. A variable already set in the environment wins.                                                            |
| `--review`             | Have the agent review suspicions for false positives and dismiss the ones it confirms. It edits no files.                                                        |
| `--snapshot directory` | Save the decisions, without the allowance or spending, as a `traits.sqlite` in this directory when the run adds or changes any.                                  |
| `--verbose`            | Show all assessed segments and scores.                                                                                                                           |

`--snapshot` is how the [GitHub Action](github-action.md) carries decisions from
one run to the next: it uploads the file a run leaves there. Decisions are saved
even when the check reports suspicions or finishes incomplete.

`--dotenv` looks for the file from the current directory, then the workspace
root, then the root of the repository's main worktree. Without it, Traits reads
`.env` when there is one.

The command never edits code or traits. To have findings fixed, ask an agent
connected to the [Traits MCP server](mcp.md); see
[settling findings](fixing.md).

| Exit code | Meaning                                                                                                                                                                                                                     |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0`       | No suspicions.                                                                                                                                                                                                              |
| `1`       | A suspicion was found, or traits contradict each other and were not checked.                                                                                                                                                |
| `2`       | Something could not be assessed, the allowance ran out, or the agent failed.                                                                                                                                                |
| `3`       | The setup has to be fixed: invalid configuration or state, traits that fail the integrity check, unreviewed acquired traits with `--frozen`, or credentials, credits or a model the provider rejects. The message says how. |

## traits tensions

Finds traits that duplicate, contradict or overlap one another. Traits asks the
decision model how each pair of traits relates and saves every answer, so a
later run asks only about traits changed since. See [Tensions](tensions.md).

| Flag                      | Meaning                                          |
| ------------------------- | ------------------------------------------------ |
| `--verbose`               | Show saved tension dismissals and their reasons. |
| `--allowance`, `--dotenv` | As for `traits check`.                           |

Exits with `1` when tensions remain, `2` when some pairs could not be compared,
and `3` when the setup has to be fixed. The command only reports: an agent
connected to the Traits MCP server resolves tensions with your approval.

## traits acquired

Traits in places Git does not list for the project, such as submodules and
`node_modules`, are checked against only once enabled. See
[sharing traits](sharing.md).

```sh
traits acquired status
traits acquired status node_modules/some-library   # a place with no rulings yet
traits acquired disable std.traits/tabs.md         # change one ruling
traits acquired enable std.traits/tabs.md
traits acquired verify                             # in a pre-commit hook
```

The CLI lists rulings and changes one at a time. Reviewing the traits that have
no ruling is done with your agent, through the [`acquire`](mcp-tools.md#acquire)
tool: it shows what each trait duplicates and flags, asks you for a ruling, and
fixes what an enabled trait flags.

`status` lists the enabled, disabled, pending, unreadable and removed traits
without calling the model or changing `traits-lock.json`. It takes a directory
to look in, which is needed only for a place no ruling has been given in yet:
the submodule or package of every trait with a ruling is always looked in.

`enable` and `disable` give a ruling on one trait file, whatever ruling it had,
on the definition the file holds now, and save it in `traits-lock.json` with the
digest of that definition. They compare and check nothing first.

`verify` is for a pre-commit hook. It exits with `3` when the rulings staged in
`traits-lock.json` changed for a submodule whose current state a fresh clone
would not get: uncommitted changes, a commit that is not staged, or one that was
not pushed. It calls neither the model nor the network. See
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
`--snapshot directory` saves the decisions as it does for
[`traits check`](#traits-check).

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
```

See [the allowance](allowance.md).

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
