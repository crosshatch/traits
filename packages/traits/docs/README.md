# Traits

**Reusable preferences for your AI agent.**

[![npm](https://img.shields.io/npm/v/traits?style=flat-square&color=6D5BD0&label=traits)](https://www.npmjs.com/package/traits)
[![license](https://img.shields.io/badge/license-Apache%202.0-6D5BD0?style=flat-square)](https://github.com/crosshatch/traits/blob/main/LICENSE)
[![discord](https://img.shields.io/badge/discord-join-6D5BD0?style=flat-square&logo=discord&logoColor=white)](https://discord.gg/CSXCRUKjh9)

Traits turns feedback into preferences your agent can use across tasks and
sessions. Each trait is a Markdown file in `traits/<name>.md`:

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

When a check needs context from other files, add a
[prelude](https://github.com/crosshatch/traits/blob/main/packages/traits/docs/preludes.md)
to the trait.

After an evaluation, you can
[review violations and dismiss false positives](https://github.com/crosshatch/traits/blob/main/packages/traits/docs/dismissals.md)
through the CLI or MCP.

## Decision model allowance

Each repository shares a rolling seven-day token allowance across its worktrees.
Both input and output count. The first `traits evaluate` in an interactive
terminal asks for it, and MCP asks when a check first needs funding. Traits
saves the answer, so later runs do not ask again.

```sh
traits evaluate --allowance 2m   # set or change the weekly limit, then evaluate
traits allowance status          # the limit and what the last seven days consumed
traits allowance set --tokens 5m
```

Amounts accept `k`, `m` and `b` suffixes. Where Traits cannot ask, such as in
CI, the first run needs `--allowance`. When the week's tokens are used up,
unfunded checks are reported as incomplete. An interactive CLI run then offers
to raise the weekly limit and retries, and an MCP session asks the same. The new
limit is saved. As requests age past seven days, their tokens become available
again.

The allowance is a soft limit for decision requests. Agent usage is separate.
Before each request, Traits checks completed usage across all worktrees.
Requests already in flight can take the total over the limit. Traits records the
provider's reported input and output tokens when a request succeeds. If a
request is interrupted before usage is recorded, the provider may still bill it.
The run summary shows the cost in dollars when the provider reports one.

## Local database

Traits keeps a local database, `traits.sqlite`, at the root of each checkout. It
holds finished assessments, dismissals and the locks that coordinate processes.
The main working tree also stores the shared allowance and usage. A linked
worktree with no database of its own starts with a copy of the main working
tree's decisions, so unchanged files are not asked about again. After that, each
worktree keeps its own decisions.

Traits identifies both the checked file and the trait document by workspace path
and content digest. Moving a trait or changing only its Markdown formatting
invalidates reuse.

Add `/traits.sqlite` and `/traits.sqlite-*` to `.gitignore`. SQLite can create a
temporary rollback journal during writes and removes it on commit.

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
  evaluate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          persist-credentials: false
      - uses: crosshatch/traits@<commit-sha>
        with:
          allowance: 2m
          openrouter-api-key: ${{ secrets.OPENROUTER_API_KEY }}
```

`allowance` sets the decision model tokens each run may consume, counting input
and output. Cached decisions carry over between runs. Unused tokens do not.
In-flight requests can exceed the allowance.

The decision model comes from `traits.json`. For other providers, pass the
[provider credentials](https://github.com/crosshatch/traits/blob/main/packages/traits/docs/SETUP.md)
via the step's `env`. Only run with secrets on trusted code, since a project can
configure agent commands.

Set `confirm: "true"` for read-only OpenCode review of violations via
OpenRouter. The reviewer defaults to `openai/gpt-5.4-mini`. Set `agent-model` to
an OpenRouter model ID to override it or enable OpenCode for preludes without
confirmation. Agent costs are separate from the decision allowance.

### Reusing decisions

After evaluation the action copies models, assessments and segments into a fresh
`traits.sqlite` outside the checkout. Locks stay in the checkout. The action
saves the file to GitHub Actions cache if it contains assessments and differs
from the restored copy, even when checks report violations or finish incomplete.
The next run restores the latest accessible copy before evaluation unless the
checkout already has a database. The action restores the original workspace
configuration on exit, removes the database it created and never commits
changes.

Unchanged files and traits reuse their decisions, including violations. Changes
to the file, trait definition or decision model invalidate affected decisions.
Incomplete checks and traits with preludes run again. The `state-restored`
output reports a cache restore, even if individual decisions need refreshing.

GitHub's
[cache access rules](https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching#restrictions-for-accessing-a-cache)
and eviction apply. A miss falls back to the checkout. Keep `cache-key` stable
across commits (default `default`), or change it to start fresh. Set
`cache: "false"` to disable remote storage, for example if file paths or
dismissal explanations should stay private.

## Editing traits through MCP

The server asks agents to look for reusable conventions in review feedback.
If a comment applies beyond the current edit, the agent should check existing
traits and propose a new rule or a refinement with an example and exceptions.
Once you approve the change, the agent uses `evolve` and evaluates the project.
One-off fixes stay local.

Use `evolve` to change several traits in one operation. Give the existing names
in `before`, complete replacement definitions in `after`, and a `reason`.

```json
{
  "before": ["direct-callbacks"],
  "after": [
    {
      "name": "direct-callbacks",
      "purpose": "Expose callback behavior without redundant wrappers.",
      "subject": "Callbacks with compatible arguments.",
      "assertion": "Pass the function directly when the wrapper only forwards its arguments."
    }
  ],
  "reason": "Limit the rule to wrappers that preserve the argument list."
}
```

An empty `before` creates traits. An empty `after` removes them. Retained names
keep their paths. New names go beside the first input, or in a root-level
`<name>.trait.md` file for creation. The response lists both sets of paths.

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
