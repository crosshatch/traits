import { Array, Effect, FileSystem, Option, Path, pipe, Schema as S, String } from "effect"
import { CliError } from "effect/cli"

import * as Frontmatter from "../util/Frontmatter.ts"
import { git } from "../util/git.ts"
import { RetiredTrait, RetiredTraitFrontmatter } from "./RetiredTrait.ts"
import { encodeJsonString, Trait, TraitFrontmatter } from "./Trait.ts"
import { TraitName } from "./TraitName.ts"

/** The directory, within the traits directory, that retired traits are kept in. */
export const retiredDirectory = "retired"

export class TraitCheckError extends S.TaggedError<TraitCheckError>()("TraitCheckError", {
  problems: S.NonEmptyArray(S.String)
}) {
  override get message() {
    return pipe(
      this.problems,
      Array.map((problem) => `– ${problem}`),
      Array.join("\n"),
      (list) => `The traits are not in order:\n${list}`
    )
  }
  override get [CliError.userMessage]() {
    return this.message
  }
}

interface TraitInput {
  readonly text: string
  readonly path: string
}

/** Reads a trait file: strict frontmatter, then the body, when there is one, joined to it. */
export const readTrait = Effect.fnUntraced(function* (input: TraitInput) {
  const { frontmatter, body } = yield* Frontmatter.parse(TraitFrontmatter)(input)
  return yield* S.decodeEffect(Trait)(body === "" ? frontmatter : { ...frontmatter, body })
})

/** Reads a retired trait file the same way. */
export const readRetired = Effect.fnUntraced(function* (input: TraitInput) {
  const { frontmatter, body } = yield* Frontmatter.parse(RetiredTraitFrontmatter)(input)
  return yield* S.decodeEffect(RetiredTrait)(body === "" ? frontmatter : { ...frontmatter, body })
})

/** The trait name a file name is for, when it is one: a kebab-case name followed by .md. */
const nameOf = (file: string): Option.Option<TraitName> =>
  pipe(file, String.endsWith(".md")) ? pipe(file, String.slice(0, -3), S.decodeOption(TraitName)) : Option.none()

interface Located<A> {
  readonly path: string
  readonly trait: A
}

/** The trait name a path in the repository is for, active or retired, when it is one. */
const nameAt = (directory: string, path: string): Option.Option<TraitName> => {
  if (!pipe(path, String.startsWith(`${directory}/`))) {
    return Option.none()
  }
  const inside = pipe(path, String.slice(directory.length + 1))
  const file = pipe(inside, String.startsWith(`${retiredDirectory}/`))
    ? pipe(inside, String.slice(retiredDirectory.length + 1))
    : inside
  return pipe(file, String.includes("/")) ? Option.none() : nameOf(file)
}

/** Every trait, active or retired, that has existed in the history of a commit, by name. */
const namesInHistory = Effect.fnUntraced(function* (cwd: string, directory: string, commit: string) {
  const output = yield* git(["log", "--format=", "--name-only", "--diff-filter=A", commit, "--", `${directory}/`], {
    cwd
  })
  const names = new Set<TraitName>()
  for (const path of String.linesIterator(output)) {
    const name = nameAt(directory, path)
    if (Option.isSome(name)) {
      names.add(name.value)
    }
  }
  return names
})

/** What a trait derived from, as of the last commit reachable from HEAD that added it, active or retired; none when no commit did. */
const derivedFromInHistory = Effect.fnUntraced(function* (cwd: string, directory: string, name: TraitName) {
  const activePath = `${directory}/${name}.md`
  const retiredPath = `${directory}/${retiredDirectory}/${name}.md`
  const output = yield* git(
    ["log", "-1", "--format=%H", "--name-only", "--diff-filter=A", "HEAD", "--", activePath, retiredPath],
    { cwd }
  )
  const [commit, ...added] = String.linesIterator(output)
  const path = Array.findFirst(added, (path) => path === activePath || path === retiredPath)
  if (Option.isNone(path)) {
    return Option.none<ReadonlyArray<TraitName>>()
  }
  const text = yield* git(["show", `${commit}:${path.value}`], { cwd })
  const file = { text, path: path.value }
  const parsed = path.value === activePath ? readTrait(file) : readRetired(file)
  const trait = yield* Effect.option(parsed)
  return Option.some(
    Option.match(trait, {
      onNone: () => [],
      onSome: (trait) => trait.derived?.from ?? []
    })
  )
})

/** The trait files in force that the working tree changed since a commit, where they were in force too. */
const revisedSince = Effect.fnUntraced(function* (cwd: string, directory: string, commit: string) {
  const output = yield* git(["diff", "--name-status", "--no-renames", commit, "--", `${directory}/`], { cwd })
  const revised: Array<string> = []
  for (const line of String.linesIterator(output)) {
    const [status, path = ""] = pipe(line, String.split("\t"))
    const inside = pipe(path, String.slice(directory.length + 1))
    if (status === "M" && !pipe(inside, String.includes("/")) && Option.isSome(nameOf(inside))) {
      revised.push(path)
    }
  }
  return revised
})

const sameNames = Array.makeEquivalence(String.Equivalence)

export interface CheckTraitsOptions {
  /** The directory the traits are kept in, relative to the repository root. */
  readonly directory: string
  /**
   * The commit the traits will be merged into. A trait can derive only from
   * traits that exist now or that existed in this commit's history, since
   * traits added and removed again on the way to it are lost once it merges,
   * as by a squash; and a trait that differs from this commit's must
   * say why. HEAD when omitted.
   */
  readonly base?: string | undefined
  /** The root of the repository; the current directory when omitted. */
  readonly cwd?: string | undefined
}

/**
 * Checks the traits kept in a directory, and the retired ones kept in its
 * retired directory: each file parses and is named for its trait, no name is
 * both in force and retired, each trait derives only from traits that will
 * exist once it merges, and each revision since the base says why.
 */
export const checkTraits = Effect.fnUntraced(function* (options: CheckTraitsOptions) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const cwd = options.cwd ?? path.resolve(".")
  const base = options.base ?? "HEAD"
  const directory = pipe(options.directory, String.replace(/\/+$/u, ""))
  const found: Array<string> = []

  const readAll = <A extends { readonly name: TraitName }>(
    within: string,
    parse: (input: TraitInput) => Effect.Effect<A, { readonly message: string }>
  ) =>
    Effect.gen(function* () {
      const exists = yield* fs.exists(path.join(cwd, within))
      const entries = exists ? yield* fs.readDirectory(path.join(cwd, within)) : []
      const files = Array.sort(Array.filter(entries, String.endsWith(".md")), String.Order)
      const read = yield* Effect.forEach(
        files,
        Effect.fnUntraced(function* (file) {
          const where = `${within}/${file}`
          const text = yield* fs.readFileString(path.join(cwd, where))
          const parsed = yield* Effect.result(parse({ text, path: where }))
          if (parsed._tag === "Failure") {
            found.push(`${where}: ${parsed.failure.message}`)
            return Option.none<Located<A>>()
          }
          const trait = parsed.success
          if (`${trait.name}.md` !== file) {
            found.push(`${where}: the trait is named ${trait.name}, so its file must be ${trait.name}.md.`)
          }
          return Option.some({ path: where, trait })
        }),
        { concurrency: 16 }
      )
      return Array.getSomes(read)
    })

  const active = yield* readAll<Trait>(directory, readTrait)
  const retired = yield* readAll<RetiredTrait>(`${directory}/${retiredDirectory}`, readRetired)

  const activeNames = new Set(Array.map(active, ({ trait }) => trait.name))
  for (const { path: where, trait } of retired) {
    if (activeNames.has(trait.name)) {
      found.push(`${where}: ${trait.name} is retired, so its name stays reserved and no trait in force may take it.`)
    }
  }

  // Derivations name only traits that will still exist once the change merges.
  const current = new Set([...activeNames, ...Array.map(retired, ({ trait }) => trait.name)])
  const unknown = Array.flatMap([...active, ...retired], ({ path: where, trait }) =>
    pipe(
      trait.derived?.from ?? Array.empty<TraitName>(),
      Array.filter((from) => !current.has(from)),
      Array.map((from) => ({ where, from }))
    )
  )
  if (Array.isReadonlyArrayNonEmpty(unknown)) {
    const kept = yield* namesInHistory(cwd, directory, base)
    const lasting = (name: TraitName) => current.has(name) || kept.has(name)

    /** What a trait that will not last derived from, followed back to traits that will; none when it never existed. */
    const lastingSources = Effect.fnUntraced(function* (name: TraitName) {
      const first = yield* derivedFromInHistory(cwd, directory, name)
      if (Option.isNone(first)) {
        return first
      }
      const resolved: Array<TraitName> = []
      const seen = new Set<TraitName>([name])
      const pending = [...first.value]
      for (let source = pending.shift(); source !== undefined; source = pending.shift()) {
        if (seen.has(source)) {
          continue
        }
        seen.add(source)
        if (lasting(source)) {
          resolved.push(source)
        } else {
          const further = yield* derivedFromInHistory(cwd, directory, source)
          pending.push(...Option.getOrElse(further, () => []))
        }
      }
      return Option.some<ReadonlyArray<TraitName>>(Array.sort(resolved, String.Order))
    })

    for (const { where, from } of unknown) {
      if (lasting(from)) {
        continue
      }
      const derives = `${where}: it derives from ${from}`
      const sources = yield* lastingSources(from)
      if (Option.isNone(sources)) {
        found.push(`${derives}, which is not a trait and never was one.`)
      } else if (Array.isReadonlyArrayNonEmpty(sources.value)) {
        found.push(
          `${derives}, which was added and removed in this change and will not exist once it merges; derive from ${Array.join(sources.value, ", ")} instead.`
        )
      } else {
        found.push(
          `${derives}, which was added and removed in this change and will not exist once it merges; it derived from no trait that will, so leave it out.`
        )
      }
    }
  }

  // A trait that changed since the base says why: in a new revision, or in a new derivation.
  const byPath = new Map(Array.map(active, (located) => [located.path, located.trait] as const))
  const revised = yield* revisedSince(cwd, directory, base)
  for (const where of revised) {
    const now = byPath.get(where)
    const before = yield* git(["show", `${base}:${where}`], { cwd }).pipe(
      Effect.flatMap((text) => readTrait({ text, path: where })),
      Effect.option
    )
    if (now === undefined || Option.isNone(before)) {
      continue
    }
    const was = yield* encodeJsonString(before.value)
    const is = yield* encodeJsonString(now)
    const derivedAnew =
      now.derived !== undefined &&
      (before.value.derived === undefined ||
        before.value.derived.because !== now.derived.because ||
        !sameNames(before.value.derived.from, now.derived.from))
    const revisionAnew = now.revision !== undefined && now.revision !== before.value.revision
    if (was !== is && !derivedAnew && !revisionAnew) {
      found.push(`${where}: it was revised, so say why in its revision.`)
    }
  }

  if (Array.isReadonlyArrayNonEmpty(found)) {
    return yield* TraitCheckError.make({ problems: found })
  }
  return { active: active.length, retired: retired.length }
})
