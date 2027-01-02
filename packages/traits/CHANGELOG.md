# traits

## 0.8.0

### Minor Changes

- [#262](https://github.com/crosshatch/traits/pull/262) [`0d240bc`](https://github.com/crosshatch/traits/commit/0d240bcf76c3895e08ddf8fec00045a52c2cee2e) - Save decisions by segment instead of by file, so an edit asks the decision model
  only about the segments whose text changed. Each request shares one segment's
  path and text across the applicable trait questions. Other segments and line
  numbers are no longer part of the model input.
  
  - A decision is kept for a file's path, a segment's text and a trait's criteria,
    wherever in the file the segment sits. Editing one function no longer asks
    again about the rest of the file. Renaming or moving a file still asks again
    about all of it.
  - `traits baseline` passes each segment. After an edit to a baselined file, a
    check asks about, and reports, only the segments that changed.
  - Dismissals and baseline passes no longer depend on the decision model, so
    changing `models.decision` keeps them. A dismissal still applies only while
    the segment is a suspicion.
  - A dismissal survives edits elsewhere in its file.
  - `traits prune` counts decisions and passes, and deletes those of segments that
    no checked file holds now.
  
  Upgrading clears the decisions, dismissals and baseline saved by earlier
  versions, because they were not kept by segment. The first check afterwards asks
  the decision model about every file again. Run `traits baseline` first to avoid
  that in a codebase you trust.

- [#269](https://github.com/crosshatch/traits/pull/269) [`ec6c17a`](https://github.com/crosshatch/traits/commit/ec6c17a48d4d9be855b34ce5b51eaaa529da4151) - This is a breaking change for Traits 0.7 projects. Checks will skip every
  existing Markdown trait until you rename its file from `.md` to `.trait`. Keep
  the Markdown content and YAML frontmatter. Update trait paths in `traits.json`
  and scripts, change metatrait globs to `**/*.trait`, and upgrade shared
  collections. Run `traits list traits` to verify discovery.
  
  You can now put a trait anywhere in the workspace, including beside the code it
  governs.

### Patch Changes

- [#266](https://github.com/crosshatch/traits/pull/266) [`81cfd74`](https://github.com/crosshatch/traits/commit/81cfd74a0a2190bc3ce157161f856c7043eec19a) - `SETUP.md` tells an agent to check which version was installed, and what to do
  when the package manager held back a recent release

- [#258](https://github.com/crosshatch/traits/pull/258) [`23eb99d`](https://github.com/crosshatch/traits/commit/23eb99dfca73261c3e2af77b369df17aa8109469) - Make upgrades of the local database safer and `traits prune` faster on large
  databases:
  
  - Before it upgrades a database that holds decisions, Traits saves a copy of it
    in its data directory, outside the repository, and keeps only the copy from
    the last upgrade. A failed upgrade still leaves the database as it was, and
    its error now says where the copy is.
  - `SETUP.md` tells an agent how to repair a database from that copy.
  - Unused decision models are found through an index. Adding it upgrades the
    database, which earlier releases can then no longer open.
  - The database now refuses values Traits cannot read back: relations and
    probabilities out of range, segments with part of a position, two segments at
    one place and settings rows other than the one it uses. The upgrade drops
    saved rows that break these rules, which Traits already ignored or failed on.
  - `traits check --snapshot`, `traits baseline --snapshot` and `traits pull` copy
    decisions a page at a time instead of one statement for each.
  - A command started while another is upgrading a large database waits for it
    instead of failing after five seconds.
  - An upgrade stops with an error, leaving the database as it was, when other
    Traits processes keep writing to it while the copy is taken.

- [#260](https://github.com/crosshatch/traits/pull/260) [`683a648`](https://github.com/crosshatch/traits/commit/683a6485ed9bc5d0afbb72dd18cfedf68db8582c) - Change the tagline in the README to "Define the pattern, not the instance."

- [#252](https://github.com/crosshatch/traits/pull/252) [`d757563`](https://github.com/crosshatch/traits/commit/d7575638c7d2113f939b15de4b8d9af349b345e4) - Describe the package on npm and link its homepage and issue tracker

- [#267](https://github.com/crosshatch/traits/pull/267) [`8970163`](https://github.com/crosshatch/traits/commit/8970163d7be6d348b3c900c3efd0097686e606eb) - Report the number of saved results added by `traits pull`. The count includes
  baseline passes, dismissals and trait comparisons as well as decisions.

- [#265](https://github.com/crosshatch/traits/pull/265) [`f0ca20a`](https://github.com/crosshatch/traits/commit/f0ca20a1a2d948ea13bc9ee126afc36d638cfbe3) - Retry lock acquisition when concurrent Traits processes temporarily leave the
  project database busy.

- [#264](https://github.com/crosshatch/traits/pull/264) [`a74c3e9`](https://github.com/crosshatch/traits/commit/a74c3e999ac5000045e5f4c5d8a42c3dc3a727e2) - Reuse saved segment boundaries when baselining, pruning, or dismissing findings
  so unchanged files can skip parsing and tokenization. Checks can also reuse
  boundaries saved by a baseline.

- [#250](https://github.com/crosshatch/traits/pull/250) [`720f3c0`](https://github.com/crosshatch/traits/commit/720f3c0eb5a6ab1240398a3e7933f73e4478b4a6) - Say on standard error, the first time Traits runs for a user account, that it
  reports anonymous usage and how to turn that off.
  
  Telemetry now reports which agent called an MCP tool, as `traits.mcp.client`:
  one of a fixed list such as `claude-code` or `cursor`, or `other`. The name the
  client sent is never reported.

- [#261](https://github.com/crosshatch/traits/pull/261) [`9cbe5b8`](https://github.com/crosshatch/traits/commit/9cbe5b80f2dd8307601b017c9291648c71c24b1f) - Stop the path of a trait file from counting toward what a check judges by.
  Moving or renaming a trait no longer makes Traits decide its files again, and
  the decision model is no longer told where the trait file is. Because saved
  decisions were keyed with the path, the first check after upgrading decides
  every file again.

- [#251](https://github.com/crosshatch/traits/pull/251) [`47e4eef`](https://github.com/crosshatch/traits/commit/47e4eef09fcc95c7a31cb80a852f9b77ef2ccbcd) - Trim the documentation that ships with the package to what helps in using
  Traits, and correct the sharing page, which said that saved decisions survive
  moving a trait into a shared repository.

- [#245](https://github.com/crosshatch/traits/pull/245) [`c1fd591`](https://github.com/crosshatch/traits/commit/c1fd591f73cc63d80f39e42631622d106c1dc3c6) - Make setup problems easier to act on, above all when upgrading from 0.6 or
  earlier:
  
  - Traits that still use `requirement` or `applicability` are reported together,
    with a pointer to the migration steps in `SETUP.md`, instead of one
    `Expected no excess property` error each.
  - A missing or invalid `traits.json` is reported with the path of its JSON
    Schema instead of the whole schema.
  - When a provider rejects the credentials, the message says that they can come
    from a `.env` file as well as the environment.
  
  The JSON Schema for `traits.json` now rejects unknown settings, as Traits itself
  does, so editors flag a misspelled one. It also describes `models.decision` and
  `models.embedding` again. Scores in check reports are rounded to four decimals.

## 0.7.0

### Minor Changes

- [#117](https://github.com/crosshatch/traits/pull/117) [`c080fe4`](https://github.com/crosshatch/traits/commit/c080fe49bc408e92c6a11d5b0a7f4d8e32f97028) - Upgrading from 0.6 needs changes to the project. `SETUP.md`, which ships in the
  package, has the steps under "Coming from an earlier release", written so that a
  coding agent can follow them. When `traits.json` is missing, the setup message
  points the agent to that guide.
  
  - Traits needs Node.js 26 or later and Git 2.36 or later. On an older Node.js
    the command says so and exits with 3.
  - The MCP server starts with `traits mcp`. A bare `traits` no longer starts it,
    so update the command in each harness's MCP configuration.
  - The MCP tools `check_traits` and `derive_trait` are replaced by `check`,
    `reflect` and `proposeTraits`. Remove copies of the `traits` skill that name
    the old tools.
  - Configuration moves from `traits.ts` to `traits.json`. The decision model is
    named as `provider/model`, with `openai`, `openrouter` or `cloudflare` as the
    provider.
  - In each trait, `requirement` becomes `assertion` and `applicability` is
    removed. A trait is limited to some files with `path` and `content` filters.
  - Decisions are kept in `traits.sqlite` at the root of the main checkout instead
    of `.agents/traits/traits.sqlite`. Add `/traits.sqlite` and `/traits.sqlite-*`
    to the root `.gitignore`. The earlier database is not migrated.
  - The `traits run` and `traits reflection` commands are removed, and the package
    no longer exports a library API.
  - The package has no peer dependencies, so the `traits` command starts when run
    through `npx`, `pnpm dlx` or a global install. Remove `effect` and
    `@effect/platform-node` if the project had them only for Traits.

### Patch Changes

- [#117](https://github.com/crosshatch/traits/pull/117) [`c080fe4`](https://github.com/crosshatch/traits/commit/c080fe49bc408e92c6a11d5b0a7f4d8e32f97028) - Traits in places Git does not list for the project, such as submodules and
  packages in `node_modules`, are checked against only once enabled. The `acquire`
  MCP tool goes through them one at a time, showing what each duplicates and what
  it would flag, and saves each ruling in `traits-lock.json`, beside
  `traits.json`, with a digest of the definition. Rulings are saved grouped by
  directory, each file named without its `.md` and given `y` or `n` then the
  digest. `traits acquired status` lists them, and `traits acquired enable` and
  `traits acquired disable`, or `acquire` with a ruling that names no digest,
  change the ruling on one trait.
  
  A trait whose definition changes is left out until it is reviewed again, and
  `traits check --frozen` fails while any awaits review. The GitHub Action runs
  the check with `--frozen` unless its `frozen` input is `false`. A ruling on a
  trait that is gone from a place still there, or on a file that is now the
  project's own, is reported by a check and dropped from `traits-lock.json` by the
  next review.
  
  An approved proposal that saves a trait in a submodule enables it as it is
  saved, and the agent tells you that the change still has to be committed and
  pushed there, and the submodule staged in your project.

- [#117](https://github.com/crosshatch/traits/pull/117) [`c080fe4`](https://github.com/crosshatch/traits/commit/c080fe49bc408e92c6a11d5b0a7f4d8e32f97028) - `traits acquired verify` checks, before a commit, that rulings staged in
  `traits-lock.json` are on traits a fresh clone would get. When the staged
  rulings on a submodule's traits differ from the last commit's, it fails if that
  submodule has uncommitted changes, has a commit checked out that is not staged,
  or has one that is on none of its remote branches, and it names the command to
  run. It reads only local Git state, so it suits a pre-commit hook. It exits with
  `3` when it fails.

- [#117](https://github.com/crosshatch/traits/pull/117) [`c080fe4`](https://github.com/crosshatch/traits/commit/c080fe49bc408e92c6a11d5b0a7f4d8e32f97028) - `traits baseline` takes the codebase as it stands as the baseline: every file
  passes every trait without asking the decision model, for starting to use Traits
  in a codebase you trust. A baseline pass holds until the file, the trait's
  criteria or the decision model changes, and the usual check then applies.
  Baseline passes are listed by `inspect`. The GitHub Action's `baseline` input
  does the same for the decisions it saves, and `traits pull` brings that baseline
  to the local database.

- [#243](https://github.com/crosshatch/traits/pull/243) [`d504bf8`](https://github.com/crosshatch/traits/commit/d504bf83eddebae4d5209c48060b0e644ad289ca) - The `traits` command is published as a bundle that includes its dependencies.
  Installing it adds only `oxc-parser`, which has native code. The licenses of the
  bundled packages are in `dist/bin/licenses.md`.

- [#117](https://github.com/crosshatch/traits/pull/117) [`c080fe4`](https://github.com/crosshatch/traits/commit/c080fe49bc408e92c6a11d5b0a7f4d8e32f97028) - `traits check` checks the repository's files against its traits from the command
  line, from any subdirectory. Paths and a repeatable `--trait` flag narrow one
  run to some files and some traits. `--review` has the configured agent review
  suspicions for false positives and dismiss the ones it confirms, without editing
  files. `--verbose` shows every assessed segment with its scores. The command
  exits with 0 when nothing is suspicious, 1 when a suspicion remains or traits
  contradict each other, 2 when something could not be assessed and 3 when the
  setup has to be fixed.
  
  The CLI never edits code or traits. To have findings fixed, traits sharpened or
  tensions resolved, ask your own agent, connected to the Traits MCP server, which
  changes a trait only with your approval.

- [#117](https://github.com/crosshatch/traits/pull/117) [`c080fe4`](https://github.com/crosshatch/traits/commit/c080fe49bc408e92c6a11d5b0a7f4d8e32f97028) - `traits.json` takes `concurrency`, the number of files checked at once. It
  defaults to 8.

- [#117](https://github.com/crosshatch/traits/pull/117) [`c080fe4`](https://github.com/crosshatch/traits/commit/c080fe49bc408e92c6a11d5b0a7f4d8e32f97028) - `traits.json` accepts a `format` command. Traits pipes `traits-lock.json`
  through it whenever it saves a ruling, so the file is written once in the layout
  the project's formatter expects.

- [#241](https://github.com/crosshatch/traits/pull/241) [`ff967b4`](https://github.com/crosshatch/traits/commit/ff967b4e663f1b4279e7d0c5ac2eec10093d6c49) - `traits check` and `traits tensions` end with what the run's own requests cost,
  as far as the provider reports it: `openrouter` reports a price, while `openai`
  and `cloudflare` report only token counts, which `--verbose` shows. Traits does
  not cap what the decision model spends, so set a spending limit with your model
  provider.

- [#241](https://github.com/crosshatch/traits/pull/241) [`ff967b4`](https://github.com/crosshatch/traits/commit/ff967b4e663f1b4279e7d0c5ac2eec10093d6c49) - Traits ships its database migrations and no longer installs `drizzle-kit`. It
  records the database version in `traits.sqlite` and upgrades the file itself
  when a release changes its tables. An upgrade that fails leaves the database as
  it was. When Traits refuses a database, an agent can repair it with "Check the
  local databases" in `SETUP.md`.

- [#117](https://github.com/crosshatch/traits/pull/117) [`c080fe4`](https://github.com/crosshatch/traits/commit/c080fe49bc408e92c6a11d5b0a7f4d8e32f97028) - A check fails with a message saying what to fix when the decision model's
  provider turns every request away: the account is out of credits, the
  credentials are rejected, or the provider does not serve the configured model.
  The message names the environment variables or the configuration key involved,
  quotes what the provider said, and tells an agent what to ask the user for. The
  command exits with 3, and checks that finished before the failure stay saved. A
  check the provider rate limited, or whose request it rejected outright, is
  reported as incomplete for that reason.

- [#234](https://github.com/crosshatch/traits/pull/234) [`4e4814e`](https://github.com/crosshatch/traits/commit/4e4814e96850d5f3ee4216b611b9c9f991b873cd) - Traits recognizes TeamCity, Azure Pipelines, AWS CodeBuild, Bamboo and GoCD as
  continuous integration, though they do not set `CI`, and so does not prompt or
  show progress there. Setting `CI=false` turns this off.

- [#117](https://github.com/crosshatch/traits/pull/117) [`c080fe4`](https://github.com/crosshatch/traits/commit/c080fe49bc408e92c6a11d5b0a7f4d8e32f97028) - `disable` in `traits.json` lists globs over trait files that are not applied,
  whether the project's own or acquired ones, and `traits list traits` shows them
  under their own heading. `exclude` only removes files from checks: a trait file
  it covers still applies.

- [#117](https://github.com/crosshatch/traits/pull/117) [`c080fe4`](https://github.com/crosshatch/traits/commit/c080fe49bc408e92c6a11d5b0a7f4d8e32f97028) - `check`, `tensions` and `mcp` read the model's credentials from `.env` as well
  as from the environment, looking in the current directory, then the workspace
  root, then the root of the repository's main worktree. `--dotenv` names another
  file, which must exist. A variable already set in the environment takes
  precedence.

- [#117](https://github.com/crosshatch/traits/pull/117) [`c080fe4`](https://github.com/crosshatch/traits/commit/c080fe49bc408e92c6a11d5b0a7f4d8e32f97028) - `traits check` and the MCP server check the files Git tracks or would track in
  the repository. `include` in `traits.json` narrows them to the files and
  directories its globs match, and `exclude` wins over it. A pattern ending in
  `/`, such as `src/`, matches everything under that directory. Files that
  `.gitignore` ignores are always left out, so the `excludeGitignored` setting is
  gone. Files named `.env`, `traits.sqlite` or `traits.sqlite-*` are never
  checked, even when Git tracks them.

- [#117](https://github.com/crosshatch/traits/pull/117) [`c080fe4`](https://github.com/crosshatch/traits/commit/c080fe49bc408e92c6a11d5b0a7f4d8e32f97028) - The repository is also a GitHub Action, used as `crosshatch/traits@v0`, that
  checks a repository against its traits. It saves its decisions as a workflow
  artifact that later runs restore, so a run pays only for the files and traits
  that changed. The action is a thin wrapper around the CLI: it runs the `traits`
  the repository has installed, or installs the release its own revision belongs
  to, and `version` names another. `review` has the agent that `traits.json`
  configures review suspicions. The action does not install an agent, so install
  it in an earlier workflow step. `cache` and `cache-key` control the saved
  decisions.

- [#117](https://github.com/crosshatch/traits/pull/117) [`c080fe4`](https://github.com/crosshatch/traits/commit/c080fe49bc408e92c6a11d5b0a7f4d8e32f97028) - `traits list traits` shows selected trait definitions and `traits list files`
  shows files selected for checking. Each command prints a tree without calling
  the model.

- [#117](https://github.com/crosshatch/traits/pull/117) [`c080fe4`](https://github.com/crosshatch/traits/commit/c080fe49bc408e92c6a11d5b0a7f4d8e32f97028) - The MCP server checks through three tools. `check` checks files against traits
  and returns a report of suspicions, incomplete checks, uncertain findings and
  contradicting traits, with the guidance of each trait a suspicion violates. It
  takes `files` and `traits` to narrow one check, and `verbose` to include every
  assessed segment. Each suspicion carries an `id` and a `dismissible` flag under
  `metadata`. A reply carries `next`, with one short step for each of suspicions,
  contradictions and incomplete checks that the report holds, and a `warning` when
  the check was narrowed and so covers only part of the project.
  
  `dismiss` marks verified false positives from the latest check as passing, given
  each finding's `id` and evidence. It returns the accepted IDs and the `rejected`
  ones, each with a reason: `Stale`, `Duplicate`, `NotDismissible` or
  `Unreadable`. A dismissal holds until the file or the trait's criteria change.
  
  `inspect` reads the last successful check of the session again without reading
  files or asking the model. It filters by path, trait and location, and shows
  what a narrowed check was narrowed to.
  
  `dismiss` and `reflect` warn when files or traits changed since the latest
  check, naming them.

- [#202](https://github.com/crosshatch/traits/pull/202) [`7e91455`](https://github.com/crosshatch/traits/commit/7e91455d9301e2707493dbe4e711a7e873df76ab) - The MCP server has `disable` and `enable` tools. `disable` turns Traits off for
  a repository and its worktrees, hiding every tool but `enable`, and stays off
  across MCP restarts. Ask the agent for trait checking to turn it back on. The
  CLI is unaffected.

- [#117](https://github.com/crosshatch/traits/pull/117) [`c080fe4`](https://github.com/crosshatch/traits/commit/c080fe49bc408e92c6a11d5b0a7f4d8e32f97028) - A file that holds more than 128 KiB is not checked unless the `oversized`
  setting of `traits.json` covers it. `traits check` and the MCP `check` tool name
  each file left out in a warning, so that a lockfile or a generated artifact
  cannot run up model costs by accident. Add such a file to `oversized` to check
  it, or to `exclude` to leave it out. `traits baseline` leaves out the same
  files.

- [#117](https://github.com/crosshatch/traits/pull/117) [`c080fe4`](https://github.com/crosshatch/traits/commit/c080fe49bc408e92c6a11d5b0a7f4d8e32f97028) - A file that fits in 4,000 tokens is checked whole. A larger file is cut at the
  boundaries of its own units, such as top-level statements, Markdown blocks and
  configuration sections, and consecutive units are joined up to that size. A
  check asks a separate question for each trait and segment while sharing excerpts
  across the questions of one request. Requests are sized to the model's limits
  and split automatically when a provider rejects one.
  
  A finding covers its segment, often the whole file, and so does its dismissal.
  Segment ranges have one-based lines and UTF-16 columns, with an inclusive start
  and an exclusive end.

- [#117](https://github.com/crosshatch/traits/pull/117) [`c080fe4`](https://github.com/crosshatch/traits/commit/c080fe49bc408e92c6a11d5b0a7f4d8e32f97028) - `traits prune` deletes every saved assessment and trait comparison that a check
  of the current checkout would not reuse: those of files that are no longer
  checked, of decision models other than the configured one, of earlier versions
  of files and of criteria that no trait holds now. `--dry-run` prints the counts
  without deleting anything.

- [#117](https://github.com/crosshatch/traits/pull/117) [`c080fe4`](https://github.com/crosshatch/traits/commit/c080fe49bc408e92c6a11d5b0a7f4d8e32f97028) - `traits pull` downloads the newest decisions that the GitHub Action saved for
  the repository. It adds file assessments and trait comparisons to the local
  `traits.sqlite`, preserving local decisions and dismissals. It uses the GitHub
  CLI and its sign-in. `--cache-key` selects the decisions of an action with a
  `cache-key` other than `default`.

- [#117](https://github.com/crosshatch/traits/pull/117) [`c080fe4`](https://github.com/crosshatch/traits/commit/c080fe49bc408e92c6a11d5b0a7f4d8e32f97028) - Traits are adopted through three MCP tools. `reflect` screens a summary of each
  message for a lasting preference, compares it with every existing trait and
  returns up to ten that it may repeat, contradict or refine, with the steps for
  the calling agent to draft the change from the conversation in `next`. The agent
  calls it alongside the first step of its work and mentions it only when there is
  a trait to propose or something needs your attention.
  
  `proposeTraits` takes one to four drafted changes. A new trait has only `after`,
  with a `directory`. A change to existing traits lists the trait files it
  replaces in `before` and their complete replacements in `after`, so a proposal
  can revise, merge, split or remove traits as well as add one. Each trait a
  change would write is compared with every trait the change keeps. A change in
  tension is not put to you yet: the result lists the tensions, and the agent
  passes the change back as `{ change, alternatives }` with one to three
  alternatives that settle them. You then decide on each change separately,
  picking an alternative, keeping both traits or skipping. The agent asks with its
  question UI, and `"elicitation": "form"` in `traits.json` asks in one MCP form
  where the client supports them. A proposal that would save a trait in a
  directory Git ignores, such as `node_modules`, is refused before you are asked.
  
  `evolve` saves an approved change, given unchanged with its `reason`, the
  `expected` file versions and the `dismissals` for pairs you chose to keep. It
  rejects the change if a file changed since it was proposed. Agents that Traits
  starts do not see these tools.

- [#117](https://github.com/crosshatch/traits/pull/117) [`c080fe4`](https://github.com/crosshatch/traits/commit/c080fe49bc408e92c6a11d5b0a7f4d8e32f97028) - `agent` in `traits.json` names the agent Traits starts for
  `traits check --review`. It only reads and never edits files. It is a preset
  name, `opencode`, `claude` or `codex`, or
  `{ "preset": "...", "args": [...], "timeout": "..." }`, which runs a preset with
  extra arguments and an optional time limit, such as to pass the agent a model.
  Any other harness is a custom command,
  `{ "command": "...", "args": [...], "timeout": "..." }`. The prompt goes to
  standard input unless a standalone `{prompt}` argument takes its place.

- [#241](https://github.com/crosshatch/traits/pull/241) [`ff967b4`](https://github.com/crosshatch/traits/commit/ff967b4e663f1b4279e7d0c5ac2eec10093d6c49) - Before the decision model is asked anything, a check verifies its setup: that
  `traits.json` can be read and is valid, that the environment holds the
  credentials of the decision model's provider, that the local database can be
  opened and that every trait file is valid. The credentials are `OPENAI_API_KEY`
  for `openai`, `OPENROUTER_API_KEY` for `openrouter`, and `CLOUDFLARE_ACCOUNT_ID`
  with `CLOUDFLARE_API_TOKEN` for `cloudflare`. When something is wrong,
  `traits check` exits with 3 and says what to fix, naming the JSON Schema or the
  variables involved, so that an agent can fix the setup. The MCP server reports
  the same problems in its instructions when it starts.

- [#241](https://github.com/crosshatch/traits/pull/241) [`ff967b4`](https://github.com/crosshatch/traits/commit/ff967b4e663f1b4279e7d0c5ac2eec10093d6c49) - `SETUP.md` ships in the package, written so that a coding agent can follow it.
  It covers a new project and the MCP configuration of Claude Code, Codex, Grok
  Build (formerly Cursor), OpenCode, GitHub Copilot CLI and T3 Code.

- [#189](https://github.com/crosshatch/traits/pull/189) [`6cd2629`](https://github.com/crosshatch/traits/commit/6cd2629b202cf1b17622b9fa944668269679010d) - `traits check` and `traits baseline` take `--snapshot directory`, which saves
  the decisions of the run's database as a `traits.sqlite` in that directory when
  the run added or changed any. The directory has to differ from the one that
  holds the live database.

- [#117](https://github.com/crosshatch/traits/pull/117) [`c080fe4`](https://github.com/crosshatch/traits/commit/c080fe49bc408e92c6a11d5b0a7f4d8e32f97028) - Traits keeps its decisions in a local SQLite database, `traits.sqlite`, at the
  root of the main checkout, which linked worktrees share. Keep `traits.sqlite`
  out of version control. Each decision is saved as the model returns it, so an
  interrupted run keeps what it completed and the next run asks only for the rest.
  
  A decision is saved under the file's path and content, the trait file's path,
  the trait's criteria, which are its subject, assertion, purpose and body, and
  the configured `provider/model`. Decisions for earlier versions of a file, trait
  or model are kept, so switching back to one does not ask again. Changing a
  trait's name or filters keeps its saved decisions and dismissals. Moving or
  renaming a trait file asks the model again about every file the trait applies to
  and ends its dismissals.

- [#117](https://github.com/crosshatch/traits/pull/117) [`c080fe4`](https://github.com/crosshatch/traits/commit/c080fe49bc408e92c6a11d5b0a7f4d8e32f97028) - A check reports suspicions: likely violations that your agent verifies, fixing
  the confirmed ones and dismissing false positives. For each trait and segment
  the decision model gives the probabilities of `conforming`, `violating` and
  `not-applicable`, from which Traits derives an applicability and a conformance
  score.
  
  `threshold` in `traits.json` is one pair of cutoffs for both scores,
  `[0.45, 0.55]` by default. A conformance below the lower cutoff is a suspicion.
  A score between the cutoffs is uncertain: the CLI and `report.uncertain` in MCP
  reports group such segments by trait, each saying whether the applicability or
  the conformance was uncertain. Uncertain findings do not fail the check or
  trigger reviews, and equal cutoffs such as `[0.6, 0.6]` turn them off. Changing
  the threshold reuses saved scores.

- [#117](https://github.com/crosshatch/traits/pull/117) [`c080fe4`](https://github.com/crosshatch/traits/commit/c080fe49bc408e92c6a11d5b0a7f4d8e32f97028) - Traits reports anonymous traces of its own work: the steps of a run, how long
  they took, the kind of error they ended with and where in Traits' code it came
  from, never what it said, the model used and its token counts, a random
  installation identifier, which cloud sandbox it ran in when it recognizes one, a
  SHA-256 digest of the address of the Git `origin` remote, never the address, how
  many processors and how much memory the machine has, and the Traits, Node.js and
  operating system versions. Nothing of the project's contents is reported. Turn
  it off with `traits telemetry disable` or `DO_NOT_TRACK=1`. The
  `traits telemetry` commands work outside a Git repository. See
  `docs/telemetry.md`.

- [#241](https://github.com/crosshatch/traits/pull/241) [`ff967b4`](https://github.com/crosshatch/traits/commit/ff967b4e663f1b4279e7d0c5ac2eec10093d6c49) - Traits can be kept anywhere in the repository: the `.md` files directly in any
  directory whose name ends in `traits`, such as `.agents/traits/` or
  `pkg/api.traits/`. Only files Git tracks or would track are found.
  
  A trait's frontmatter holds `name`, `purpose`, `subject` and `assertion`. `path`
  globs and `content` regular expressions limit the files it is checked against. A
  trait without an `assertion` only guides. Trait files are checked like any other
  file, so a trait whose `path` matches trait files, a metatrait, checks how
  traits are written. A check validates every trait file before asking the model
  anything and exits with 3 when one is invalid.

- [#117](https://github.com/crosshatch/traits/pull/117) [`c080fe4`](https://github.com/crosshatch/traits/commit/c080fe49bc408e92c6a11d5b0a7f4d8e32f97028) - `traits tensions` finds traits that duplicate, contradict or overlap one
  another. Every trait is compared with every other by the decision model, and the
  answers are saved in `traits.sqlite`, so a later run asks only about traits that
  changed. Predictions at or below 50% are reported as uncertain, and `--verbose`
  shows saved dismissals. The command exits with 1 when tensions remain and 2 when
  some pairs could not be compared.
  
  A check makes the same comparison before it assesses files. Neither trait of a
  contradicting pair is checked until the contradiction is resolved or dismissed:
  the pairs are listed in `report.contradictions` and in CLI output, and
  `traits check` exits with 1. A check that stops during comparison reuses the
  saved comparisons on retry, and pairs the model leaves unanswered make the check
  incomplete, counted in `report.incompleteComparisons`.

- [#117](https://github.com/crosshatch/traits/pull/117) [`c080fe4`](https://github.com/crosshatch/traits/commit/c080fe49bc408e92c6a11d5b0a7f4d8e32f97028) - The package ships `traits.schema.json`, a JSON Schema for `traits.json`. Name it
  in the `$schema` field, for example as
  `./node_modules/traits/traits.schema.json`, to get completion and validation in
  your editor.

- [#117](https://github.com/crosshatch/traits/pull/117) [`c080fe4`](https://github.com/crosshatch/traits/commit/c080fe49bc408e92c6a11d5b0a7f4d8e32f97028) - Traits checks npm for updates in the background. When the cached release is
  later than the version running, `check` says which version to update to on
  standard error, and the MCP server says so in its instructions, and both carry
  on with the checks. A slow registry never delays a command.

## 0.6.1

### Patch Changes

- [#175](https://github.com/crosshatch/traits/pull/175)
  [`805ed0d`](https://github.com/crosshatch/traits/commit/805ed0dcfee59f57b7d17b15238435feccd8eb68) -
  Start without reinstalling when pnpm 10 or later reports that the checkout's
  dependencies are current, so root lifecycle scripts such as `preinstall` no
  longer rerun at each launch. Fresh and outdated checkouts still install first.

## 0.6.0

### Minor Changes

- [#167](https://github.com/crosshatch/traits/pull/167)
  [`42579b8`](https://github.com/crosshatch/traits/commit/42579b8a6f6d9063154d7c0026cf61113babd4a6) -
  Upgrade `effect` and `@effect/platform-node` to `^4.2.0` before updating
  Traits. Restore `check_traits` exclusions and skip `.git`, `.worktrees`, and
  `node_modules` even with Git filtering disabled. Check matched paths and
  symlink targets before reading files or calling the decision model.

### Patch Changes

- [#169](https://github.com/crosshatch/traits/pull/169)
  [`07e45b9`](https://github.com/crosshatch/traits/commit/07e45b9e2eb5daafbad03e7eb42737fdd37d2d91) -
  Keep `derive_trait` usable when an MCP client cancels or fails its approval
  form. The tool now returns `ApprovalRequired` instead of an internal error, so
  the agent can ask in conversation and retry with `approved: true`.

- [#170](https://github.com/crosshatch/traits/pull/170)
  [`7b4adf4`](https://github.com/crosshatch/traits/commit/7b4adf4b15a9661a270e70955ee0cf0a3a2e9b95) -
  Keep `check_traits` findings when part of a file is too large to assess. The
  report lists the skipped sections under `unassessed` instead of failing the
  whole check.

- [#171](https://github.com/crosshatch/traits/pull/171)
  [`f479cb1`](https://github.com/crosshatch/traits/commit/f479cb13f584f4fa17d25e8ac47b2fb1c5818fb7) -
  Retry decision model requests that hit a provider's rate limit instead of
  failing the whole check or derivation. Retries wait as long as the provider
  asks, up to one minute each, and stop after five.

## 0.5.17

### Patch Changes

- [#112](https://github.com/crosshatch/traits/pull/112)
  [`4640f43`](https://github.com/crosshatch/traits/commit/4640f4300cd57412da39bc6f8396c9348de63b53) -
  Allow multiple Traits MCP servers in one worktree, so concurrent agents no
  longer fail with "A Traits MCP server already owns". Each server keeps a
  private in-memory trait index, and trait writes are compare-and-swap commits
  serialized by SQLite's write lock on the shared worktree database: a write
  based on a trait another agent has since changed is rejected, and
  `derive_trait` asks for fresh approval instead of overwriting it.

## 0.5.16

### Patch Changes

- [#109](https://github.com/crosshatch/traits/pull/109)
  [`0d32864`](https://github.com/crosshatch/traits/commit/0d32864b95b8633e44752bea58d078f4827b6668) -
  Apply `TraitsConfig.excludes` and the built-in Git metadata and nested
  worktree exclusions to `check_traits` by resolving them against the
  `traits.ts` directory, matching the absolute include patterns they filter.

## 0.5.15

### Patch Changes

- [#104](https://github.com/crosshatch/traits/pull/104)
  [`90b22a5`](https://github.com/crosshatch/traits/commit/90b22a5a52bacdd61dc695e36f546e05ef8aef1b) -
  Restore proactive trait derivation for reusable user feedback and approved
  idioms, including cross-turn preferences and uncertain existing coverage,
  while preserving approval safeguards.

  Update workspace dependencies and migrate cryptography and MCP registration to
  Effect 4.1.2.

## 0.5.14

### Patch Changes

- [#99](https://github.com/crosshatch/traits/pull/99)
  [`ecce011`](https://github.com/crosshatch/traits/commit/ecce0114e28f29e5a53ab72a83b427c33539ddec) -
  Preserve approval for unchanged trait actions after unrelated store changes.
  Reassess relationships before saving and request fresh consent only when the
  proposal or displayed action changes. Serialize derivations per store so
  concurrently approved independent proposals can all be saved.

## 0.5.13

### Patch Changes

- [#97](https://github.com/crosshatch/traits/pull/97)
  [`dd0c930`](https://github.com/crosshatch/traits/commit/dd0c930a58f0d168251e0b76fab7c428f9749aab) -
  Preserve independent pending trait proposals so approving one does not
  invalidate another merely because it was proposed later. Continue requiring
  fresh approval when the proposal or trait store changes.

## 0.5.12

### Patch Changes

- [#94](https://github.com/crosshatch/traits/pull/94)
  [`dd98ae1`](https://github.com/crosshatch/traits/commit/dd98ae13e4e65cc28f6611e8377ed4626691c35b) -
  Stop configuring and recommending the optional reflection MCP server during
  standard Traits setup.

## 0.5.11

### Patch Changes

- [#91](https://github.com/crosshatch/traits/pull/91)
  [`e6d6034`](https://github.com/crosshatch/traits/commit/e6d603480cfe3d892e4eab8edbe976998f98d9df) -
  Store the shared trait index and reflection data at
  `.agents/traits/traits.sqlite`. Document a colocated `.gitignore` for the
  database and SQLite sidecar files.

- [#91](https://github.com/crosshatch/traits/pull/91)
  [`e6d6034`](https://github.com/crosshatch/traits/commit/e6d603480cfe3d892e4eab8edbe976998f98d9df) -
  Consolidate shared MCP workflow instructions and shorten tool descriptions and
  the agent skill. Preserve approval, scope, remediation, and recovery guidance
  while removing duplicated prose and internal implementation details.

- [#91](https://github.com/crosshatch/traits/pull/91)
  [`e6d6034`](https://github.com/crosshatch/traits/commit/e6d603480cfe3d892e4eab8edbe976998f98d9df) -
  Hydrate the trait index after watcher readiness to avoid a duplicate startup
  scan. Cache exact unchanged evaluations with bounded capacity and expiry, and
  isolate each tool invocation in its own root trace.

- [#91](https://github.com/crosshatch/traits/pull/91)
  [`e6d6034`](https://github.com/crosshatch/traits/commit/e6d603480cfe3d892e4eab8edbe976998f98d9df) -
  Return compact, file-grouped check reports with shared trait definitions,
  source chunks, and full-file snapshot revisions. The check_traits success
  response is now { traits, files } instead of a flat evaluation array.
  Assessments and review coverage are preserved; the raw TraitEvaluation API
  remains unchanged.

- [#91](https://github.com/crosshatch/traits/pull/91)
  [`e6d6034`](https://github.com/crosshatch/traits/commit/e6d603480cfe3d892e4eab8edbe976998f98d9df) -
  Run the default Traits MCP server directly in the CLI process. Scope the local
  collector outside the server and exporters so shutdown flushes telemetry
  before closing the collector. Keep external-command execution on `traits run`.

- [#91](https://github.com/crosshatch/traits/pull/91)
  [`e6d6034`](https://github.com/crosshatch/traits/commit/e6d603480cfe3d892e4eab8edbe976998f98d9df) -
  Simplify local telemetry to JSON-only OTLP ingestion and individual span/log
  rows with complete record and resource/scope JSON. Replace inspection filters
  with the reflection MCP SQL query tool, returning JSON rows. Remove protobuf
  decoding and descriptor generation. Retain legacy export batches without
  migrating them.

- [#91](https://github.com/crosshatch/traits/pull/91)
  [`e6d6034`](https://github.com/crosshatch/traits/commit/e6d603480cfe3d892e4eab8edbe976998f98d9df) -
  Update workspace dependencies with compatible version ranges, including Effect
  4.0.6 and the latest Drizzle release candidates. Adapt error schemas and
  tooling to the updated Effect checks, preserving existing error payloads.

- [#91](https://github.com/crosshatch/traits/pull/91)
  [`e6d6034`](https://github.com/crosshatch/traits/commit/e6d603480cfe3d892e4eab8edbe976998f98d9df) -
  Add telemetry subcommands to the traits CLI to collect child-process OTLP
  traces and logs in a worktree-local SQLite database, with a required section
  ID for grouping script runs and SQL queries for listing, searching, and
  filtering stored telemetry.

- [#91](https://github.com/crosshatch/traits/pull/91)
  [`e6d6034`](https://github.com/crosshatch/traits/commit/e6d603480cfe3d892e4eab8edbe976998f98d9df) -
  Name the local telemetry API reflection, with implementation under
  `traits/reflection/` and shared storage at `.agents/traits/traits.sqlite`.

- [#91](https://github.com/crosshatch/traits/pull/91)
  [`e6d6034`](https://github.com/crosshatch/traits/commit/e6d603480cfe3d892e4eab8edbe976998f98d9df) -
  Replace the SQL query CLI command with `traits reflection`, a separate stdio
  MCP server exposing only the query tool. It accepts SQL and returns JSON rows
  from the worktree database without loading trait model configuration.

- [#91](https://github.com/crosshatch/traits/pull/91)
  [`e6d6034`](https://github.com/crosshatch/traits/commit/e6d603480cfe3d892e4eab8edbe976998f98d9df) -
  Simplify command execution using Effect's scoped process spawner. Preserve
  normal child exit codes and keep the collector alive during child cleanup.
  Interruption uses standard SIGTERM process-group cleanup instead of exact
  signal forwarding and re-emission. Inline run implementation into its CLI
  command.

- [#91](https://github.com/crosshatch/traits/pull/91)
  [`e6d6034`](https://github.com/crosshatch/traits/commit/e6d603480cfe3d892e4eab8edbe976998f98d9df) -
  Rename the identifier payload field on TraitNotFoundError and
  TraitAlreadyExistsError from name to traitName, preserving Error.name for the
  error type. Consumers of these error payloads should read traitName instead.

- [#91](https://github.com/crosshatch/traits/pull/91)
  [`e6d6034`](https://github.com/crosshatch/traits/commit/e6d603480cfe3d892e4eab8edbe976998f98d9df) -
  Launch the Traits MCP server with reflection for worktree-local traces and
  logs, and document CLI inspection for bottlenecks and errors.

  Use standard OTEL environment configuration instead of the custom OTLP
  endpoint flag.

- [#91](https://github.com/crosshatch/traits/pull/91)
  [`e6d6034`](https://github.com/crosshatch/traits/commit/e6d603480cfe3d892e4eab8edbe976998f98d9df) -
  Bundle telemetry ingestion and inspection into the traits package and CLI.
  Bare traits starts the instrumented MCP server; run and reflection handle
  telemetry without loading model configuration. Use one worktree-local SQLite
  database and complete Drizzle schema for trait definitions, runs, spans, and
  logs, preserving existing telemetry at its current path. Consolidate telemetry
  tests into the Traits suite and remove the standalone telemetry package.

- [#91](https://github.com/crosshatch/traits/pull/91)
  [`e6d6034`](https://github.com/crosshatch/traits/commit/e6d603480cfe3d892e4eab8edbe976998f98d9df) -
  Launch package-manager command shims through cmd.exe on Windows. Inline OTLP
  record ingestion into the receiver. Improve cross-platform test shutdown,
  startup-failure diagnostics, and temporary libSQL database cleanup, and
  reapply Effect tooling patches in the latest-dependency CI job.

## 0.5.10

### Patch Changes

- [#85](https://github.com/crosshatch/traits/pull/85)
  [`eb1dd94`](https://github.com/crosshatch/traits/commit/eb1dd94b30d6c0d996e728a9ba212a03eb78693b) -
  Index Markdown traits in a disposable local libSQL database through Drizzle's
  Effect driver, with startup schema push and database-only runtime reads.

  Populate the fresh index during project initialization and automatically
  synchronize external Markdown edits and approved schema repairs with a scoped,
  debounced directory watcher. Rebuilds validate all files before
  transactionally replacing rows. Mutations perform explicit SQL
  insert/update/delete alongside atomic Markdown publication and finish
  write-through before returning. Dirty or failed synchronization is retried
  before reads; clean reads use SQLite only. Watcher failures are reported and
  retried without a model-facing refresh tool.

  Allow `decisionConcurrency: "unbounded"` to disable the decision request
  limit.

  Reject a second MCP server for the same canonical trait directory using an
  OS-backed SQLite ownership lock, automatically released on process exit.

  Return unexpected handler failures and defects as declared MCP tool errors
  while preserving domain recovery messages and cancellation. Use a single
  declared tool-error envelope instead of separately classifying and encoding
  domain errors.

  Omit absent optional fields when reconstructing cached traits so MCP findings
  remain JSON-compatible instead of failing structured-result serialization.

  Scope post-save reviews to the current task, document checkpoint-based
  verification, and reuse unchanged pending approval assessments while requiring
  fresh consent after proposal or store changes.

  Resolve project paths once and inject them into storage, locking, and
  configuration so subdirectory launches use the correct worktree root.

  Consolidate advisory guidance into Markdown context, removing the separate
  domain/tool/database field. Reject outdated frontmatter for consent-based
  migration instead of silently converting legacy guidance on read.

  Use bounded repository decision concurrency and preserve native
  transport-error diagnostics before AI-provider error conversion.

  Use Effect's standard cause formatting and source-level Redacted values
  instead of custom recursive diagnostic formatting and heuristic secret
  scrubbing.

  Recognize reasoned, exact-name trait exceptions in leading single-line HTML
  comments as well as line-comment headers, while rejecting malformed or late
  directives.

## 0.5.9

### Patch Changes

- [#80](https://github.com/crosshatch/traits/pull/80)
  [`e7bbd5a`](https://github.com/crosshatch/traits/commit/e7bbd5aa7a872116a276fae7053ead2c1b2aeb41) -
  Recommend OpenRouter as the default provider for decisions and language
  generation, with separate TypeSafe and OpenAI providers as an advanced option.

- [#79](https://github.com/crosshatch/traits/pull/79)
  [`699c4f7`](https://github.com/crosshatch/traits/commit/699c4f7f190390656e83c3e36683584a8cb7c696) -
  Include the README in the published package.

## 0.5.8

### Patch Changes

- [#72](https://github.com/crosshatch/traits/pull/72)
  [`e6fdfb9`](https://github.com/crosshatch/traits/commit/e6fdfb90a4d673211ccb2a578ee3365ebfe3bdbb) -
  Replace body-centric traits with required subject, requirement, and purpose
  fields, optional natural-language applicability and guidance, and optional
  Markdown context. Reject unsupported frontmatter instead of silently
  discarding it.

  This changes the stored format and SDK/MCP contracts. Explicitly migrate older
  collections to the new fields and reconnect the MCP server. Parse errors
  provide migration guidance without rewriting files. `derive_trait` now accepts
  a complete trait object as `proposedTrait`; `check_traits` optionally accepts
  invocation circumstances.

  Stored-trait parse errors now direct clients to request developer consent
  before repairing the affected store, validate repaired traits, and retry the
  blocked operation without restarting the server. Diagnostics distinguish
  schema mismatches from malformed documents and require clarification for
  ambiguous repairs.

- [#73](https://github.com/crosshatch/traits/pull/73)
  [`5365a85`](https://github.com/crosshatch/traits/commit/5365a85f5e47e90444aa7cd46c254143ff822f22) -
  Allow compatible Effect 4.x releases in peer dependencies.

## 0.5.7

### Patch Changes

- [#67](https://github.com/crosshatch/traits/pull/67)
  [`76b6023`](https://github.com/crosshatch/traits/commit/76b6023dc4fc1b50745709ea8aba2eed4793576d) -
  Make whole-project trait checks an explicit completion requirement after
  creating, updating, or resolving traits. Align returned instructions, tool
  descriptions, MCP server instructions, and bundled skill documentation while
  preserving approval safeguards and keeping checks agent-driven.

## 0.5.6

### Patch Changes

- [#65](https://github.com/crosshatch/traits/pull/65)
  [`cc2f69e`](https://github.com/crosshatch/traits/commit/cc2f69e9645515eb8c0d4da6ff63bee3134c612b) -
  Return explicit project-wide review and remediation instructions after
  creating, updating, or resolving traits.

## 0.5.5

### Patch Changes

- [#60](https://github.com/crosshatch/traits/pull/60)
  [`bf32233`](https://github.com/crosshatch/traits/commit/bf322334f96722e23488ef6968e0b21938679229) -
  Accept caller-supplied applicability metadata without an extra model call.
  Include it in relationship checks and approval previews, and prevent stale
  applicability from surviving clarification or reconciliation.

  Group domain applicability and extension metadata into explicit objects. The
  derive tool accepts a complete applicability object; Markdown encoding and
  decoding handle flat frontmatter at the storage boundary.

## 0.5.4

### Patch Changes

- [#56](https://github.com/crosshatch/traits/pull/56)
  [`8ebd418`](https://github.com/crosshatch/traits/commit/8ebd4188eb9a8d81d151df6f44d7a36348968767) -
  Expose configuration-error fallbacks as derive_trait and check_traits with
  their normal descriptions and parameters so clients surface startup failures.
  Include instructions to retry the identical trait derivation after fixing
  configuration and restarting the server.

## 0.5.3

### Patch Changes

- [#54](https://github.com/crosshatch/traits/pull/54)
  [`e9a5b1d`](https://github.com/crosshatch/traits/commit/e9a5b1d4e3b4de05f9c40ae2c806b430ca586ade) -
  Keep the MCP connection alive after configuration failures and expose an
  actionable diagnostic tool with restart instructions.

  Report stored trait parsing failures with original diagnostics and
  instructions to migrate all traits to the installed schema without stopping
  the MCP server.

## 0.5.2

### Patch Changes

- [#33](https://github.com/crosshatch/traits/pull/33)
  [`6cf5efb`](https://github.com/crosshatch/traits/commit/6cf5efbe46ba29dfa95e59009e334ef0d1124134) -
  Batch independent trait assessments against shared source chunks to reduce
  decision-model requests and repeated source tokens. Bound batches by question
  count and UTF-8 size while preserving name mapping, per-trait results, and
  semaphore-limited HTTP concurrency. Fail oversized inputs and incomplete
  provider answers explicitly instead of truncating or silently skipping checks.

- [#30](https://github.com/crosshatch/traits/pull/30)
  [`e624bdc`](https://github.com/crosshatch/traits/commit/e624bdcfe77a7eb265a0627f9b9d8e409daca1be) -
  Allow configuring decision model concurrency with an optional
  decisionConcurrency setting that defaults to 4. Apply configuration defaults
  during schema decoding.

- [#33](https://github.com/crosshatch/traits/pull/33)
  [`6cf5efb`](https://github.com/crosshatch/traits/commit/6cf5efbe46ba29dfa95e59009e334ef0d1124134) -
  Construct complete trait records directly with their schema constructor and
  explicit unique names, without an identifier-generating wrapper.

- [#33](https://github.com/crosshatch/traits/pull/33)
  [`6cf5efb`](https://github.com/crosshatch/traits/commit/6cf5efbe46ba29dfa95e59009e334ef0d1124134) -
  Define intrinsic error messages on their error types instead of repeating them
  at construction sites. Messages are class overrides, not constructor fields.
  Tool response schemas retain encoded messages and structured diagnostic
  fields.

- [#33](https://github.com/crosshatch/traits/pull/33)
  [`6cf5efb`](https://github.com/crosshatch/traits/commit/6cf5efbe46ba29dfa95e59009e334ef0d1124134) -
  Extract generic schema-driven YAML envelope parsing and serialization into
  _util/Frontmatter. Parsing requires `{ text, path }` and preserves schema
  decoding services. Trait.parse now requires a diagnostic path; document errors
  use generic MissingFrontmatterError, UnterminatedFrontmatterError, and
  InvalidYamlError tags.

- [#33](https://github.com/crosshatch/traits/pull/33)
  [`6cf5efb`](https://github.com/crosshatch/traits/commit/6cf5efbe46ba29dfa95e59009e334ef0d1124134) -
  Use descriptive kebab-case names without redundant trait- prefixes for trait
  frontmatter and name-only filenames. Update naming validation, model guidance,
  examples, and migration instructions. Migrate the repository's saved names and
  name-based ignores while preserving trait bodies.

- [#33](https://github.com/crosshatch/traits/pull/33)
  [`6cf5efb`](https://github.com/crosshatch/traits/commit/6cf5efbe46ba29dfa95e59009e334ef0d1124134) -
  Use a provider-compatible structured response for reconciliation extension
  metadata and retain omitted metadata when replacing a single original trait.
  Keep coverage checks focused and explicitly opt-in, using the real decision
  model instead of predetermined model-answer mocks without broad end-to-end
  workflow coverage.

- [#33](https://github.com/crosshatch/traits/pull/33)
  [`6cf5efb`](https://github.com/crosshatch/traits/commit/6cf5efbe46ba29dfa95e59009e334ef0d1124134) -
  Match file-scoped trait ignore directives by exact unique trait name. Use a
  name-based exception in the CLI launcher and document rename behavior and
  migration guidance.

- [#33](https://github.com/crosshatch/traits/pull/33)
  [`6cf5efb`](https://github.com/crosshatch/traits/commit/6cf5efbe46ba29dfa95e59009e334ef0d1124134) -
  Simplify assessment result construction by removing per-result Effects and
  spans. Keep batch-level tracing, assessment output, request limits, and
  concurrency unchanged. Remove the unused single-trait evaluate helper; use
  evaluateAll with a one-element array.

- [#33](https://github.com/crosshatch/traits/pull/33)
  [`6cf5efb`](https://github.com/crosshatch/traits/commit/6cf5efbe46ba29dfa95e59009e334ef0d1124134) -
  Replace generic trait parsing and synthetic storage failures with
  situation-specific tagged errors carrying actionable file, trait name, and
  YAML position context. Add contextual assessment-size and Git-listing
  failures, preserve native operational and validation errors, and expose
  concrete failure schemas through both MCP tools. Return declared failures as
  encoded MCP errors so context is not reduced to message text, while keeping
  provider request metadata private.

- [#33](https://github.com/crosshatch/traits/pull/33)
  [`6cf5efb`](https://github.com/crosshatch/traits/commit/6cf5efbe46ba29dfa95e59009e334ef0d1124134) -
  Support YAML frontmatter in traits, exposing when, MIME, and skip metadata
  with unique descriptive kebab-case names as identities. Use name-only Markdown
  filenames in the filesystem adapter; the storage service uses names
  independently of its backend and preserves full trait metadata.

  Independently verify full coverage against saved bodies and applicability
  metadata before returning Covered. Route coverage gaps through approval-gated
  reconciliation and preserve metadata in generated replacements.

- [#33](https://github.com/crosshatch/traits/pull/33)
  [`6cf5efb`](https://github.com/crosshatch/traits/commit/6cf5efbe46ba29dfa95e59009e334ef0d1124134) -
  Declare stored, frontmatter, and generated trait schemas from shared field
  definitions using Effect VariantSchema. Use the named generated schema for
  reconciliation instead of deriving field subsets inside the tool flow.

- [#53](https://github.com/crosshatch/traits/pull/53)
  [`7f57812`](https://github.com/crosshatch/traits/commit/7f57812449b0a0e8ad2d102687fe0a363264a009) -
  Store optional BAD-to-GOOD diff examples separately from trait bodies,
  serialize them as fenced diffs after frontmatter, and include them in trait
  derivation and approval.

- [#52](https://github.com/crosshatch/traits/pull/52)
  [`0ccdabb`](https://github.com/crosshatch/traits/commit/0ccdabb7cae2df20f5b92db66ce0a1424a1f8230) -
  Use unique trait names as canonical identity instead of UUIDs. Store traits as
  `<name>.md` without an `id` frontmatter field, select focused reviews with
  `traitNames`, and match ignore directives by exact name. Reject duplicate
  names and protect unaffected traits during reconciliation. See
  MIGRATE_TRAITS.md for migrating existing collections and references.

## 0.5.1

### Patch Changes

- [#22](https://github.com/crosshatch/traits/pull/22)
  [`efd68c2`](https://github.com/crosshatch/traits/commit/efd68c29c9b67a5a7f331980f5fcc66f5c54f1d7) -
  Install checkout dependencies before starting the CLI and support targeted
  `traits-ignore-file` exceptions during file reviews.

- [#17](https://github.com/crosshatch/traits/pull/17)
  [`e331b3a`](https://github.com/crosshatch/traits/commit/e331b3abe41eb3bf6077f6f3d0b7cace2dc34290) -
  Remove the init command in favor of agent-guided setup. The setup prompt
  points to a canonical guide covering consumer-specific package-manager
  configuration, provider selection, agent-specific skill placement, and MCP
  connection.

## 0.5.0

### Minor Changes

- [#11](https://github.com/crosshatch/traits/pull/11)
  [`3af6084`](https://github.com/crosshatch/traits/commit/3af60845210600bc9ea31c7d9a40b6305c4c84f7) -
  Initial release of the Traits MCP server, SDK, and init CLI.

### Patch Changes

- [#13](https://github.com/crosshatch/traits/pull/13)
  [`3516acd`](https://github.com/crosshatch/traits/commit/3516acdec2be9be9d0cccd8cd53c976fc90abc1d) -
  Exclude Git-ignored files by default, refreshing ignore rules on each check.
  Untracked files do not need to be added to Git to be evaluated.
  Already-tracked files remain eligible even if ignore rules match them. Set
  excludeGitignored: false to opt out.

- [#13](https://github.com/crosshatch/traits/pull/13)
  [`3516acd`](https://github.com/crosshatch/traits/commit/3516acdec2be9be9d0cccd8cd53c976fc90abc1d) -
  Keep init focused on creating configuration and print explicit skill
  installation instructions for native pnpm support and cross-agent installers.
  Stop copying a potentially stale skill snapshot automatically; existing files
  remain untouched.
