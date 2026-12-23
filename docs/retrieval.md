# Reviewing retrieval from the ground up

This branch preserves an experimental implementation based on speccing-round-3 at `43e9c8c0`. Its goal is to resolve judgments that need context beyond a source excerpt while keeping repeated checks affordable and invalidating stale answers. The default check remains unchanged. The experimental entry point is `checkWithRetrieval(policy)`.

## Where to resume

The last verification passed the package checks, build and 381 tests across 51 files. The integration suite uses scripted model answers, SQLite and a real TypeScript compiler. Start by running `pnpm test packages/traits/test/EvidenceRouting.test.ts`. For an existing database see the setup instructions linked below.

Before enabling retrieval by default, compare live checks with and without retrieval on the same files. Measure newly resolved judgments, incorrect decisions, model spend, replay hits and elapsed time. Inspect cases where the model chose local evidence or an insufficient query. Use those findings to decide whether to add reverse references, more host requirements or another planning step.

## Review order

This guide covers all 34 implementation files. Read the numbered groups in order. Each file appears where its main design decision belongs, even when it changed in several rounds. The diagrams and examples describe the opt-in `checkWithRetrieval` path.

**The central choice is what to remember.** A model can decide that a call’s return type matters. The checker remembers how to ask the compiler for that type. On the next run it asks the compiler again before trusting the previous judgment. It saves neither a hand-maintained graph of dependencies nor a transcript of an agent exploring the workspace.

## What the checker already does

A trait has a subject and an assertion. The existing [check](../packages/traits/Check/check.ts) filters file/trait pairs, splits source files into segments and groups segments and traits into packs. A pack lets several questions share the same source excerpts. [checkPack](../packages/traits/Check/checkPack.ts) collects an outcome for each segment × trait pair. Those outcomes roll up into file/trait results and a report.

The new work fits **inside the pack**, at the point where a particular segment is judged against a particular trait. Two traits inspecting the same code can need different evidence. One may finish locally while the other needs a compiler query.

## A running example

Imagine a trait requiring a call to produce a string. The target excerpt contains `normalize("abc")`. The definition lives behind a re-export and calls another helper.

```text
caller.ts       normalize("abc")          ← segment being assessed
    ↓
index.ts        exports parse as normalize
    ↓
parse.ts        parse(x) → convert(x)
    ↓
convert.ts      convert(x) → x.trim()     ← only this implementation will change
```

A copy of the defining statement in parse.ts would stay identical if convert started returning a number. The inferred return type at the call site would change. That is why the choice of question matters as much as the cache key.

## 1 · Define the unit of evidence  (5 files)

Read these before any model or database code. A **request** is an operation the host can repeat. A **plan** is an ordered array of requests. An **observation** pairs a request with what happened when it ran.

1. [Retrieval/RetrievalRequest.ts](../packages/traits/Retrieval/RetrievalRequest.ts) defines the envelope. `strategy` names the operation, `scope` bounds where it may look, and `parameters` identify what to inspect. The latter two are JSON objects until an executor validates them.
2. [Retrieval/RetrievalObservation.ts](../packages/traits/Retrieval/RetrievalObservation.ts) defines the four outcomes. Only `Complete` carries the provider’s claim about what it established (`question`) and the rendered answer (`evidence`). `Unsupported` means the operation is unavailable, `Unresolved` means it could not establish the fact, and `Truncated` means a limit intervened.
3. [Retrieval/assessmentKey.ts](../packages/traits/Retrieval/assessmentKey.ts) checks that each planned request has a matching complete observation in order and that all required question names are covered. It returns an optional digest over the entire input. No key means no reuse. An empty plan is valid for a local answer when there are no external requirements.
4. [Retrieval/index.ts](../packages/traits/Retrieval/index.ts) exposes the contracts and key calculation. The executor and SQLite store are imported separately.
5. [test/Retrieval.test.ts](../packages/traits/test/Retrieval.test.ts) exercises the invariants. Start with the test showing why an empty text search cannot establish the absence of semantic consumers.

For the caller below, a host can target the second `normalize` by its zero-based UTF-16 offset. Model-selected requests normally use the segment range.

```ts
import { normalize } from "./index.ts"
export const result = normalize("abc")
```

```json
{"strategy":"type","scope":{"path":"src/caller.ts"},"parameters":{"offset":61}}
```

The provider’s question is `use-site-types`. The evidence includes the symbol, source offset, declaration identity, inferred return type, compiler version and configuration digest. A complete observation establishes that limited fact. **It does not certify that the model chose a sufficient fact for the trait.**

## 2 · Execute a plan against one workspace  (3 files)

6. [Retrieval/RequestResolver.ts](../packages/traits/Retrieval/RequestResolver.ts) decodes the envelope into a supported operation, rejects extra fields and dispatches it. Read the schemas first, then the branches in `make`. TypeScript support loads on first semantic request.
7. [Retrieval/Replay.ts](../packages/traits/Retrieval/Replay.ts) sorts the snapshot by path, shares up to 512 request results in memory, and walks each plan in order. It measures the actual serialized evidence block, including request metadata. A request-count or token overflow marks the offending request truncated and stops. Search and semantic queries also enforce a match limit.
8. [test/Replay.test.ts](../packages/traits/test/Replay.test.ts) shows how a new matching file changes the next search, how equivalent requests share work, and why unavailable files and over-budget plans remain incomplete.

| Model choice | Operation the host constructs | What the result establishes |
|---|---|---|
| imports / exports | Read direct syntax with Oxc | Top-level statements in the target file |
| entry | Read exports of the sibling index with the same extension | What that file explicitly exports, including star-export syntax |
| surrounding | Read an inclusive line excerpt spanning the file | Full file text when only a segment was supplied |
| mentions | Search selected paths for the filename stem | Matching literal lines, including incidental matches |
| declaration | Resolve directly named calls in the segment | Defining workspace statements |
| type | Resolve those calls at their use sites | Inferred result types for supported calls |
| unsupported | No request | The available choices cannot close the gap |

A host can supply other parameters directly, including a narrower glob, a line interval or a precise identifier offset. The model selects from the fixed menu. It cannot invent paths or run arbitrary commands.

## 3 · Inspect the TypeScript provider  (5 files)

9. [Typescript/Compiler.ts](../packages/traits/Typescript/Compiler.ts) creates one lazy TypeScript 7 API per replay session. It presents selected, readable files under a virtual workspace root, allows the compiler’s standard library, and prevents missing source reads from falling through to the checkout. The check scope closes the compiler.
10. [Typescript/resolve.ts](../packages/traits/Typescript/resolve.ts) is easiest to read in the order `sites → callAt → fact → analyze → resolve`. A UTF-16 offset selects one identifier. A range selects identifier and dot-access callees. The checker follows aliases, finds workspace declarations and either returns top-level statement text or asks for the type at the call. The latter accounts for overload selection. Each query releases its compiler snapshot.
11. [test/Typescript.test.ts](../packages/traits/test/Typescript.test.ts) isolates the provider. Follow the re-export case, then the Unicode offset and overload case, then the failure cases.
12. [package.json](../packages/traits/package.json) adds TypeScript as a runtime dependency of the traits package.
13. [pnpm-lock.yaml](../pnpm-lock.yaml) records the existing catalog version, 7.0.2, for this dependency.

**Review boundary.** The compiler sees only what the selected snapshot and standard library provide. Excluded configs or dependencies can affect resolution. Configuration errors, target-file diagnostics, missing declarations, broad types and opaque named types can yield `Unresolved`. A range does not enumerate arbitrary computed calls or reverse references. The API is unstable and the standard-library lookup depends on the platform package layout.

## 4 · Understand the model’s choices  (4 files)

14. [Check/Compliance/ComplianceDecision.ts](../packages/traits/Check/Compliance/ComplianceDecision.ts) defines the original three-way judgment. The model supplies probabilities for compliant, violation and not-applicable. The host can attach an assessment key and dismissal to the answer. These fields are internal metadata.
15. [Check/Compliance/classify.ts](../packages/traits/Check/Compliance/classify.ts) shares the source-input schema and the existing batching, spend and error handling across all model stages. Questions in a pack use short IDs such as `s0_t0`.
16. [Check/Compliance/EvidenceRouting.ts](../packages/traits/Check/Compliance/EvidenceRouting.ts) defines the optional session, policy, prompts and translation from a strategy label into a concrete request. Read `demand` and `strategy` as two separate decisions. First ask whether workspace evidence could matter. Then, only if needed, choose the smallest sufficient operation.
17. [Assessment/IncompleteAssessmentReason.ts](../packages/traits/Assessment/IncompleteAssessmentReason.ts) gives ambiguous wording and unavailable evidence distinct reportable reasons. The latter retains the provider’s failure category.

A successful initial response can still have uncertain probabilities. Conversely, even a confident compliant answer normally goes through demand classification. The shortcut is specifically a not-applicable probability of at least 0.95, unless the host mandates evidence.

## 5 · Understand what survives between checks  (5 files)

18. [Tables/retrievals.ts](../packages/traits/Tables/retrievals.ts) defines one SQLite row per saved assessment with a binding, selector, assessment key, plan, answer and optional dismissal. There are indexes for selector history and exact keys. The row retains request parameters and probabilities. It does not store the retrieved evidence block or source excerpts.
19. [Tables/T.ts](../packages/traits/Tables/T.ts) registers that table alongside the existing tables.
20. [docs/SETUP.md](../packages/traits/docs/SETUP.md) describes upgrading an existing database with the table and both indexes. These are setup instructions. Reviewing this diff does not migrate a database.
21. [Retrieval/ReplayStore.ts](../packages/traits/Retrieval/ReplayStore.ts) reads the latest row for a selector, validates the saved plan and probabilities, and appends new answers. Its separate `dismiss` function checks the row against a finding before writing a reason.
22. [Check/Compliance/EvidenceCache.ts](../packages/traits/Check/Compliance/EvidenceCache.ts) connects storage and execution. Read `open` through selector creation, skip the nested `save` function to read the lookup branches, then return to `save`.

| Identity | What goes into it | What it authorizes |
|---|---|---|
| Selector | Source path and full digest, segment range, trait pin, policy digest and digest of the ordered source pack | Look up the latest candidate plan |
| Assessment key | Selector inputs plus ordered plan, observations and required question names | Reuse the saved answer if the refreshed key matches |
| Binding | File pin, trait pin, decision model and optional location | Check that a dismissal refers to the intended target |

The policy digest includes the decision model, mandatory requests, decision and routing instructions and criteria, and the applicability shortcut. Current replay limits are enforced when the plan runs. The current verdict threshold is applied to scores independently.

Two details are worth stopping on.

- The generic key supports required **question names**. The live cache passes an empty list there. It enforces host requirements through exact mandatory **requests**, including their scope and parameters, in the policy and plan comparison.
- The selector hashes all source excerpts in their actual pack order. Another excerpt changing or a different pack composition can force a fresh decision even when the target segment is unchanged. An edit elsewhere in the target file changes its full file pin too. Fine-grained reuse applies to external evidence outside those inputs.

## 6 · Put the stages together  (4 files)

23. [Check/Compliance/routeEvidence.ts](../packages/traits/Check/Compliance/routeEvidence.ts) runs the cold path and the shorter refreshed-evidence path. It batches each stage, appends complete observations as enrichment, replaces the initial answer with the reassessment and saves eligible final answers. Intermediate votes stay out of progress and storage.
24. [Check/Compliance/decideCompliance.ts](../packages/traits/Check/Compliance/decideCompliance.ts) builds the segment × trait targets, opens their cache entries and splits them into hits, refreshed plans and fresh questions. It emits these groups in that order. A prepared agent enrichment bypasses this replay cache because its original inputs are untracked.
25. [Check/checkWithRetrieval.ts](../packages/traits/Check/checkWithRetrieval.ts) supplies the session to the existing checker. It shares file reads with segmentation, creates the workspace snapshot lazily on first replay, and bypasses ordinary file-level assessment lookup and recording. That prevents a file-level hit from skipping evidence validation.
26. [Check/index.ts](../packages/traits/Check/index.ts) exports the opt-in check and its policy. Ordinary `check` has no routing session by default. This change does not turn retrieval on for every CLI invocation.

### Trace one question through the code

```text
open selector for segment × trait
  ├─ saved plan → replay against current snapshot
  │    ├─ same complete key → return saved answer and any valid dismissal
  │    ├─ changed complete key → reassess with fresh evidence → try to save
  │    └─ unavailable evidence → incomplete
  └─ no reusable plan → initial compliance judgment
       ├─ failed response → incomplete
       ├─ mandatory requests → execute them
       ├─ ≥ 0.95 not-applicable → keep initial answer
       └─ ask demand
            ├─ local → keep initial answer
            ├─ ambiguous → incomplete
            └─ workspace → choose one strategy → execute it

execute plan
  ├─ unsupported / unresolved / truncated → incomplete
  └─ complete → attach evidence → reassess

final successful answer → derive scores → save only if eligible and conclusive
```

An empty saved plan is a local hit and needs no workspace replay. A mandatory plan can contain several requests. Model routing currently selects one. When a saved plan changes its answer, the checker reuses the question and goes directly to reassessment. It does not ask a planner to reconsider the choice on that path.

## 7 · Follow the key into the report and back  (7 files)

27. [Check/Compliance/segmentResultFromOutcome.ts](../packages/traits/Check/Compliance/segmentResultFromOutcome.ts) converts probabilities into validated scores and copies location, assessment key and any dismissal into the segment result.
28. [Assessment/SegmentAssessment.ts](../packages/traits/Assessment/SegmentAssessment.ts) carries that optional key alongside scores. Verdict calculation still checks applicability first and then conditional adherence. An inconclusive score is a completed judgment with insufficient confidence. An incomplete assessment means some step failed to deliver a judgment.
29. [Assessment/Assessment.ts](../packages/traits/Assessment/Assessment.ts) adds the optional key to a pinned violation or dismissal so the identity can leave the checker.
30. [CheckResult/CheckResult.ts](../packages/traits/CheckResult/CheckResult.ts) resolves the eligible segment by location and matches dismissals by both key and location. A mismatched location cannot silently turn a keyed finding into an ordinary one.
31. [Report/Report.ts](../packages/traits/Report/Report.ts) indexes findings with their location and preserves the key when a reviewer supplies a dismissal reason.
32. [Review/acceptDismissals.ts](../packages/traits/Review/acceptDismissals.ts) compares the proposal with the current model, source, trait, location and assessment identity before submitting it to storage.
33. [AssessmentStore.ts](../packages/traits/AssessmentStore.ts) dispatches keyed dismissals to `ReplayStore.dismiss` inside the ordinary write transaction. That function checks the binding, latest row for the selector, existing dismissal and current violation threshold. Unkeyed cases keep the ordinary path.

An accepted exception belongs to the evidence that justified it. A changed export can leave the target file and line untouched yet invalidate the old dismissal. The dismissal write checks the current result and persisted history. It does not run a new workspace check itself.

## 8 · Verify the whole story  (1 file)

34. [test/EvidenceRouting.test.ts](../packages/traits/test/EvidenceRouting.test.ts) is the integration walkthrough. The harness scripts model responses while exercising the checker, SQLite and, in the type case, the real compiler. Read these cases in order.

- **Line 109** shows several questions sharing a batch and only one needing reassessment.
- **Lines 132–165** cover lazy reads, host requirements overriding the shortcut and missing evidence preventing a local pass.
- **Line 166** follows a violation through report creation and dismissal. A comment outside the observed export leaves the dismissal valid. A changed export drops it and a stale proposal is rejected.
- **Line 207** runs the example from the beginning of this guide.
- **Lines 238 onward** exercise retry after inconclusive scores, an added requirement and a truncated replay.

| Run in the compiler example | What replay sees | Model stages for this question |
|---|---|---|
| First check with `x.trim()` | No saved plan. Compiler finds `string`. | Initial judgment → demand → strategy → reassessment |
| Change helper to `x.toUpperCase()` | Same type evidence and key | None |
| Change helper to `Number(x)` | Return type becomes `number` | Reassessment only |

Those are logical stages. Batching can combine many questions in one provider call. The scripted tests demonstrate routing and invalidation. They do not measure how often a live model chooses the right evidence or how much a production run costs.

## The three design questions to take into review

1. **Did we observe enough?** Replay detects changes to what was asked. A local plan cannot notice a newly relevant external fact. A type query cannot detect a behavioral change that preserves the type. For known requirements the host can supply mandatory requests.
2. **Are we paying for the right work?** A cold, ordinary local judgment usually needs a second demand decision. The first nonempty replay reads all selected files into the snapshot, even for a narrow request. The shared cache and lazy compiler amortize this within a check. Measure this on real workspaces.
3. **What happens when evidence is insufficient?** A failed replay produces an incomplete result. The current path has no automatic search for an alternative plan, semantic consumer traversal or multi-step model investigation. These are the boundaries to evaluate before broad rollout.

## Implementation commits

| Round | Commit | Scope |
|---|---|---|
| A | `529cdee3` | Contracts and assessment keys |
| B | `16ef056b` | Bounded replay |
| C | `8d5fa4e2` | Model routing and reassessment |
| D | `fe358893` | Persistence and evidence-specific dismissals |
| E | `b24c0dbc` | TypeScript compiler queries |
