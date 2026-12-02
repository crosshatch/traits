import { Array, Console, DateTime, Effect, Option, Schema as S } from "effect"
import { Command, Flag } from "effect/cli"

import * as LocalRun from "../../local/LocalRun.ts"
import type { Trait } from "../../Trait/Trait.ts"
import { matchesFile } from "../../Trait/TraitMatch.ts"
import { TraitName } from "../../Trait/TraitName.ts"
import { fingerprintOf, type ScopeStanding, standingOf, TraitScopeCertification } from "../../Trait/TraitScope.ts"
import { WorkspaceTraitCollection } from "../../TraitCollection/WorkspaceTraitCollection.ts"
import { CommandFailed } from "../CommandExit.ts"

const count = (value: number) => new Intl.NumberFormat("en-US").format(value)

// Enough examples to judge the patterns by, few enough to read.
const examples = 5

/** What a reviewer needs to judge a trait's match patterns: which project files they let through, and which of the files the trait is known to apply to they leave out. */
const review = (trait: Trait, standing: ScopeStanding, paths: ReadonlyArray<string>): string => {
  const { match, scope } = trait
  const why =
    standing === "Stale" && scope?.certified !== undefined
      ? `certified by ${scope.certified.by} at ${scope.certified.at}, but the trait has changed since`
      : "generated, not certified"
  if (match === undefined) {
    return `${trait.name} (${why})\n  no match patterns: every file is checked`
  }
  const matches = matchesFile(match)
  const through = Array.filter(paths, matches)
  const evidence = scope?.evidence
  const missed = evidence === undefined ? [] : Array.filter(evidence, (path) => !matches(path))
  return Array.join(
    [
      `${trait.name} (${why})`,
      `  match: ${Array.join(Array.ensure(match), ", ")}`,
      `  lets through ${count(through.length)} of ${count(paths.length)} project files${Array.isReadonlyArrayNonEmpty(through) ? `, such as ${Array.join(Array.take(through, examples), ", ")}` : ""}`,
      evidence !== undefined
        ? `  lets through ${evidence.length - missed.length} of the ${evidence.length} files the trait is known to apply to${Array.isReadonlyArrayNonEmpty(missed) ? `; leaves out ${Array.join(missed, ", ")}` : ""}`
        : "  names no files the trait is known to apply to"
    ],
    "\n"
  )
}

export const scopes = Command.make(
  "scopes",
  {
    certify: Flag.String("certify").pipe(
      Flag.withSchema(TraitName),
      Flag.withMetavar("trait"),
      Flag.withDescription(
        "Certify the match patterns of the workspace's own trait with this name, for the trait as it is now, so a run trusts them to leave files out"
      ),
      Flag.optional
    ),
    by: Flag.String("by").pipe(
      Flag.withMetavar("name"),
      Flag.withDescription("Who certifies the patterns, recorded with the certification; required with --certify"),
      Flag.optional
    )
  },
  Effect.fn("scopes")(
    function* ({ by, certify }) {
      const own = yield* WorkspaceTraitCollection
      if (Option.isSome(certify)) {
        const name = certify.value
        if (Option.isNone(by)) {
          return yield* CommandFailed.make({ reason: "Name who certifies the patterns with --by." })
        }
        const trait = yield* own.get(name)
        if (trait.match === undefined || trait.scope === undefined || trait.scope.origin === "authored") {
          return yield* CommandFailed.make({
            reason: `${name} has no generated match patterns to certify: a run already trusts patterns a person wrote.`
          })
        }
        const now = yield* DateTime.now
        const fingerprint = yield* fingerprintOf(trait)
        const certified = yield* S.decodeEffect(TraitScopeCertification)({
          by: by.value,
          at: DateTime.formatIso(now),
          fingerprint
        }).pipe(Effect.mapError((cause) => CommandFailed.make({ reason: `--by is not a name: ${cause.message}` })))
        const scope = trait.scope
        yield* own.update(name, (current) => ({ ...current, scope: { ...scope, certified } }))
        return yield* Console.log(`Certified the match patterns of ${name}; a run now trusts them to leave files out.`)
      }
      const { files } = yield* LocalRun.prepare
      const paths = yield* files.paths
      const names = yield* own.names
      const traits = yield* Effect.forEach(names, (name) => own.get(name), { concurrency: 1 })
      const standings = yield* Effect.forEach(
        traits,
        (trait) => Effect.map(standingOf(trait), (standing) => ({ trait, standing })),
        { concurrency: 1 }
      )
      const provisional = Array.filter(standings, ({ standing }) => standing === "Uncertified" || standing === "Stale")
      const certified = Array.filter(standings, ({ standing }) => standing === "Certified").length
      const totals = `Generated match patterns: ${provisional.length} not certified, ${certified} certified. Certify a trait's patterns with traits scopes --certify <trait> --by <name>.`
      return yield* Console.log(
        Array.join([...Array.map(provisional, ({ standing, trait }) => review(trait, standing, paths)), totals], "\n\n")
      )
    },
    (effect) =>
      effect.pipe(
        Effect.catchIf(
          (error) => !S.is(CommandFailed)(error),
          (error) => CommandFailed.make({ reason: error.message })
        )
      )
  )
).pipe(
  Command.withDescription(
    "List the workspace's own traits whose match patterns a tool generated and no person has certified for the trait as it is, each with the project files the patterns let through and the files the trait is known to apply to that they leave out. --certify <trait> --by <name> certifies a trait's patterns, so a run trusts them to leave files out until the trait's subject, assertion, or patterns change."
  )
)
