# Traits

**Reusable preferences for your AI agent.**

[![npm](https://img.shields.io/npm/v/traits?style=flat-square&color=6D5BD0&label=traits)](https://www.npmjs.com/package/traits)
[![license](https://img.shields.io/badge/license-Apache%202.0-6D5BD0?style=flat-square)](https://github.com/crosshatch/traits/blob/main/LICENSE)
[![discord](https://img.shields.io/badge/discord-join-6D5BD0?style=flat-square&logo=discord&logoColor=white)](https://discord.gg/CSXCRUKjh9)

Traits turns feedback into preferences your agent can use across tasks and
sessions. For example, save this trait in `std.traits/direct-callbacks.md`.

```markdown
---
name: direct-callbacks
subject: Callbacks passed to functions.
assertion: >
  Pass compatible functions directly instead of wrapping them in forwarding
  arrows.
purpose: Expose callback behavior without redundant wrappers.
---
```

Your agent proposes traits, asks you to approve each one, and checks its work
against them through MCP. The files live in your project, so you can edit,
review, and share them with your team.

## Install

Traits needs Node.js 26 or later and Git 2.36 or later, in a Git repository.

```sh
npm install --save-dev traits
```

Then follow the
[setup guide](https://github.com/crosshatch/traits/blob/main/packages/traits/docs/SETUP.md),
or hand it to your coding agent, to create `traits.json`, provide credentials
and add the `traits mcp` server to your harness.

## Traits and metatraits

A **metatrait** checks trait definitions. Use its `path` filter to match trait
files. The patterns below cover the standard discovery locations.

```markdown
---
name: concise-comparisons
path:
  - "**/*traits/*.md"
  - "**/*.trait.md"
subject: Trait examples that contrast two versions of code.
assertion:
  Show each comparison in one fenced diff with minimal unchanged context.
purpose: Keep the change visible without repeating surrounding code.
---
```

When a check needs context from other files, add a
[prelude](https://github.com/crosshatch/traits/blob/main/packages/traits/docs/preludes.md)
to the trait.

After a check, you can
[review suspicions and dismiss false positives](https://github.com/crosshatch/traits/blob/main/packages/traits/docs/dismissals.md)
through the CLI or MCP.

Traits checks local setup automatically at MCP startup and before each check.
Setup checks run before allowance prompts and never call a model or run an
agent. Listing files or traits and managing allowance work without provider
credentials.

## Decision model allowance

The weekly allowance is in US dollars and shared across worktrees. Each
completed decision request counts at the price reported by its provider. Charges
leave the total seven days after they were recorded. The CLI asks for a limit on
the first interactive run. MCP asks when a check needs funding.

```sh
traits check --allowance 2.50      # save a $2.50 weekly limit and check
traits allowance status            # show the limit, usage and balance in USD
traits allowance set --usd 5       # replace the weekly limit with $5
```

Enter a decimal amount with up to nine fractional digits. Use `0` to block new
charges or `-1` to remove the limit. Unlimited usage still incurs charges and is
recorded. The status JSON uses `-1` for both `limit` and `available` when
unlimited. An unattended first run needs an explicit `--allowance`. If upgrading
from a token allowance, follow the
[database setup instructions](https://github.com/crosshatch/traits/blob/main/packages/traits/docs/SETUP.md#check-the-local-databases)
first.

For example, two requests costing $0.03 and $0.12 leave $2.35 of a $2.50
allowance, regardless of the models or token counts. The normal summary shows
USD. Use `--verbose` for input and output token counts.

The limit is soft. Concurrent requests can exceed it, and an interrupted request
may still be billed. Agent charges are separate. When funding runs out, checks
that still need a decision are incomplete. The CLI asks for a new total. The MCP
top-up asks how much to add. Declining a prompt pauses paid MCP tools across
worktrees.

### Missing prices

The OpenRouter integration can report a decision price. The direct OpenAI and
Cloudflare integrations currently do not. A reported zero is free. An omitted
price makes the weekly total incomplete.

- `block` (default) stops further requests under a finite limit until all
  missing prices are acknowledged or leave the seven-day window.
- `warn` counts only known costs and warns when prices are missing. **Actual
  spending can exceed the limit.** If the provider never reports a price, a
  positive limit cannot cap its charges. A zero limit still blocks spending.

```sh
traits allowance clear-unpriced
traits allowance set --unpriced warn
traits allowance set --usd 2.50 --unpriced block
traits allowance status
```

Use `clear-unpriced` to accept the risk of unknown charges once across all
worktrees. Usage stays in the report and actual spending may exceed the limit.
Known charges still count. With `block`, the next missing price blocks spending
again. Clearing does not resume a paused allowance or raise the limit.

The policy is shared across worktrees. Changing only the policy preserves the
limit and pause state. Changing only the amount preserves the policy. The
`check` command also accepts `--unpriced`. The status JSON includes `unpriced`,
`blockedByPrice` and `spend.unpricedRequests`. Unlimited mode (`-1`) continues
regardless of missing prices.

When missing prices block spending, asking to resume Traits opens the
missing-price prompt automatically through `setAllowance({})`. To change just
the policy, ask your agent to change the missing-price policy. It calls
`setAllowance` with `configureUnpriced: true` to prompt for your choice. When
missing prices are pending, choose **Clear** to acknowledge only those included
in the prompt. New requests are unaffected. Cancelling or declining that
question leaves all allowance settings unchanged.

## Local database

Traits keeps a local database, `traits.sqlite`, at the root of the main working
tree, and every linked worktree of the repository uses it. It holds finished
assessments, dismissals, the allowance and usage, the journal setting and the
locks that coordinate processes. Saved decisions are keyed by content, so a
worktree reuses what any other has decided about the same file and trait.

To keep the database somewhere else, set `TRAITS_DATABASE_DIR` to the directory
that should hold `traits.sqlite`. The GitHub Action uses it to give each run a
database of its own.

Traits identifies the checked file by workspace path and content digest. It
identifies the trait by workspace path and by a digest of its subject,
assertion, purpose and optional Markdown body. The decision model sees all four,
including examples in the body. Moving a trait or editing any of those fields
invalidates reuse. Changes to the name or filters alone preserve saved
decisions.

Add `/traits.sqlite` and `/traits.sqlite-*` to `.gitignore`. SQLite can create a
temporary rollback journal during writes and removes it on commit.

### Pulling decisions from the GitHub Action

A fresh checkout has no saved decisions, so its first check pays for every file
and trait even when
[the GitHub Action](https://github.com/crosshatch/traits/blob/main/packages/traits/docs/github-action.md)
has already decided them. Add the action's decisions to the local database with:

```sh
traits pull                      # the action's default cache-key
traits pull --cache-key nightly  # another cache-key
```

`traits pull` downloads the newest `traits-decisions-<cache-key>` artifact that
a run of the repository itself uploaded and adds its assessments, with their
dismissals and baseline, to `traits.sqlite`. Assessments already saved locally
are kept as they are, apart from joining the baseline when they are in the
action's. It needs the [GitHub CLI](https://cli.github.com), `gh`, signed in
with access to the repository, and takes the repository from the checkout's
remotes. A check reuses a pulled decision only for the same file content, trait
criteria and decision model.

### Taking the existing codebase as the baseline

To start using Traits in a codebase you trust and check only what changes
afterwards, take the codebase as it stands as the baseline:

```sh
traits baseline
```

`traits baseline` asks no model and costs nothing. It records each file that a
check would assess as passing each trait that applies to it, including traits
with preludes. A baseline pass holds for the same file content, trait criteria
and decision model, like a saved decision. Editing a file brings the usual check
back for the whole file, and editing a trait's criteria, adding a trait or
changing the model brings it back for every file. Widening a trait's `path` or
`content` filter brings it back for the files the filter newly matches. Run
`traits baseline` again to take the codebase as it then stands.

The baseline is saved in `traits.sqlite`, which Git does not track, so it stays
on your machine. For a baseline in CI, run
[the GitHub Action](https://github.com/crosshatch/traits/blob/main/packages/traits/docs/github-action.md)
once with `baseline: "true"`, then bring it to other machines with
`traits pull`.

### Pruning saved assessments

Traits never deletes saved assessments on its own, so the database grows as
files and traits change. Delete the ones the current checkout cannot reuse with:

```sh
traits prune --dry-run   # print what would be deleted
traits prune             # delete it
```

`traits prune` keeps exactly what a check of the current checkout and
`traits.json` would reuse. It deletes the assessments of files that are no
longer checked, of traits that no longer exist, of decision models other than
the configured one and of earlier versions of files and of traits' criteria.
Dismissals are deleted with their assessments.

It also deletes the saved comparisons of traits that
[`traits tensions`](#finding-tensions-between-traits) would not reuse.

Returning to a deleted version, such as by switching branches or reverting, asks
the decision model again. The worktrees of a repository share the database, so
pruning from one checkout also deletes what only another worktree would reuse.

## Finding tensions between traits

A tension arises when two traits duplicate, contradict or overlap one another in
a way that warrants revising one or both. Two traits can apply to the same code
without creating a tension if they govern different aspects of it.

```sh
traits tensions            # report tensions
traits tensions --resolve  # have the agent resolve them, then check again
```

Traits compares every trait with every other and asks the decision model how
each pair relates:

| Relation        | Meaning                                                                   |
| --------------- | ------------------------------------------------------------------------- |
| `duplicate`     | Both traits require the same practice of the same subjects.               |
| `contradiction` | Some subject falls under both traits and cannot satisfy both.             |
| `overlap`       | One trait partly repeats, narrows or extends the other on the same point. |

Tensions that share a trait are reported as one group. A proposed tension with
probability at or below 50% is shown as uncertain. These pairs are excluded from
automatic resolution and do not cause a failing exit code. The command exits
with 1 when open tensions remain and 2 when a comparison or resolution could not
finish.

Answers are saved in `traits.sqlite`, each kept by the decision model, the
comparison criteria and the digests of the two traits' `path`, `content`,
`subject`, `assertion` and `purpose`. The first run asks about every pair, which
grows with the square of the number of traits. A later run asks only about the
pairs holding a trait whose wording changed. Comparisons count against the
allowance.

`traits check` makes the same comparison before it reads any file, from the same
allowance, and reuses the saved answers. It does not check a trait that
contradicts another, since no file can satisfy both: it reports the pair and
exits with 1 until the contradiction is resolved or the pair is dismissed.
If the allowance runs out during comparison, the check stops. After raising
the allowance, rerun the command. Traits reuses completed comparisons saved
in SQLite and asks only about remaining pairs.
If the model leaves pairs unanswered, the check retains known contradictions,
checks other files and exits with 2. MCP reports the number of unanswered
pairs in `report.incompleteComparisons`, even when no files match.

With `--resolve`, the configured agent reads each group with read access and
proposes changes: merging duplicates, separating overlapping scopes, and
settling a contradiction only where the repository shows which trait holds.
Traits applies them the way `evolve` does, recording each in the journal when it
is on, and refuses a change to any trait outside the reported groups.
Every automatic change must supply at least one replacement. To delete traits
without replacing them, use an explicit `evolve` edit.

The resolver explains its changes and can defer a pair when it lacks evidence.
Deferred pairs remain open. When the agent identifies a false positive, Traits
saves the dismissal reason alongside the original comparison. Use
`traits tensions --verbose` to inspect dismissed pairs. Changing either claim,
the decision model or the comparison criteria makes the pair eligible again.

[`proposeTraits`](#editing-traits-through-mcp) makes the same comparison for
each trait a proposed change would write.

## GitHub Action

Check a trusted branch from the Actions tab. Commit `traits.json` and your trait
files, configure an `OPENROUTER_API_KEY` Actions secret, and save this workflow
as `.github/workflows/traits.yml`. Replace `<commit-sha>` with the full SHA of a
Traits revision containing the
[action](https://github.com/crosshatch/traits/blob/main/action.yml). The action
installs its own CLI. Your repository does not need a Node project.
[GitHub Action](https://github.com/crosshatch/traits/blob/main/packages/traits/docs/github-action.md)
describes each step of a run and how decisions carry across runs.

```yaml
name: Traits
on: workflow_dispatch
permissions:
  contents: read
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          persist-credentials: false
      - uses: crosshatch/traits@<commit-sha>
        with:
          allowance: "2.50"
          openrouter-api-key: ${{ secrets.OPENROUTER_API_KEY }}
```

`allowance` sets the decision model spending limit in USD for one run. Cached
decisions carry over between runs. Each run gets its own allowance. In-flight
requests can exceed the allowance. The optional `unpriced` input defaults to
`block`. Set it to `warn` only if you accept charges beyond the limit for
missing prices.

The decision model comes from `traits.json`. For other providers, pass the
[provider credentials](https://github.com/crosshatch/traits/blob/main/packages/traits/docs/SETUP.md)
via the step's `env`. Only run with secrets on trusted code, since a project can
configure agent commands.

Set `review: "true"` to have the agent review suspicions for false positives.
The action installs no agent: install one in an earlier step, and set the
`agent` input to a preset name to use a different one than `traits.json`
configures. See
[the reviewer](https://github.com/crosshatch/traits/blob/main/packages/traits/docs/github-action.md#the-reviewer).
Agent costs are separate from the decision allowance.

### Reusing decisions

Each run checks with a database of its own outside the checkout, which starts
with the assessments of the checkout's `traits.sqlite` and holds the run's
allowance, usage and locks. After the check the action copies models,
assessments and segments into a fresh `traits.sqlite` outside the checkout. The
action uploads the file as a workflow artifact named
`traits-decisions-<cache-key>` if it contains assessments and differs from the
restored copy, even when checks report suspicions or finish incomplete. The next
run on any branch or pull request restores the newest copy before the check
unless the checkout already has a database. The action restores the original
workspace configuration on exit, removes the database it created and never
commits changes.

Unchanged files and traits reuse their decisions, including suspicions. Changes
to the file, to the trait's subject, assertion, purpose or body, or to the
decision model invalidate affected decisions. Incomplete checks and traits with
preludes run again. The `state-restored` output reports a restore, even if
individual decisions need refreshing.

Restoring needs the `actions: read` permission. Each run uploads a whole copy,
so runs that overlap would each drop the other's new decisions. Put the job in
one concurrency group so runs take turns:

```yaml
jobs:
  traits:
    permissions:
      contents: read
      actions: read
    concurrency:
      group: traits
      queue: max
```

`queue: max` keeps up to 100 waiting runs in order. Without it a newer waiting
run cancels an older one. Use a narrower group, such as
`traits-${{ github.ref }}`, to let branches run side by side at the cost of
losing some decisions when they overlap.

Only artifacts uploaded by runs of the repository itself are restored, never
those of forks. Runs of forks usually cannot upload or restore, and start from
the checkout. GitHub's
[artifact retention](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/remove-workflow-artifacts)
applies (90 days by default). A miss falls back to the checkout. Keep
`cache-key` stable across commits (default `default`), or change it to start
fresh. Set `cache: "false"` to disable remote storage, for example if file paths
or dismissal explanations should stay private. Anyone who can read the
repository's workflow runs can download the artifact.

## Editing traits through MCP

When `reflect` is listed, call it at the start of each turn before answering or
doing other work. Screen each new user message or review comment separately,
including questions, corrections, explanation requests and routine requests.
Screen messages that arrive mid-turn as they arrive. Do not combine messages or
wait for implementation approval. Skip replies that only accept or decline a
pending trait proposal. For mixed replies, summarize only the new feedback.
Describe the practice, alternative, rationale and limits when supported by the
feedback. The client supplies a brief summary in `insight` (up to 4,000
characters). Omit secrets, personal information and raw transcripts. The
configured decision model receives the summary and a classification question.
Each reported charge counts against the shared allowance.

```json
{
  "insight": "The reviewer asked for JSDoc above the type alias so editor hover shows the domain explanation."
}
```

Screening looks for guidance that applies to future decisions. Requiring a
destination when adding a trait describes feature behavior. Deciding whether a
trait belongs in a shared or project collection is a recurring judgment. Only
the latter warrants a proposal.

Routine and uncertain interactions return `{}`. An unanswered decision returns
`{ "skipped": "unanswered" }`. When the model selects derivation with at least
65% confidence, `reflect` compares the summary with every existing trait, one
decision per trait, and returns the traits it may repeat, contradict or refine.
These comparisons count against the allowance and are not saved. Without funding
or when the model cannot be reached, `reflect` returns no related traits.

```json
{
  "related": [
    {
      "trait": "style.traits/document-types.md",
      "relation": "refines",
      "probability": 0.82
    }
  ],
  "directories": ["style.traits"],
  "instructions": "Draft one minimal, self-contained trait…"
}
```

| Relation      | Meaning                                                             |
| ------------- | ------------------------------------------------------------------- |
| `covered`     | The trait already requires the practice.                            |
| `contradicts` | Following the feedback would violate the trait.                     |
| `refines`     | The feedback would narrow or extend the trait, or add an exception. |

Traits does not draft. The calling agent drafts from the conversation, which
Traits never receives, following the returned instructions: one minimal,
self-contained trait for each distinct practice at the scope supported by the
feedback. Most feedback yields one. A review location is usually an example. A
request to use a pattern-matching API on a switch in a server module can also
guide similar branching in a parser. If the reviewer specifies “only in server
handlers,” keep that restriction. An explicitly one-off edit does not establish
a convention.

The relations are estimates from the summary alone. The agent reads each related
trait before drafting. Where a trait already covers the practice it proposes
nothing. Where the practice contradicts or refines a trait, it proposes a change
to that trait instead of a second trait for the same practice.

The agent passes every change to `proposeTraits` in one call, including changes
left pending by earlier messages. A change is what `evolve` takes. A new trait
has only `after`, with a directory:

```json
{
  "after": [
    {
      "directory": "style.traits",
      "trait": {
        "name": "document-type-aliases",
        "subject": "Domain comments on type aliases paired with a value of the same name.",
        "assertion": "Attach the comment as JSDoc above the type alias.",
        "purpose": "Show the domain explanation when readers hover over the type."
      }
    }
  ],
  "reason": "Hover should show the domain explanation."
}
```

A change to existing traits lists every trait file it replaces in `before` and
their complete replacements in `after`. One replacement for one file revises it,
one for several merges them, several for one splits it, and none removes it.

`proposeTraits` compares each trait a change would write with every trait the
change keeps, as [`traits tensions`](#finding-tensions-between-traits) does,
reusing saved answers. It then requests approval for up to four changes at once
without writing files. Each question says what the change replaces and names any
trait it would still be in tension with. Without funding or a working setup the
changes are shown without that comparison. The form has one checkbox per change.
Separate proposals cannot replace or write the same file. Combine overlapping
edits or present them as alternatives. The client passes each approved adoption
unchanged to its own `evolve` call, including the `expected` file versions.
If any input changed since the proposal, the save fails before writing files.
Review the new contents and propose again. The client calls `check` when
available. Unchecked changes are dropped.
Declining, cancelling or adopting nothing ends the proposal. If the form fails,
the client reports the failure and stops.

A change that would be in tension with existing traits is not put to the user
straight away. `proposeTraits` returns a `Reconcile` status listing each such
change with its tensions, and asks the client to draft one to three alternative
changes that settle them: for a duplicate, keeping one trait or merging the two;
for a contradiction, keeping the trait the conversation supports or narrowing
one; for an overlap, extracting the shared practice into a trait of its own or
narrowing one. The client calls `proposeTraits` again with each such change
given as `{ "change": …, "alternatives": [ … ] }`. Each alternative is compared
like any change, and the question shows the change as proposed, each alternative
as Option 1, 2 or 3 with any tension it would still leave, and two more answers.
Keep both saves the change as first proposed and records that its traits can
stand together: the client passes the returned `dismissals` to `evolve` with the
evolution, and the pair is no longer reported until either trait's wording
changes. Skip drops the change.

By default (`"elicitation": "auto"`), Traits uses MCP forms for adoption and
allowances when supported. Otherwise it asks the agent to use its interactive
question UI or ask in chat, with one question per change. Set
`"elicitation": "client"` in `traits.json` to always use the agent, including
when a harness silently answers forms. The agent must get explicit approval
before calling `evolve`.

The server lists `reflect` only in funded parent sessions. A parent can still
use `proposeTraits` if screening used up the allowance. Child agents cannot call
either tool. Declining an allowance prompt also hides `check` across worktrees
and restarts. Ask your agent to resume Traits using `setAllowance`. The server
watches the shared SQLite file and schedules a wake-up when expiring usage will
restore funding. It notifies connected clients when the visible tools change. If
file watching is unavailable, changes from another process are picked up on the
next tool call or list request.

Clients decide when to invoke MCP tools, so automatic coverage depends on the
client following the server instructions.

Use `evolve` to change several traits in one operation. In `evolution`, give the
existing workspace-relative trait file paths in `before`, a replacement for each
output in `after`, and a `reason`. Each replacement contains a complete `trait`
definition and, when needed, a sibling `directory`.

```json
{
  "evolution": {
    "before": ["traits/direct-callbacks.md"],
    "after": [
      {
        "trait": {
          "name": "direct-callbacks",
          "purpose": "Expose callback behavior without redundant wrappers.",
          "subject": "Callbacks with compatible arguments.",
          "assertion": "Pass the function directly when the wrapper only forwards its arguments."
        }
      }
    ],
    "reason": "Limit the trait to wrappers that preserve the argument list."
  }
}
```

Omit `before` to create traits or `after` to remove them. Supply at least one
array and make each supplied array nonempty. The response lists both sets of
paths. Traits in separate files can share a name. If multiple inputs share a
name you want to keep, specify a `directory` for each replacement with that
name. Each output must have a distinct path.

Choose a directory by inspecting related traits and the repository’s ownership
and package conventions. Markdown is discovered directly inside directories
ending in `traits`, and as `*.trait.md` anywhere.

The agent proposes a destination before approval. When `before` is omitted, each
`after` entry must include `directory`. Use a discovered directory, a dedicated
collection such as `style.traits`, or `"."` to explicitly create
`<name>.trait.md` at the repository root. Only `evolve` creates directories. The
`path` filter selects check targets independently of placement.

Omit `directory` to keep existing names in place and put renamed or split
outputs beside the first input. To move a trait, include its existing file path
in `before` and its complete definition with the destination in `after`.

### Journal

Traits can record each change made through `evolve` or `--fix-uncertain` in
`traits.journal`. The journal is off until you turn it on:

```sh
traits journal enable    # start recording
traits journal status    # say whether it is on
traits journal disable   # stop recording and delete traits.journal
```

The setting is saved in the main working tree's `traits.sqlite`, so the
worktrees of a repository share it and each clone opts in separately.
`traits journal disable` deletes `traits.journal` from the current checkout
after asking for confirmation. Pass `--yes` to confirm where there is no prompt
to answer. Only what was committed can be recovered, from Git.

Commit `traits.journal` with the changed Markdown. The journal stores each
version of a trait file with its original Markdown. Each evolution records the
input and output paths and content digests, a reason, a UTC timestamp and, when
available, the Git commit checked out at the time.

If you split a trait and recombine the pieces before committing, the journal
keeps both decisions and the intermediate definitions. History remains readable
after rebasing or squash merging, even if the original commits are gone. Direct
Markdown edits do not create journal entries.

Each record is a JSON object with a `_tag` of `Version` or `Evolution`, followed
by a blank line. When resolving a Git conflict, keep the complete records from
both branches, each still followed by its blank line. Order is immaterial and
duplicate records are safe. Traits verifies the digests and checks that each
referenced definition is available. Review the journal before sharing it because
it retains earlier wording, including deleted traits.

## Telemetry

Traits reports anonymous usage, and nothing of your project. Turn it off with
`traits telemetry disable` or `DO_NOT_TRACK=1`. See
[what is reported](https://github.com/crosshatch/traits/blob/main/packages/traits/docs/telemetry.md).

## License

[Apache-2.0](https://github.com/crosshatch/traits/blob/main/LICENSE)
