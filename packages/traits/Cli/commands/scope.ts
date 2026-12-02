import { Array, Console, Effect, pipe, Schema as S } from "effect"
import { Argument, Command, Flag } from "effect/cli"

import * as LocalPreludeAgent from "../../local/LocalPreludeAgent.ts"
import * as LocalRun from "../../local/LocalRun.ts"
import { TraitAnchors } from "../../Trait/TraitAnchors.ts"
import { TraitMatch } from "../../Trait/TraitMatch.ts"
import { TraitSignals } from "../../Trait/TraitSignals.ts"
import { WorkspaceTraitCollection } from "../../TraitCollection/WorkspaceTraitCollection.ts"
import * as TraitScope from "../../TraitScope/TraitScope.ts"
import * as ResolvedTrait from "../../TraitSelection/ResolvedTrait.ts"
import { TraitSelectionId } from "../../TraitSelection/TraitSelectionId.ts"
import { CommandFailed } from "../CommandExit.ts"

// A few agents at a time, as a run carries out a few preludes at a time.
const agentsAtOnce = 4

/** What was proposed for each trait, as JSON. */
const Proposals = S.Array(
  S.Struct({
    name: S.String,
    match: S.optionalKey(TraitMatch),
    anchors: S.optionalKey(TraitAnchors),
    signals: S.optionalKey(TraitSignals),
    reason: S.optionalKey(S.String),
    problems: S.Array(S.String),
    files: S.Struct({ matched: S.Int, of: S.Int })
  })
)

export const scope = Command.make(
  "scope",
  {
    selections: Argument.String("selections").pipe(
      Argument.withSchema(TraitSelectionId),
      Argument.withDescription(
        "Selections declared in traits/config.json whose traits to narrow; the selection with the ID default when omitted"
      ),
      Argument.atLeast(0)
    ),
    write: Flag.Boolean("write").pipe(
      Flag.withDefault(false),
      Flag.withDescription("Write what is proposed into the trait files, rather than only printing it")
    ),
    json: Flag.Boolean("json").pipe(
      Flag.withDefault(false),
      Flag.withDescription("Print what is proposed as JSON instead of a readable summary")
    ),
    batchSize: Flag.Int("batch-size").pipe(
      Flag.withSchema(S.Int.check(S.isBetween({ minimum: 1, maximum: 50 }))),
      Flag.withDefault(10),
      Flag.withDescription("How many traits the agent is asked about at once")
    )
  },
  Effect.fn("scope")(
    function* ({ batchSize, json, selections, write }) {
      const { config, files } = yield* LocalRun.prepare
      if (config.prelude === undefined) {
        return yield* CommandFailed.make({
          reason:
            "traits scope asks the agent named under prelude in traits/config.json, and none is named. Name one, such as codex exec with a read-only sandbox, then run again."
        })
      }
      const resolved = yield* ResolvedTrait.fromSelections(selections)
      // Only the workspace's own traits can be written; those of a source are kept as the source has them.
      const traits = pipe(
        resolved,
        Array.filter(({ reference, trait }) => reference.source === undefined && TraitScope.isUnscoped(trait)),
        Array.map(({ trait }) => trait)
      )
      const agent = yield* LocalPreludeAgent.ask(config.prelude)
      const proposals = yield* TraitScope.propose({
        traits,
        files,
        ask: (instructions) =>
          Effect.mapBoth(agent(instructions), {
            onSuccess: ({ found }) => found,
            onFailure: (reason) => TraitScope.ScopeAgentError.make({ reason })
          }),
        batchSize,
        concurrency: agentsAtOnce
      })
      if (json) {
        const encoded = yield* pipe(proposals, S.encodeEffect(Proposals), Effect.orDie)
        yield* Console.log(JSON.stringify(encoded, null, 2))
      } else {
        yield* Console.log(TraitScope.format(proposals))
      }
      if (write) {
        const collection = yield* WorkspaceTraitCollection
        const written = yield* Effect.forEach(
          Array.filter(proposals, TraitScope.proposesAny),
          (proposal) => collection.update(proposal.name, TraitScope.applyTo(proposal)),
          { concurrency: 1 }
        )
        yield* Console.error(`Wrote ${written.length} trait file(s).`)
      }
    },
    (effect) =>
      effect.pipe(
        Effect.catchIf(
          (error) => error._tag !== "CommandFailed",
          (error) => CommandFailed.make({ reason: error.message })
        )
      )
  )
).pipe(
  Command.withDescription(
    "Propose match patterns, and anchors or else signals, for the traits in the given selections that lack them, or in the selection with the ID default when none is given, by asking the agent named under prelude in traits/config.json, which is run from the workspace root and should only read. Prints what it proposes for review; --write writes it into the workspace's own trait files. Patterns that match no project file, anchors and signals that no project file contains, and patterns that leave out more than two in five of the files that contain a trait's anchors or signals are turned away."
  )
)
