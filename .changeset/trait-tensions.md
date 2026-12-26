---
"traits": minor
---

`traits tensions` finds traits that duplicate, contradict or overlap one
another, and with `--resolve` has the configured agent settle them. Every trait
is compared with every other by the decision model. Answers are saved in
`traits.sqlite` in the new `comparisons` table, so a later run asks only about
traits that changed. An existing `traits.sqlite` has to gain the table. Traits
shows the SQL needed to update the store. The resolver reports its reasons and
remembers explicit false positives. Use `--verbose` to see saved dismissals.
Predictions at or below 50% are reported as uncertain and excluded from
automatic resolution. `traits prune` also deletes the saved comparisons the
checkout cannot reuse.

`reflect` no longer runs the configured agent to draft traits. After screening,
it compares the feedback with every existing trait and returns the ones it may
repeat, contradict or refine in `related`, the directories that hold traits in
`directories`, and drafting instructions. The calling agent drafts from the
conversation. `proposeTraits` now takes `changes` in place of `traits`: one to
four evolutions as `evolve` takes them, so a proposal can revise, merge, split
or remove existing traits as well as add one. It compares each trait a change
would write with every trait the change keeps. A change in tension is not put to
the user: a new `Reconcile` status lists it with its tensions and asks the
client to draft one to three alternatives that settle them, which it passes back
as `{ change, alternatives }`. The user then picks an alternative, keeps both
traits as first proposed, or skips. Each proposal in the `Review` status holds
`adoptions` keyed by option label. `evolve` takes optional `dismissals` for the
pairs the user chose to keep, which are then no longer reported. The `Approved`
status of `proposeTraits` now holds `adoptions`, each with an `evolution` and
its `dismissals`, in place of `evolutions`. `Evolution.derive`, `TraitDrafts`
and `InvalidProposalError` are removed, and `reflect` no longer fails with an
agent error or a timeout.

`traits.json` accepts an optional `models.embedding`, written as
`provider/model` and reached through OpenAI's own client, or through the
OpenAI-compatible embeddings endpoint of OpenRouter and Cloudflare. Nothing
embeds with it yet.

What is common to every model provider now lives in `Provider`: the
`ModelProvider` literals (formerly `DecisionModelProvider`), `ModelReference`
and `ModelReferenceFromString` (formerly `DecisionModel` and
`DecisionModelFromString` in `TraitsConfig`), `sameModelReference`, the provider
credentials and `retryRateLimited`. `DecisionModelError` is renamed
`ProviderError` and gains a `role`, as does `PreflightIssue`'s
`CredentialsMissing`.
