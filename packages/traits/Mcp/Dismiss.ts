import { Array, Effect, FileSystem, Path, Record, Schema as S } from "effect"
import { Tool, Toolkit } from "effect/ai"
import { Digest } from "effect/crypto"
import { ChildProcessSpawner } from "effect/process"

import * as AssessmentStore from "../AssessmentStore.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import * as Input from "../Input/index.ts"
import * as Report from "../Report/index.ts"
import { Reason } from "../schema/Reason.ts"
import * as Trait from "../Trait/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import type * as Hash from "../util/Digest.ts"
import { Findings } from "./Findings.ts"

export const services = [
  AssessmentStore.AssessmentStore,
  GitRoot,
  FileSystem.FileSystem,
  Path.Path,
  Digest.Digest,
  ChildProcessSpawner.ChildProcessSpawner
] as const

const RejectionReason = S.Literals([
  "UnknownOrExpired",
  "Duplicate",
  "NotDismissible",
  "Changed",
  "Unreadable",
  "NoLongerApplicable"
])

export const Dismiss = Tool.make("dismiss", {
  description:
    "Mark verified false positives from the latest evaluate report as passing. Only submit findings with dismissible set to true. Give each ID once with concrete evidence. Returns accepted and rejected IDs with rejection reasons keyed by ID. Resolve unreadable files before evaluating again. Never dismiss a fix or an uncertain finding.",
  parameters: S.Struct({ dismissals: S.NonEmptyArray(S.Struct({ id: Report.FindingId, reason: Reason })) }),
  success: S.Struct({
    accepted: S.Array(Report.FindingId),
    rejected: S.Array(Report.FindingId),
    rejectionReasons: S.Record(S.String, RejectionReason).pipe(S.optionalKey)
  }),
  failure: S.ErrorInstance(),
  dependencies: [...services]
})
  .annotate(Tool.Title, "Dismiss Findings")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)

export const toolkit = Toolkit.make(Dismiss)

export const layer = toolkit.toLayer(
  Effect.gen(function* () {
    const findings = yield* Findings
    return {
      dismiss: Effect.fn("Mcp.dismiss")(function* ({ dismissals }) {
        const reasons = new Map<Report.FindingId, typeof RejectionReason.Type>()
        const groups = Map.groupBy(dismissals, ({ id }) => id)
        const publishedModel = findings.snapshot()?.evaluationContext.model
        const items = Array.flatMap(Array.fromIterable(groups), ([id, entries]) => {
          const versioned = findings.resolve(id)
          const [entry] = entries
          if (versioned === undefined || entry === undefined || entries.length !== 1) {
            reasons.set(id, entries.length > 1 ? "Duplicate" : "UnknownOrExpired")
            return []
          }
          if (versioned === "NotDismissible") {
            reasons.set(id, versioned)
            return []
          }
          return [{ id, dismissal: Report.pinDismissal(versioned, entry.reason) }]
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
            const versions = new Map(Array.map(resolved, ({ file }) => [file.path, file.digest] as const))
            const digests = new Map<Input.FilePin["path"], Hash.Digest | undefined>()
            const candidates: typeof items = []
            for (const item of items) {
              const { file, trait } = item.dismissal
              const { path } = file
              if (!paths.has(path) || versions.get(trait.path) !== trait.digest) {
                reasons.set(item.id, "Changed")
                continue
              }
              if (!digests.has(path)) {
                const input = yield* inputs
                  .read(path)
                  .pipe(Effect.catchTag("InputResolutionError", () => Effect.undefined))
                const digest = input === undefined ? undefined : (yield* Input.pin(input)).digest
                digests.set(path, digest)
              }
              const current = digests.get(path)
              if (current === file.digest) candidates.push(item)
              else reasons.set(item.id, current === undefined ? "Unreadable" : "Changed")
            }
            if (candidates.length === 0) return
            const store = yield* AssessmentStore.AssessmentStore
            const saved = yield* store.dismiss(model, config.threshold, candidates)
            for (const { id } of saved) accepted.push(id)
            findings.dismiss(new Map(Array.map(saved, ({ id, dismissal }) => [id, dismissal.value.reason] as const)))
          }).pipe(
            Effect.provide([Input.layerFromFs, Trait.layerFromFs]),
            Effect.provide(TraitsConfig.layer),
            Effect.withSpan("Mcp.saveDismissals")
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
