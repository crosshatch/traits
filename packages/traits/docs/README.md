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
[review violations and dismiss false positives](https://github.com/crosshatch/traits/blob/main/packages/traits/docs/dismissals.md)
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

Traits keeps a local database, `traits.sqlite`, at the root of each checkout. It
holds finished assessments, dismissals and the locks that coordinate processes.
The main working tree also stores the shared allowance and usage. A linked
worktree with no database of its own starts with a copy of the main working
tree's decisions, so unchanged files are not asked about again. After that, each
worktree keeps its own decisions.

Traits identifies the checked file by workspace path and content digest. It
identifies the trait by workspace path and by a digest of its subject,
assertion, purpose and optional Markdown body. The decision model sees all four,
including examples in the body. Moving a trait or editing any of those fields
invalidates reuse. Changes to the name or filters alone preserve saved
decisions.

Add `/traits.sqlite` and `/traits.sqlite-*` to `.gitignore`. SQLite can create a
temporary rollback journal during writes and removes it on commit.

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

Returning to a deleted version, such as by switching branches or reverting, asks
the decision model again. A linked worktree keeps its own database, so pruning
one checkout leaves the others alone.

## GitHub Action

Check a trusted branch from the Actions tab. Commit `traits.json` and your trait
files, configure an `OPENROUTER_API_KEY` Actions secret, and save this workflow
as `.github/workflows/traits.yml`. Replace `<commit-sha>` with the full SHA of a
Traits revision containing the
[action](https://github.com/crosshatch/traits/blob/main/action.yml). The action
installs its own CLI. Your repository does not need a Node project.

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

Set `confirm: "true"` for read-only OpenCode review of violations via
OpenRouter. The reviewer defaults to `openai/gpt-5.4-mini`. Set `agent-model` to
an OpenRouter model ID to override it or enable OpenCode for preludes without
confirmation. Agent costs are separate from the decision allowance.

### Reusing decisions

By default, after the check the action copies models, assessments and segments
into a fresh `traits.sqlite` outside the checkout. Locks stay in the checkout.
The action saves the file to GitHub Actions cache if it contains assessments and
differs from the restored copy, even when checks report violations or finish
incomplete. The next run restores the latest accessible copy before the check
unless the checkout already has a database. The action restores the original
workspace configuration on exit, removes the database it created and never
commits changes.

Unchanged files and traits reuse their decisions, including violations. Changes
to the file, to the trait's subject, assertion, purpose or body, or to the
decision model invalidate affected decisions. Incomplete checks and traits with
preludes run again. The `state-restored` output reports a cache restore, even if
individual decisions need refreshing.

GitHub's
[cache access rules](https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching#restrictions-for-accessing-a-cache)
and eviction apply. A miss falls back to the checkout. Keep `cache-key` stable
across commits (default `default`), or change it to start fresh. Set
`cache: "false"` to disable remote storage, for example if file paths or
dismissal explanations should stay private.

### Sharing decisions through your Cloudflare account

Set `store: cloudflare` to share assessments across trusted workflows and
branches. Enable a workers.dev subdomain in your account. Set the
`CLOUDFLARE_ACCOUNT_ID` Actions variable and a `CLOUDFLARE_API_TOKEN` secret
with permission to deploy Workers and initialize Alchemy's Cloudflare state. Use
the following job in a trusted workflow.

```yaml
jobs:
  check:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      id-token: write
    steps:
      - uses: actions/checkout@v4
        with:
          persist-credentials: false
      - uses: crosshatch/traits@<commit-sha>
        with:
          allowance: "2.50"
          openrouter-api-key: ${{ secrets.OPENROUTER_API_KEY }}
          store: cloudflare
          cloudflare-account-id: ${{ vars.CLOUDFLARE_ACCOUNT_ID }}
          cloudflare-api-token: ${{ secrets.CLOUDFLARE_API_TOKEN }}
```

To enable local login, also pass `github-app-client-id` with the public client
ID of a GitHub App you control. Enable device flow on the app, give it read-only
repository metadata access and install it on the repositories you want to share.
Leave the client ID unset for Actions-only access.

The first run deploys a Worker named `traits-store` and a SQLite-backed Durable
Object namespace. Alchemy also stores deployment state in your account. Keep one
trusted provisioning workflow on `store: cloudflare` with the same Cloudflare
credentials and GitHub App client ID. It upgrades a managed Worker when the
deployed revision is an earlier entry in the action's release history. It
refuses newer, divergent, unmanaged or differently configured deployments.
Serialize provisioning jobs for a given Worker. Jobs using only a URL check the
owner and protocol and never deploy.

Protocol 4 replaces the old named statements. For a protocol 3 Worker, upgrade
once from its original stack before switching clients. From
`packages/@traits/alchemy`, run `pnpm exec alchemy deploy --stage prod --yes`
with the original Cloudflare credentials and numeric
`GITHUB_REPOSITORY_OWNER_ID`. If local access was enabled, set
`TRAITS_GITHUB_CLIENT_ID` to the original app client ID. The initial migration
preserves existing assessment tables and rows. Custom stacks should keep their
original resource IDs and authorization policy.

Commit the following setting in `traits.json` alongside `models` to use the same
store for the CLI, MCP and the action. Replace the example with your trusted
Worker origin.

```json
{
  "store": { "url": "https://traits-store.example.workers.dev" }
}
```

From a checkout with a github.com HTTPS or SSH `origin`, run
`traits login --store https://traits-store.example.workers.dev`. Verify the
Worker and GitHub App before entering the code on GitHub. Git identifies the
repository. GitHub verifies your identity and the Worker checks for write,
maintain or admin access. Permission to push to a fork or access to a particular
branch alone doesn't grant access to the upstream cache.

The Worker redeems the device code. Traits saves an encrypted renewal credential
under `~/.traits/sessions` for this origin and repository. Run login again after
eight hours or if GitHub revokes the credential. Each new five-minute session
requires another permission check. Local users with access can change decisions
used by CI across all branches. Review `traits prune --dry-run` before using
`traits prune --shared`, which deletes shared decisions based on this checkout.

With `store.url` set, omit the action's store and Cloudflare inputs after
deployment. Without that setting, jobs can also use
`store: https://traits-store.<subdomain>.workers.dev` and omit both Cloudflare
inputs. Keep `id-token: write`. The Worker verifies the GitHub OIDC token,
checks the GitHub owner ID and routes by numeric repository ID. Repositories
under that owner each get an independent database. The default deployment
accepts `push`, `workflow_dispatch`, `schedule` and `merge_group` events. Only
grant access to jobs that run trusted code. Any accepted workflow can write
decisions that affect later checks in its repository. Pull request events are
denied, including `pull_request_target`.

For tighter access controls, deploy the resource from your own Alchemy stack in
the workspace. For example, restrict writes and reads to a single repository and
workflow on `main`.

```ts
import { TraitsStore } from "@traits/alchemy"
import { Effect } from "effect"

const resources = Effect.gen(function* () {
  const store = yield* TraitsStore("Store", {
    ownerId: "123456",
    authorization: {
      repositoryIds: ["789012"],
      refs: ["refs/heads/main"],
      workflowRefs: ["acme/project/.github/workflows/check.yml@refs/heads/main"]
    }
  })
  return { url: store.url }
})
```

Every configured list must match a signed claim. Missing claims and empty lists
deny access. You can also restrict `environments`, `jobWorkflowRefs` and
`jobWorkflowShas`. Setting `events` replaces the default event list. GitHub
authenticates the job, so all steps in it must be trusted. The Worker selects
the database from the verified repository ID. Both backends execute the same
Drizzle queries in transactional batches. Clients send SQL with separate bound
values. The Worker allows reads and restricts writes to the shared cache tables.
Treat authorized clients as able to read, change or delete any decision in their
repository. Schema changes and migration bookkeeping belong to the deployment.
For custom stacks, pass `githubClientId` to enable local access. The
`repositoryIds` restriction applies to both login methods. Workflow, event and
ref restrictions apply only to Actions.

Hosted action runs skip GitHub's cache and leave any checkout database
untouched. The store starts empty and retains model IDs, paths, digests, segment
positions, probabilities and dismissal reasons. It receives no file bodies or
trait definitions. Allowance, usage and locks stay local to the checkout or in
temporary storage for each action run. Simultaneous checks can still spend twice
on the same cache miss. Monitor storage and usage in Cloudflare. There is no
automatic pruning.

#### Changing the hosted schema

Edit the Drizzle tables in `packages/traits/Tables`. Export new shared tables
from `packages/@traits/alchemy/schema.ts`. Run `pnpm tasks codegen`, review the
generated SQL, and commit the migration directory and `releases.json`. For
interactive rename prompts, run
`pnpm --filter @traits/alchemy exec drizzle-kit generate` first. Keep applied
migration files unchanged. CI checks for missing migrations and stale Worker
revisions without deploying.

Alchemy embeds the committed SQL in the Worker. Each repository's object applies
pending files on activation, before serving queries. A failed file rolls back
and retries on the next activation. Test upgrades against existing caches and
keep schema changes compatible with clients still using the previous revision.
Changes to queries alone can ship with the CLI without a Worker deployment.

## Editing traits through MCP

When `reflect` is listed, call it at the start of each turn before answering or
doing other work. Screen each new user message or review comment separately,
including questions, corrections, explanation requests and routine requests.
Screen messages that arrive mid-turn as they arrive. Do not combine messages or
wait for implementation approval. Skip replies that only accept or decline a
pending trait proposal. For mixed replies, summarize only the new feedback.
Describe the practice, alternative, rationale and limits when supported by the
feedback. The client supplies a brief summary in `insight` (up to 1,000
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
65% confidence, `reflect` runs the configured agent with read access to draft
one trait per distinct practice, up to four. Agent usage is billed separately
from the decision model allowance. A missing agent or an invalid reply produces
a tool error before any proposal is shown.

The drafting agent receives the summary, schema, collection choices and drafting
instructions. It can read the repository. Traits does not send the conversation.
The agent drafts one minimal, self-contained trait for each distinct practice at
the scope supported by the feedback. Most feedback yields one. A review location
is usually an example. A request to use a pattern-matching API on a switch in a
server module can also guide similar branching in a parser. If the reviewer
specifies “only in server handlers,” keep that restriction. An explicitly
one-off edit does not establish a convention.

```json
{
  "name": "document-type-aliases",
  "directory": "style.traits",
  "subject": "Domain comments on type aliases paired with a value of the same name.",
  "assertion": "Attach the comment as JSDoc above the type alias.",
  "purpose": "Show the domain explanation when readers hover over the type."
}
```

`reflect` returns the validated drafts to the calling agent. Before asking you,
the agent checks each draft against the conversation, corrects scope and
exceptions, and drops unsupported suggestions. It passes every complete reviewed
draft to `proposeTraits` in one call, including drafts left pending by earlier
messages. `proposeTraits` requests approval for up to four traits at once
without running another model or writing files. The form has one checkbox per
trait. Check the traits to adopt and submit. The client then passes each
approved evolution unchanged to its own `evolve` call, so every trait keeps its
own reason, and calls `check` when available. Unchecked traits are dropped.
Declining, cancelling or leaving every box unchecked ends the proposal. If the
form fails, the client reports the failure and stops.

By default (`"elicitation": "auto"`), Traits uses MCP forms for adoption and
allowances when supported. Otherwise it asks the agent to use its interactive
question UI or ask in chat, with one Adopt or Skip question per trait. Set
`"elicitation": "client"` in `traits.json` to always use the agent, including
when a harness silently answers forms. The agent must get explicit approval
before calling `evolve`. Derivation does not resolve overlap with existing
traits or change files.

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
existing workspace-relative trait file paths in `before`, complete replacement
definitions in `after`, and a `reason`.

```json
{
  "evolution": {
    "before": ["traits/direct-callbacks.md"],
    "after": [
      {
        "name": "direct-callbacks",
        "purpose": "Expose callback behavior without redundant wrappers.",
        "subject": "Callbacks with compatible arguments.",
        "assertion": "Pass the function directly when the wrapper only forwards its arguments."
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

Traits can record each change made through `evolve` or `--fix-inconclusives` in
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

Each JSON line has a `_tag` of `Version` or `Evolution`. When resolving a Git
conflict, keep the complete records from both branches. Order is immaterial and
duplicate records are safe. Traits verifies the digests and checks that each
referenced definition is available. Review the journal before sharing it because
it retains earlier wording, including deleted traits.

## Telemetry

Traits reports anonymous usage, and nothing of your project. Turn it off with
`traits telemetry disable` or `DO_NOT_TRACK=1`. See
[what is reported](https://github.com/crosshatch/traits/blob/main/packages/traits/docs/telemetry.md).

## License

[Apache-2.0](https://github.com/crosshatch/traits/blob/main/LICENSE)
