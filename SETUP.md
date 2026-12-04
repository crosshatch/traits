# Set up Traits

Traits is configured by your coding agent, following your project's conventions.
Follow these instructions inside the consumer's Git checkout.

## Instructions for the agent

### 1. Respect consumer configuration before every package-manager operation

**Every package-manager operation must respect the consumer's specific
configuration—not merely their choice of package manager.** This applies to
dependency checks, installs, updates, approvals, package runners, and skill
installation, including the manual examples below.

Read the project's instructions, `packageManager`, lockfiles, package manifests,
and applicable project/workspace configuration before running commands. Examples
include `pnpm-workspace.yaml`, `bunfig.toml`, `.npmrc`, and `.yarnrc.yml`;
inspect the files relevant to the consumer rather than assuming default
settings. Also review catalogs and existing agent configuration.

Preserve the configured workspace scope, dependency placement, catalogs,
overrides/resolutions, registries, authentication references, linker/hoisting
settings, and install-script/trust policies. Respect configured version and
release-age policies. Run commands from the appropriate workspace directory with
the configured package-manager version; do not bypass policies or rewrite
configuration to make installation succeed. If setup conflicts with those
settings, explain the conflict and ask before changing them. Never expose
registry credentials.

Ensure `traits`, `effect`, and `@effect/platform-node` are available to the
checkout that runs Traits. Reuse compatible dependencies already supplied by the
workspace; install only what is missing. Check resolution from the config's
location, not just whether a dependency appears in a manifest. Do not introduce
another lockfile, duplicate workspace dependencies, or silently upgrade an
existing Effect version. Check the installed Traits package's peer requirements
and ask before any compatibility migration.

The shared local database is `.agents/traits/traits.sqlite`. Create or update
`.agents/traits/.gitignore`, preserving existing entries, to include:

```gitignore
traits.sqlite
traits.sqlite-*
```

This ignores the database and SQLite sidecar files while keeping trait Markdown
files version-controlled.

### 2. Ask about providers and models

Before installing provider packages or writing `traits.ts`, ask the user which
providers and models to use for decisions and language generation. Offer
`@effect/ai-openrouter` as the default: one package and one API key supply both
services. Install only the selected provider packages, using the project's
dependency conventions and compatible versions.

```ts
import {
  OpenRouterClient,
  OpenRouterDecisionModel,
  OpenRouterLanguageModel
} from "@effect/ai-openrouter"
import { Config, Layer } from "effect"
import type { TraitsConfig } from "traits"

const layerClient = OpenRouterClient.layerConfig({
  apiKey: Config.Redacted("OPENROUTER_API_KEY")
})

export default {
  layerDecisionModel: OpenRouterDecisionModel.layer({
    model: "~typesafe/jev-latest"
  }).pipe(Layer.provide(layerClient)),
  layerLanguageModel: OpenRouterLanguageModel.layer({
    model: "openai/gpt-6.1-sol",
    config: { strictJsonSchema: true, reasoning: { effort: "low" } }
  }).pipe(Layer.provide(layerClient))
} satisfies TraitsConfig
```

Decision models run on OpenRouter's Decisions API, not chat completions, so
choose them from
`https://openrouter.ai/api/v1/models?output_modalities=decisions`. Choose
language models that support structured output.

**Advanced: separate providers.** Users who already hold provider keys or want
direct provider access can use `@effect/ai-typesafe` for decisions and
`@effect/ai-openai` for language generation, or other Effect providers. Consult
current Effect provider documentation and check that each choice supplies the
required `DecisionModel` or `LanguageModel` service.

### 3. Configure the current checkout

Create `traits.ts` at the current Git worktree root. Import `TraitsConfig` from
`traits` and use `export default { ... } satisfies TraitsConfig`. Build
`layerDecisionModel` and `layerLanguageModel` from the selected providers and
models, checking their installed APIs. Preserve existing configuration and ask
before replacing it. The selected providers determine the config's imports and
model layers.

Git-ignored files are excluded by default. Explicit `excludes` can omit other
files; use patterns such as `**/dist/**` and `node_modules/**`. Keep the default
Git filter unless the user requests otherwise.

### 4. Keep credentials private

Explain which credentials the selected providers require. The OpenRouter default
uses `OPENROUTER_API_KEY`; the separate TypeSafe and OpenAI providers use
`TYPESAFE_API_KEY` and `OPENAI_API_KEY`. Use the MCP process environment or a
Git-ignored `.env` at the checkout root. Check that the file is ignored before
writing secrets; never request secret values in chat, print them, or commit
them.

Process environment values take precedence, followed by the worktree's `.env`,
then the main checkout's `.env`. Reconnect the server after changing
credentials.

### 5. Install the skill where the current agent discovers it

Identify the coding agent performing setup and default to configuring that
agent. Ask if its identity is unclear or the user wants additional agents
configured. Install the Traits package's bundled skill
(`skills/traits/SKILL.md`) in the project-local skill directory that the current
agent actually discovers—for example, `.agents/skills/traits/SKILL.md` for
OpenCode or `.claude/skills/traits/SKILL.md` for Claude Code. For other agents,
consult their current documentation and project configuration rather than
assuming a shared path. Avoid duplicate copies. The skill is generated and
marked `<!-- DO NOT EDIT BY HAND -->`: put project-specific guidance in traits
or the project's agent instructions rather than in the skill.

Prefer native dependency-linked skills when the package manager supports them,
ensuring its targets include the current agent's skill directory. Otherwise use
the skills CLI with the installed package as its source and explicit agent
selection: agent-run subprocesses may skip the TUI. Verify that the skill is
discoverable by the current agent, not merely copied somewhere in the checkout.

For example, after a local installation, targeting Claude Code:

```sh
npx --yes skills add ./node_modules/traits --skill traits --agent claude-code
```

Adapt the package runner, source path, and agent name to the project. Do not
pass the skills CLI's `--yes` flag before reviewing any overwrite plan with the
user. Its installation is a snapshot. When the MCP server starts, it compares
the skill in `.agents/skills`, `.claude/skills`, and `.opencode/skills` with the
skill packaged in the installed Traits version. If a copy differs, the server
instructions ask the agent to replace it with the packaged file, which
`traits sync-skill` also does.

The launcher installs the project's dependencies, with the project's package
manager and writing only to stderr, before the server starts. The first start
after an upgrade can therefore exceed an agent's startup timeout. Run the
install once beforehand or raise the timeout, for example 120 seconds.

### 6. Install the capture hook for the current agent

Server instructions and the skill ask the agent to call Traits, and an agent can
still finish a turn without doing so. A harness hook closes that gap: when a
turn ends without a `derive_trait` call, it drafts capture candidates from the
turn's user messages with the configured language model and, if there are any,
sends the agent back with them. Nothing is sent when nothing is drafted. Install
the hook for the agent performing setup, and tell the user it adds one
language-model request per turn.

For OpenCode, create `.opencode/plugins/traits.ts`:

```ts
export { default } from "traits/opencode"
```

For Claude Code, merge a `Stop` hook into `.claude/settings.json`, preserving
existing hooks and using the project's package runner:

```json
{
  "hooks": {
    "Stop": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "npx traits hook claude-code-stop",
            "timeout": 120
          }
        ]
      }
    ]
  }
}
```

Each turn gets at most one follow-up. Subagent sessions are skipped. If the
OpenCode hook fails, the diagnostic is delivered with the next turn. Other
agents can build the same hook on `traits capture`, which reads
`{"userMessages": [...]}` from stdin and prints `{ candidates, message }`;
`message` is the text to send the agent and is absent when nothing was drafted.

### 7. Connect and verify

Merge a local Traits MCP server into the selected agents' existing settings,
preserving other servers. Consult the agent's current configuration format. Use
the project's package runner to launch the installed Traits CLI, with this
checkout root as the working directory. For npm, the command is `npx -y traits`.

Verify config imports and provider compatibility. When credentials are
available, connect the server and confirm `derive_trait` and `check_traits` are
exposed, that the agent discovers the skill, and that the capture hook is
installed where the agent loads it. Report manual credential/reconnection steps
and blocked checks without claiming setup passed. Do not create a trait merely
to test installation.

## Troubleshooting

### Dependency-linked skills

With pnpm 12.11+, install Traits using the project's conventions, then use
`pnpm approve` to review and approve its skills. pnpm links skills from the
installed package, keeping them aligned with updates and removing links when
approval or the dependency is removed. It targets existing agent skill
directories or the running agent's directory. If needed, configure targets
explicitly:

```yaml
# pnpm-workspace.yaml
skills:
  dirs:
    - .agents/skills
    - .claude/skills
```

An approved skill without a target makes installation fail. `pnpm dlx` and
global installs do not natively link skills. Other package managers can use the
skills CLI as described above. Older Traits versions copied the skill into
`.agents/skills/traits`; back up customizations and avoid loading that copy
alongside a package-managed skill.

### File filtering

Ignore rules refresh on every check. Untracked files do not need to be added to
Git to be evaluated; tracked files remain eligible even if an ignore pattern
matches them. Set `excludeGitignored: false` in `traits.ts` to disable the
filter, including for files outside the checkout. Explicit `excludes` still
apply. Git failures fail the check rather than bypass filtering.

### Startup failures

Configuration and providers initialize when the MCP server starts. If setup
fails, the connection stays alive with fallback `derive_trait` and
`check_traits` tools using the normal descriptions and parameters. Each tool
returns the original error diagnostics. The same applies when the server is
started outside a Git repository: the connection stays alive, and the server
instructions begin with the diagnostic. Surface the failure, fix the reported
error, and ask the user to restart the Traits MCP server to load the corrected
setup; agents usually cannot restart it themselves and should not terminate the
server process. Then retry the same operation; keep any trait proposal pending
and retry its derivation with identical arguments. Diagnostics include the full
Effect cause and may contain sensitive values embedded in errors; do not paste
credentials into chat. Handler failures and defects use the declared
`ToolExecutionError` MCP error result.

### External trait edits

`fileReadConcurrency` in `traits.ts` controls the maximum number of trait-file
reads in flight during startup, full refresh, and incremental reconciliation. It
defaults to `16`; set a positive integer to tune it for your environment.
`"unbounded"` explicitly opts out of the limit. Smaller collections naturally
use fewer concurrent reads. SQL writes and store-state synchronization remain
serialized, and clean indexed reads do not touch Markdown files.

The server watches the trait directory and automatically synchronizes Markdown
changes into SQLite. Clean reads query SQLite only; invalidated reads wait for
synchronization before querying. Changes are coalesced briefly, so filesystem
notifications are asynchronous. When a watch fails or is unsupported, the server
reports it and falls back to a full polling synchronization every second while
retrying the watcher. Polling failures block reads until repaired. No
model-facing refresh tool is required.

Ordinary notifications reconcile only affected files, validating each pending
batch before a transactional database update. Notifications from server writes
are checked against the indexed contents rather than blindly ignored. Full
rescans are reserved for initialization, explicit internal refresh, and recovery
from failures or ambiguous notifications. Invalid documents block reads until
repaired; previously indexed rows are retained when reconciliation fails.

### Stored trait parsing fails

If stored traits cannot be parsed, tools return one `TraitParseError` listing
every failing file with its diagnostic, instead of stopping the server. It
includes the installed Traits version and the installed trait format as JSON
Schema. If the files use a newer format than the installed server supports,
update Traits and ask the user to restart the server rather than rewriting them.
Otherwise, repair the files only after obtaining consent, preserving the rules
and metadata, then retry; synchronization is automatic. The agent performs the
migration itself by editing the files to the installed format; there is no
conversion command. A failed check is not a clean review, and nothing is
migrated without consent.

### Reconciliation fails after approval

Conflict reconciliation and trait decomposition use the configured
`LanguageModel` to generate schema-validated JSON. A
`LanguageModel.generateObject` / `StructuredOutputError` can mean the provider
returned plain text instead of JSON; it does not necessarily indicate an
approval-form failure. Generation completes before replacements are written or
originals are removed.

When using `@effect/ai-openrouter`, check that strict structured output is
enabled in the language-model configuration, alongside any existing options:

```ts
OpenRouterLanguageModel.layer({
  model: "openai/gpt-6.1-sol",
  config: { strictJsonSchema: true, reasoning: { effort: "low" } }
})
```

Use a model and route that support structured output. Traits also explicitly
describes the required JSON shape in its generation prompts, but provider-side
enforcement remains preferable. No changes to the decision-model configuration
are required for this setting.
