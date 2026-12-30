import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import { pipe } from "effect/Function"
import * as Path from "effect/Path"
import * as Record from "effect/Record"
import * as S from "effect/Schema"
import * as VariantSchema from "effect/schema/VariantSchema"
import * as String from "effect/String"

import { GitRoot } from "../Git/index.ts"
import {
  Checks,
  Digest,
  FilePin,
  GlobPatterns,
  type Input,
  Reason,
  RegexPatterns,
  type ResolvedFile,
  WorkspacePath
} from "../schema/index.ts"
import { CurrentTraitsConfig } from "../TraitsConfig/index.ts"
import { CurrentTraitsLock } from "../TraitsLock/index.ts"
import * as Frontmatter from "../util/Frontmatter.ts"
import * as WorkspaceFiles from "../WorkspaceFiles.ts"
import * as TraitLocation from "./TraitLocation.ts"
import { TraitResolutionError } from "./TraitResolutionError.ts"

/** A descriptive kebab-case trait name. */
export type TraitName = typeof TraitName.Type
export const TraitName = S.String.check(Checks.isKebabCasePattern).pipe(S.brand("traits/Trait/TraitName")).annotate({
  description: "A descriptive kebab-case trait name starting with a letter, without a redundant trait- prefix."
})

const V = VariantSchema.make({
  variants: ["trait", "frontmatter", "guidance", "criteria", "claim", "revision"],
  defaultVariant: "trait"
})

const Definition = V.Struct({
  /** A descriptive kebab-case trait name starting with a letter, without a redundant trait- prefix. */
  name: TraitName.pipe(V.FieldOnly(["trait", "frontmatter"])),
  /** Glob patterns for the files the trait applies to, relative to the workspace root. */
  path: GlobPatterns.GlobPatterns.annotateKey({
    description: "Glob patterns for the files the trait applies to, relative to the workspace root."
  }).pipe(S.optionalKey, V.FieldOnly(["trait", "frontmatter", "claim"])),
  /** Regular expressions the text must match: a file's contents, or a tool call's parameters serialized as JSON. */
  content: RegexPatterns.RegexPatterns.annotateKey({
    description:
      "Regular expressions the text must match: a file's contents, or a tool call's parameters serialized as JSON."
  }).pipe(S.optionalKey, V.FieldOnly(["trait", "frontmatter", "claim"])),
  /** The kind of artifact, action, transaction, relationship, or situation to identify and assess. */
  subject: S.String.check(Checks.isNonBlankPattern, S.isMaxLength(500))
    .annotateKey({
      description: "The kind of artifact, action, transaction, relationship, or situation to identify and assess."
    })
    .pipe(S.optionalKey),
  /** The assertion to assess; omitted for guidance-only traits that produce no assertion assessment. */
  assertion: S.String.check(Checks.isNonBlankPattern, S.isMaxLength(4_000))
    .annotateKey({
      description: "The assertion to assess; omitted for guidance-only traits that produce no assertion assessment."
    })
    .pipe(S.optionalKey),
  /** What the trait aims to achieve or protect, and why that matters. */
  purpose: Reason.annotateKey({
    description: "What the trait aims to achieve or protect, and why that matters."
  }).pipe(V.FieldExcept(["revision"])),
  /** Instructions for an agent to gather context without editing files before the trait is checked. */
  prelude: S.String.check(Checks.isNonBlankPattern)
    .annotateKey({
      description: "Instructions for an agent to gather context without editing files before the trait is checked."
    })
    .pipe(S.optionalKey, V.FieldOnly(["trait", "frontmatter"])),
  body: S.String.check(Checks.isNonBlankPattern, S.isMaxLength(1_000_000))
    .annotate({
      description: "Arbitrary context to include in the trait check, such as good/bad example diffs."
    })
    .pipe(S.optionalKey, V.FieldOnly(["trait", "guidance", "criteria"])),
  trait: V.Field({ revision: WorkspacePath }),
  reason: Reason.pipe(V.FieldOnly(["revision"]))
})

/** A complete trait definition combining its frontmatter and optional Markdown body. */
export type Trait = typeof Trait.Type
export const Trait = V.extract(Definition, "trait").annotate({
  identifier: "Trait",
  description: "A complete trait definition combining its frontmatter and optional Markdown body."
})

/** The trait's name and purpose, with optional file filters, subject, assertion and prelude. */
export type TraitFrontmatter = typeof TraitFrontmatter.Type
export const TraitFrontmatter = V.extract(Definition, "frontmatter").annotate({
  description: "The trait's name and purpose, with optional file filters, subject, assertion, and prelude."
})

/** The trait's requirements, purpose and supporting context for reviewing findings. */
export type TraitGuidance = typeof TraitGuidance.Type
export const TraitGuidance = V.extract(Definition, "guidance").annotate({
  description: "The trait's requirements, purpose, and supporting context for reviewing findings."
})

/** The criteria for determining whether a trait applies and its assertion holds. */
export type TraitCriteria = typeof TraitCriteria.Type
export const TraitCriteria = V.extract(Definition, "criteria").annotate({
  description: "The criteria for determining whether a trait applies and its assertion holds."
})

/** A trait's criteria and the file that holds them, which is all the decision model is given of a trait. */
export type PlacedCriteria = typeof PlacedCriteria.Type
export const PlacedCriteria = S.Struct({
  path: WorkspacePath.annotateKey({
    description: "The workspace-relative path of the file that holds the trait."
  }),
  criteria: TraitCriteria
}).annotate({
  description: "A trait's criteria and the file that holds them, which is all the decision model is given of a trait."
})

/** What a trait requires and of what, which is all that one trait is compared with another by. */
export type TraitClaim = typeof TraitClaim.Type
export const TraitClaim = V.extract(Definition, "claim").annotate({
  description: "What a trait requires and of what, which is all that one trait is compared with another by."
})

/** Proposed changes to a trait file's subject or assertion and the reason for them. */
export type TraitRevision = typeof TraitRevision.Type
export const TraitRevision = V.extract(Definition, "revision").annotate({
  description:
    "Proposed changes to a trait file's subject or assertion and the reason for them. Omitted fields remain unchanged."
})

/** A trait is pinned by its placed criteria, which are all the decision model judges by. Other edits leave its pin unchanged. */
export const pin = Effect.fn("Trait.pin")(function* ({
  path,
  content
}: {
  readonly path: string
  readonly content: Trait
}) {
  const placed = yield* pipe({ path, criteria: content }, S.decodeEffect(PlacedCriteria))
  const digest = yield* pipe(placed, Digest.fromJson(PlacedCriteria))
  return yield* pipe(
    { path, digest },
    S.decodeEffect(FilePin.FilePin),
    Effect.map((pin) => ({ pin, content }) satisfies ResolvedFile.ResolvedFile<Trait>)
  )
})

export const resolve = Effect.fn("Trait.resolve")(function* (input: Input) {
  const { frontmatter, body } = yield* pipe(input, Frontmatter.parse(TraitFrontmatter))
  const content = yield* pipe(body === "" ? frontmatter : { ...frontmatter, body }, S.decodeEffect(Trait))
  return yield* pin({ path: input.path, content })
})

/** Reads and parses one trait file, named by its workspace-relative path. */
export const read = Effect.fn("Trait.read")(
  function* (file: WorkspacePath) {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const { root } = yield* GitRoot
    const text = yield* fs.readFileString(path.join(root, file))
    return yield* resolve({ path: file, content: text })
  },
  (effect, file) => Effect.mapError(effect, (cause) => TraitResolutionError.make({ path: file, cause }))
)

/** The sorted paths of every trait file, whether or not disable covers it: those Git lists, and those from elsewhere that the lock file enables and that still hold the definition that was enabled. */
export const located = Effect.gen(function* () {
  const { enabled } = yield* CurrentTraitsLock
  const local = yield* WorkspaceFiles.select(TraitLocation.isFile)
  return yield* Effect.filter(
    Array.filter(Record.toEntries(enabled), ([file]) => TraitLocation.isFile(file) && !Array.contains(local, file)),
    ([file, accepted]) =>
      read(file).pipe(
        Effect.flatMap((trait) => pipe(trait.content, Digest.fromJson(Trait))),
        Effect.map((current) => current === accepted),
        Effect.catchTags({ TraitResolutionError: () => Effect.succeed(false) })
      ),
    { concurrency: 16 }
  ).pipe(Effect.map((acquired) => Array.sort([...local, ...Array.map(acquired, ([file]) => file)], String.Order)))
}).pipe(Effect.withSpan("Trait.located"))

/** The trait files split into those that apply and those that disable covers, each sorted by path. */
export const partitioned = Effect.gen(function* () {
  const { disable } = yield* CurrentTraitsConfig
  const files = yield* located
  const covered = GlobPatterns.covering(disable)
  return { enabled: Array.filter(files, (file) => !covered(file)), disabled: Array.filter(files, covered) }
}).pipe(Effect.withSpan("Trait.partitioned"))

/** The sorted paths of the trait files that apply: those located that disable does not cover. */
export const discover = Effect.map(partitioned, (groups) => groups.enabled).pipe(Effect.withSpan("Trait.discover"))

/** Every trait definition of the project: Markdown directly inside *traits directories, among the files Git lists and those the lock file enables. Fails on the first one that cannot be resolved. */
export const traits = discover.pipe(Effect.flatMap(Effect.forEach(read, { concurrency: 16 })))
