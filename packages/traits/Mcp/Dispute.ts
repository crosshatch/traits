import { Array, Effect, FileSystem, Path, pipe, Record, Schema as S } from "effect"
import { Tool, Toolkit } from "effect/ai"
import { Digest } from "effect/crypto"
import { ChildProcessSpawner } from "effect/process"

import type { Dispute as FindingDispute } from "../Assessment/Dispute.ts"
import { DisputeReason } from "../Assessment/DisputeReason.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import * as Input from "../Input/index.ts"
import * as Report from "../Report/index.ts"
import * as Trait from "../Trait/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import * as TraitsState from "../TraitsState/index.ts"
import * as Hash from "../util/Digest.ts"
import { Findings } from "./Findings.ts"

export const services = [
  TraitsState.TraitsStateStore,
  GitRoot,
  FileSystem.FileSystem,
  Path.Path,
  Digest.Digest,
  ChildProcessSpawner.ChildProcessSpawner
] as const

const Rejection = S.Literals(["UnknownOrExpired", "Duplicate", "Changed", "Unreadable", "NoLongerApplicable"])

export const Dispute = Tool.make("dispute", {
  description:
    "Mark verified false positives from the latest evaluate report as passing. Give each ID once with concrete evidence. Returns accepted and rejected IDs with rejection reasons keyed by ID. Resolve unreadable files before evaluating again. Never dispute a fix or an uncertain finding.",
  parameters: S.Struct({ disputes: S.NonEmptyArray(S.Struct({ id: Report.FindingId, reason: DisputeReason })) }),
  success: S.Struct({
    accepted: S.Array(Report.FindingId),
    rejected: S.Array(Report.FindingId),
    rejectionReasons: S.Record(S.String, Rejection).pipe(S.optionalKey)
  }),
  failure: S.ErrorInstance(),
  dependencies: [...services]
})
  .annotate(Tool.Title, "Dispute findings")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)

export const toolkit = Toolkit.make(Dispute)

export const layer = toolkit.toLayer(
  Effect.gen(function* () {
    const findings = yield* Findings
    return {
      dispute: Effect.fn("Mcp.dispute")(function* ({ disputes }) {
        const reasons = new Map<Report.FindingId, typeof Rejection.Type>()
        const groups = Map.groupBy(disputes, ({ id }) => id)
        const publishedModel = findings.model()
        const items = Array.flatMap(Array.fromIterable(groups), ([id, entries]) => {
          const versioned = findings.resolve(id)
          const [entry] = entries
          if (versioned === undefined || entry === undefined || entries.length !== 1) {
            reasons.set(id, entries.length > 1 ? "Duplicate" : "UnknownOrExpired")
            return []
          }
          const { finding, fileDigest, traitDigest } = versioned
          return [{ id, dispute: Report.disputeFor(finding, entry.reason), fileDigest, traitDigest }]
        })
        const accepted: Array<Report.FindingId> = []
        if (items.length > 0) {
          yield* Effect.gen(function* () {
            const config = yield* TraitsConfig.CurrentTraitsConfig
            const model = config.models.decision
            if (publishedModel === undefined || !TraitsConfig.sameDecisionModel(publishedModel, model)) {
              for (const item of items) reasons.set(item.id, "Changed")
              return
            }
            const inputs = yield* Input.InputResolver
            const traits = yield* Trait.TraitResolver
            const selected = yield* inputs.paths
            const resolved = yield* traits.traits
            const paths = new Set(selected)
            const versions = new Map(Array.map(resolved, ({ trait, digest }) => [trait.name, digest] as const))
            const digests = new Map<FindingDispute["path"], Hash.Digest | undefined>()
            const candidates: typeof items = []
            for (const item of items) {
              const {
                dispute: { path, trait },
                fileDigest,
                traitDigest
              } = item
              if (!paths.has(path) || versions.get(trait) !== traitDigest) {
                reasons.set(item.id, "Changed")
                continue
              }
              if (!digests.has(path)) {
                const input = yield* inputs
                  .read(path)
                  .pipe(Effect.catchTag("InputResolutionError", () => Effect.undefined))
                const digest = input === undefined ? undefined : yield* pipe(input.content, Hash.digest(S.String))
                digests.set(path, digest)
              }
              const current = digests.get(path)
              if (current === fileDigest) candidates.push(item)
              else reasons.set(item.id, current === undefined ? "Unreadable" : "Changed")
            }
            if (candidates.length === 0) return
            const store = yield* TraitsState.TraitsStateStore
            yield* store.update((state) => {
              const result = TraitsState.applyDisputes(state, model, candidates, config.threshold)
              for (const { id } of result.accepted) accepted.push(id)
              return result.state
            })
            findings.expire(accepted)
          }).pipe(
            Effect.provide([Input.layerFromFs, Trait.layerFromFs]),
            Effect.provideServiceEffect(TraitsConfig.CurrentTraitsConfig, TraitsConfig.load),
            Effect.withSpan("Mcp.saveDisputes")
          )
        }
        const saved = new Set(accepted)
        const rejected = Array.filter(groups.keys(), (id) => !saved.has(id))
        if (rejected.length === 0) return { accepted, rejected }
        const rejectionReasons = Record.fromIterableWith(rejected, (id) => [
          String(id),
          reasons.get(id) ?? "NoLongerApplicable"
        ])
        return { accepted, rejected, rejectionReasons }
      })
    }
  })
)
