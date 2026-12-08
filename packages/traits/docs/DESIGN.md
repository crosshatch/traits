# Traits: design

A concise overview of the modules and context services the traits system needs,
and what each is responsible for.

This is the target layout. The code in this package covers `Trait/`, `Git/` and
`Source/` as schemas and service contracts, and the rest is not written. There
are no layers yet. Method lists are indicative, not exact signatures.

## Layout

```
Trait/                 The trait schema and the schema of each field, and
                       what refers to a trait's content: TraitDigest, and
                       TraitPin, a name with a digest.
Segment/               Segmentation names and descriptions, the segments of an
                       input, and the registry of deterministic segmenters.
Input/                 What is checked: text with a location, its ranges, and
                       which ranges changed.
Git/                   What names a Git repository and the commits in it: a
                       repository URL, a branch or tag, and a full commit hash.
Source/
  Sources              The sources a profile has, by name. A source is a value
                       the registry hands out, not a service of its own.
  Source               One source's traits as they are now, to read, with the
                       journal of the changes agents made, the test cases
                       kept next to each trait, and, for a source that takes
                       changes, a way to write one. Also its errors.
  SourceLocation       Where a source's traits are kept: a local directory, or
                       a Git repository at a branch, tag, or commit.
  SourceDeclarations   The sources a profile declares, by name, each as its
                       location.
  TraitReference       A trait in one of a profile's sources: the source's
                       name, and the trait's name within it.
  SourceLock           The exact commit each source that follows a branch or
                       tag is read at, with what it was resolved from, kept
                       beside the declarations.
  SourceChange         A change to a source's traits, as one or more
                       operations that touch disjoint traits.
  JournalRecord        What one operation an agent made did and why: the traits it
                       drew on and the traits it left, each by name and digest.
                       Kept with the source, one record per operation.
Select/                Selections: named lists of trait references, with a
                       scope.
Resolution/            Working out which traits are in force: the narrowest
                       scope wins, across kept and supplied sources.
Proposal/              A candidate trait drawn from feedback, before it is
                       reconciled with the traits in force.
Embedding/             Embedding text: a local model with its prompt and
                       identity. Nearness says two texts are about the same
                       thing. It does not say whether a trait applies to an
                       input, which is for the path, the content patterns and
                       the model.
VectorStore/           Where vectors are kept and searched by nearness: a
                       LanceDB database, its tables, and search by vector.
TraitIndex             A source's traits by their embeddings, each embedded
                       again only when its digest changes, and all of them
                       when the model, weights, dimensions or prompts do. It
                       gives the traits nearest a proposed one.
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
Daemon/                The RPC groups, the MCP tools that mirror them, and the
                       local daemon at the per-user socket clients find it by.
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
  `purpose`, and optionally `lineage`, `revision`, `path`, `content`, `subject`,
  `segments`, `assertion`, `prelude`, `body`.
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
  files, or one chat). A source can always be read, and may also have a writer.
- **Scope.** Whose traits a source holds, from narrowest to widest: `Chat`,
  `Project`, `User`, `Org`, `External`. When sources hold a trait of the same
  name, the narrowest scope wins. The same rule applies to selections. A source
  does not declare its own scope: it follows from where the source is declared,
  such as a project's configuration or a user's.
- **Naming a trait.** A trait is named in three ways, each for its own reach. A
  trait name alone names a trait within one known source, which is how a change
  to a source and that source's journal name traits. A trait reference adds the
  source's name, and tells apart traits of the same name in different sources
  within one profile. A trait pin is a name and a digest, and says which content
  a trait had, wherever it is read.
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
- `update`: resolve a Git source's declared branch or tag again, write the
  commit it names to the source lock, and report what changed.

A Git source's ref is a branch, a tag, or a commit by its full hash. One whose
ref is a full hash is exact already and has no lock entry. Any other follows a
branch or tag, the repository's default branch when it has no ref. For one that
follows a branch or tag, the declaration says what is intended and the source
lock says which commit that was, and is the one place that does: the source is
read at the commit its lock entry gives. An entry holds while the source is
still declared with the repository and the branch or tag the entry was resolved
from, and is resolved again once either differs. Any copy of a repository kept
on the machine is a cache of a commit and decides nothing. A source kept in a
directory has no entry and is read as it stands.

A source that follows a branch or tag is resolved again only when asked.

The lock holds only which commit each source is read at. Which content a trait
had is said by its digest, wherever that is recorded, and a run's report keeps
the commit it read, since the lock moves on.

### `Source`

A source is a set of files: its traits, and its journal beside them. The local
directory is the default source; checkouts of GitHub and Cloudflare Artifacts
repositories are the first remote backends. Committing, pushing and merging are
the repository's own flow and are not part of this spec. A source is a plain
value, found by name through `Sources`, and each backend builds its own.

- `all`, `get`: the traits the source has now. For a directory, the files as
  they stand, with any change not yet committed; for a repository whose ref is a
  full commit hash, that commit; and for one that follows a branch or tag, the
  commit its lock entry gives. A file that does not decode fails the read with
  `TraitInvalidError`, naming the file and what failed.
- `journal`: the records of the changes agents made, optionally only those that
  touched one trait.
- The test cases kept next to each trait are also read here.
- `write`, present only on a source that takes changes: makes a change to the
  current traits, all or nothing. It commits nothing and returns nothing: the
  change becomes part of a commit when the files are next committed.

There is no way to read a source as it stood at an earlier commit. What a run
read is recorded by commit and trait digest, and the journal links changes by
digest, so history is found by content. A way to read at a revision can be added
when something needs it.

A change is one or more operations. Each operation has the traits to put, the
traits to remove, and a note saying what it does and why. A change is made as a
whole, and no trait is touched by more than one of its operations. It names no
revision, so the same change holds across a rebase.

There is no separate way to propose a change. A shared store takes changes the
way any repository does: the change is written on a branch, committed, and put
forward as a pull request. Changes made in parallel on different branches do not
block one another. When a merge or rebase changes a trait that a record says a
change drew on, the record's digest for it no longer matches. That mismatch
shows the change was worked out against an older trait, and it never blocks the
merge.

`write` is how agents change traits, and every change leaves one journal record
for each of its operations. The records are files beside the traits, so they are
committed with them and arrive with a branch when it is merged. The record names
the traits the change drew on and the traits it left, each by name and digest,
so records link to one another whatever the order of commits, and survive a
squash or a rebase. A record is a new file and is never rewritten, so two
branches cannot conflict in the journal. A trait changed since simply no longer
matches the digest its record gives. A change made by hand, by editing the
files, has no record and needs none.

### `Selections`

- `all`, `get`, `put`, `delete`: the selections a profile keeps.

### `Resolution`

- `resolve`: the traits in force for a request, given the selections and
  references it names and the traits the client supplies.

It applies the narrowest-scope rule, and rejects traits that describe the same
segmentation name differently.

### `Reconciler`

- `reconcile`: given a proposed trait and the traits in force, returns a
  `SourceChange`.

The model is asked only about the ten traits in force nearest the proposed one,
which `TraitIndex` gives, and not about every trait. Nearness finds the traits
about the same thing and not whether they agree: a trait and its opposite are as
near as a trait and its paraphrase. So what each has to do with the proposed
trait (the same, narrower, contradictory, or unrelated) is the model's to say.

The change is inert data: operations, each with the traits to put, the traits to
remove, and the reasoning, which becomes the operation's note. There is no
separate plan type. Its operations touch disjoint traits, so each can be
approved or declined on its own, and the approved ones form the change that is
applied through the source's `write`.

Approval is up to each client. Over MCP, each operation is shown to the user as
an elicitation, as text of its note and its puts and removes with accept or
decline. Where the client does not support elicitation, the server hands the
whole change back to the calling agent to put to the user, and saves it only
with the reviewed content and the user's decision.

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
2. The `Reconciler` turns it into a `SourceChange`.
3. The client gets each operation approved in whatever way suits it.
4. The approved operations are written.

### In a pull request

Someone mentions `@traits` in a PR comment. A workflow then:

1. runs the check on the PR, launching the configured agent for preludes;
2. launches the agent again to fix the violations;
3. opens a PR against the original PR, containing the report and the fixes.

## Running the server

- **Local.** One daemon per machine user, with no authentication. It listens at
  a Unix socket (a named pipe on Windows) at a fixed path in the user's own
  directory, so every project connects to the same daemon. Only one process can
  listen there, so a second daemon is never started.
- **Hosted.** The same RPC surface over hosted storage, likely one Cloudflare
  Durable Object per user with hibernatable WebSockets.
- **Auth.** Outside this spec. A `traits auth` command will take the user
  through OAuth and route them to the hosted server.

## Changing formats

While the formats are still changing often, no migrations are written for them.
A file that no longer decodes is refused with an error an agent can act on, and
the agent, reached over MCP, converts the file in the open, where the change is
reviewed as a diff. A migration is written only for data that cannot be worked
out again from something else.

- **The source lock** can always be made again by resolving the declarations,
  which is what `update` does, at the cost of moving every source to whatever
  its branch or tag names by then. An agent converting it in place keeps every
  commit as it was, and the same commits must still be there afterwards. The
  lock's version says which way it differs: a lock in an older format is
  converted or made again, and one written by a newer release is never
  converted, since two releases would otherwise undo each other's work. The
  remedy there is to upgrade.
- **Journal records** are never rewritten. Their format changes only by gaining
  optional fields, so that every record already written still decodes.
- **Trait files and declarations** are written by hand, and are converted by an
  agent like any other file in the project. A configuration file is decoded
  refusing any key its format does not know, so a mistyped key or name is
  reported and not dropped.
- **Trait digests** are taken over a trait's fields in name order, with the
  fields it leaves out left out. Reordering the fields, or adding a field a
  trait does not use, leaves its digest as it was, so what refers to a trait by
  digest keeps holding as the format grows.

The error says which file, the version found and the versions that can be read,
what failed to decode, the shape expected, and what to do about it.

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
- **Sources that follow their branch on every run.** An organization's security
  traits should be the latest on every run, without anyone asking. That is at
  odds with the source lock, which says a source is read at one commit until it
  is updated: such a source either has no lock entry and cannot be reproduced,
  or has one that every run rewrites. Nothing declares this yet.
- **Cache trust.** Whether runs on untrusted code, such as a fork's PR, may
  write to a shared cache, and whether answers from different models share keys.
- **Remote profiles.** Whether the local daemon forwards a hosted profile's
  requests, or the client connects to the hosted server directly.
- **Per-trait thresholds.** Tuning a threshold from an eval needs somewhere to
  record it. Today there is one threshold per run.
- **Scoping a check to a diff.** How inputs say which ranges changed.
- **What `Decisions` covers.** It is described here as the question protocol,
  which is a reading of the name and has not been confirmed.
