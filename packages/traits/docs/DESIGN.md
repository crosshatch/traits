# Traits: design

A concise overview of the modules and context services the traits system needs,
and what each is responsible for.

This is the target layout. The code in this package still uses earlier names
(`TraitStore/`, `TraitResolution/`, `TraitSelection/`, `TraitRun/`) and covers
only part of it. Nothing is implemented yet; there are no layers. Method lists
are indicative, not exact signatures.

## Layout

```
Trait/                 The trait schema and the schema of each field.
Segment/               Segmentation names and descriptions, the segments of an
                       input, and the registry of deterministic segmenters.
Input/                 What is checked: text with a location, its ranges, and
                       which ranges changed.
Sources.ts             The registry of the sources a profile has.
TraitSource/
  TraitSource          A set of traits to read, as it stands or as it stood at
                       any revision, with its history of commits, and the test
                       cases kept next to each trait.
  MutableTraitSource   A source that takes trait changes, committed at once or
                       staged.
  TraitSourceDeclaration
                       A source as a profile declares it: its location (a
                       local directory, or a Git repository) and its scope.
  TraitSourceRevision, TraitSourceCommit, TraitSourceChanges
                       One state of a source's traits, the commit that produced
                       it, and what differs between two of them.
  TraitSourceWrite     A change to a source's traits, and what became of it:
                       Written or Staged.
  TraitGenesis         How a trait came to be: the traits it took scope from,
                       and why it was introduced. Kept with the source.
  SourceStaging        How changes that need approval are put forward, such as
                       a pull request.
Select/                Selections: named lists of trait references, with a
                       scope.
Resolution/            Working out which traits are in force: the narrowest
                       scope wins, across kept and supplied sources.
Proposal/              A candidate trait drawn from feedback, before it is
                       reconciled with the traits in force.
ReconciliationPlan/    The plan for bringing in a trait that overlaps existing
                       ones: writes and removals that split old traits down to the scope
                       they still need.
Decisions              The questions put to the model (does the subject apply,
                       does the assertion hold), and the keys and IDs their
                       answers are stored under.
Run/                   Starting, continuing and cancelling runs, and the run
                       record.
Report/                What a run found, as one report. Report/format.ts
                       renders it.
Usage/                 What a run asked of the model and what it cost, and the
                       budget that stops it.
Cache/                 Remembered model answers.
  CacheSnapshot        Everything a cache remembers, as one value that can be
                       saved and restored, such as between CI runs.
  merge                Combines snapshots, so answers from different branches
                       and environments end up in one cache.
Eval/                  How well a trait works: runs it against labelled test
                       cases and scores it.
Profile/               Switching between accounts, configurations, token
                       sources and budgets.
Agent/                 A description of the client's coding agent (binary and
                       flags), so it can be launched non-interactively to
                       carry out preludes and fix violations.
Server/                The RPC groups, the MCP tools that mirror them, and the
                       local daemon with the port file clients find it by.
Client.ts              The typed client, and the loop that drives a run:
                       start, hand preludes to the agent, report back.
Bench/                 Measuring the cost and speed of applying traits, to
                       compare workflows and trait lifecycles.
```

## Goals

- One server is the source of truth for a user's traits.
- The same server runs locally (open source, no account) and hosted.
- Coding agents, CLIs, CI and chat apps all reach it. RPC is the spec, and MCP
  exposes the same methods as tools.
- The server runs the checks and calls the model. Clients send what to check.
- The server keeps what a check found and never keeps what was checked.

## Concepts

- **Trait.** A named preference to check work against. Fields: `name`,
  `purpose`, and optionally `subject`, `segments`, `match`, `assertion`,
  `prelude`, `body`.
- **Subject.** What kind of thing the trait is about. The model judges whether
  an input, or a segment of it, is one.
- **Segments.** How an input is divided before checking: a record from a
  segmentation name to a description, such as
  `typescript-statements: Parsed top-level TypeScript statements`. The name
  identifies a deterministic segmenter where one is registered. The description
  lets a client do the dividing where none is. Every segment is still matched
  against the subject.
- **Source.** A set of traits with an origin: managed by the server, a Git
  repository at a ref, or supplied by the client with a request (a project's
  files, or one chat). A source is read-only or mutable.
- **Scope.** Whose traits a source holds, from narrowest to widest: `Chat`,
  `Project`, `User`, `Org`, `External`. When sources hold a trait of the same
  name, the narrowest scope wins. The same rule applies to selections.
- **Selection.** A named list of trait references, kept by the server, with a
  scope.
- **Prelude.** Setup steps that gather extra evidence before a trait is checked.
  Only the client can carry them out, since they reach into the project.
- **Run.** One check of inputs against traits. It produces one report.

## Context services

### `Sources`

The sources one profile has.

- `all`, `get`: list and read sources.
- `add`, `remove`: declare a source or drop it.
- `update`: refresh a Git source's copy from its origin and report what changed.

A Git source is refreshed only when asked, unless it is marked trusted. A
trusted source, such as an organization's security traits, is also refreshed
before every run. Trusted is never the default.

### `TraitSource` and `MutableTraitSource`

Every backend behaves like Git: a source has a history of commits, and each
commit produces a revision. A backend without its own history keeps a linear
one. The local directory is the default source; GitHub and Cloudflare Artifacts
are the first remote backends.

- `TraitSource`: `head` for the revision it is at; `all`, `get` for the traits
  it holds, at the head or at any revision, each with its `TraitGenesis` when
  one is recorded; `log` for its commits, optionally only those that changed
  one trait; `changes` for what differs between two revisions; and the test
  cases kept next to each trait.
- `MutableTraitSource`: adds `write`, which commits trait changes to the source,
  all or nothing, and returns `Written` or `Staged`. A change puts traits, each
  with a `TraitGenesis` when the trait is new, and names the traits to remove.
  Removing a trait removes its genesis with it. The commit message is optional,
  and is generated from the genesis notes when omitted. A write names the
  revision it was worked out against, and is refused when the source has moved
  on from it.

Whether a write lands directly or is staged for approval is decided inside the
source. The caller neither chooses nor asks first.

### `SourceStaging`

How a Git-backed source writes: it pushes where the account may, and opens a
pull request where approval is needed. Hosts supply the account, for example the
machine's `git` and `gh`, or a token for a hosting API.

### `Selections`

- `all`, `get`, `put`, `delete`: the selections a profile keeps.

### `Resolution`

- `resolve`: the traits in force for a request, given the selections and
  references it names and the traits the client supplies.

It applies the narrowest-scope rule, and rejects traits that describe the same
segmentation name differently.

### `Reconciler`

- `reconcile`: given a proposed trait and the traits in force, returns a
  `ReconciliationPlan`.

The plan is inert data: the traits to write (each with its genesis) and the
traits to remove, plus the reasoning for each. Approving a plan is
up to each client and is not part of this spec. An approved plan is applied
through `MutableTraitSource.write`.

### `Runs`

- `start`: begins a run and returns what can be decided without the client.
- `get`, `watch`: the run as it stands, or a stream of its events.
- `reportPrelude`: hands back what a prelude found, so the run can continue.
- `cancel`, `all`.

A run does not wait on preludes. Traits without one get their verdict straight
away, and traits with one stay pending until the client reports back. Everything
still lands in a single report.

A run is a persisted record a client can return to by ID. It holds verdicts,
usage and status, and none of the text that was checked. Each check carries a
location, line range and digest instead.

### `Cache`

- `recall`, `remember`: model answers by key.
- `snapshot`: everything remembered, as a `CacheSnapshot`.
- `merge`: adds the answers of a snapshot to those remembered.

Keys are digests, so the cache holds none of what was checked or asked. The same
service backs local use, and snapshots carry answers between branches,
environments and CI runs.

### `Evals`

- `run`: checks a trait against its test cases and scores the result.
- Test cases live in the source next to the trait, so they are versioned and
  reviewed with it.

What gets tuned from the results (the trait's wording, its thresholds, or both)
is up to the trait's owner or whoever runs the eval.

### `Profiles`

- `all`, `get`, `add`, `remove`, and selecting the profile a request is for.

The local daemon manages profiles. Sources, selections, runs and the cache are
partitioned by profile.

### `Agent`

Supplied by the client, not the server.

- `carryOut`: runs a prelude task and returns what it found.
- `fix`: edits the project to resolve reported violations.

## Flows

### Checking

1. The client sends inputs, the traits it supplies, and what to check against.
2. The server resolves the traits in force, segments the inputs (or uses the
   segments the client sent), and asks the model, using the cache where it can.
3. Prelude-free traits are answered at once. For the rest, the server returns
   prelude tasks. The client's agent carries them out and reports back.
4. The run ends with one report.

A trait is left not assessed, which counts as an error, when its segments are
missing, when the client carries out no preludes, or when a prelude fails.

### Introducing a trait

1. Feedback becomes a `Proposal`.
2. The `Reconciler` turns it into a `ReconciliationPlan`.
3. The client gets the plan approved in whatever way suits it.
4. The plan's changes are written. Each source reports `Written` or `Staged`.

### In a pull request

Someone mentions `@traits` in a PR comment. A workflow then:

1. runs the check on the PR, launching the configured agent for preludes;
2. launches the agent again to fix the violations;
3. opens a PR against the original PR, containing the report and the fixes.

## Running the server

- **Local.** One daemon per machine user on the loopback interface, with no
  authentication. It writes its port to a file any project can read, so every
  project connects to the same daemon and a second one is never started.
- **Hosted.** The same RPC surface over hosted storage, likely one Cloudflare
  Durable Object per user with hibernatable WebSockets.
- **Auth.** Outside this spec. A `traits auth` command will take the user
  through OAuth and route them to the hosted server.

## Proposed, not yet agreed

These came up in discussion as gaps. None has been confirmed.

- **`Model`.** The service that actually asks the model a batch of questions and
  returns probabilities and cost. `Decisions` defines the questions; something
  has to ask them.
- **`Check`.** The checking algorithm itself (traits, inputs and segments in,
  checks out), shared by `Run`, `Eval` and `Bench`.
- **`Credentials`.** Resolving secrets, kept apart from `Profile`'s
  configuration.
- **A trait file codec.** Markdown with frontmatter to and from a trait and its
  test cases.
- **Run storage separate from run execution**, so the hosted version can swap
  it.
- **A `Pending` state on a check**, distinct from `NotAssessed`, for traits
  waiting on a prelude.

## Open questions

- **Read-only sources in a reconciliation.** An old trait in a source the user
  cannot write to cannot be split.
- **Selections after a split.** A plan that renames or splits a trait breaks
  selections that reference it, unless the plan rewrites them too.
- **Cache trust.** Whether runs on untrusted code, such as a fork's PR, may
  write to a shared cache, and whether answers from different models share keys.
- **Remote profiles.** Whether the local daemon forwards a hosted profile's
  requests, or the client connects to the hosted server directly.
- **Per-trait thresholds.** Tuning a threshold from an eval needs somewhere to
  record it. Today there is one threshold per run.
- **Scoping a check to a diff.** How inputs say which ranges changed.
- **What `Decisions` covers.** It is described here as the question protocol,
  which is a reading of the name and has not been confirmed.
