import { Array, Effect, FileSystem, Option, Path, pipe, String } from "effect"

import PackageJson from "../package.json" with { type: "json" }

/** Project-local skill directories that agents discover; linked and copied installs both land here. */
export const skillDirectories = [".agents/skills", ".claude/skills", ".opencode/skills"] as const

export interface SkillStatus {
  /** Absolute path of the SKILL.md packaged with the running server. */
  readonly packaged: string
  /** Absolute paths of installed SKILL.md copies whose contents differ from the packaged skill. */
  readonly stale: ReadonlyArray<string>
}

const normalize = String.replaceAll("\r\n", "\n")

export const check = Effect.fn("Skill.check")(function* (projectRoot: string) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const module = yield* path.fromFileUrl(new URL(import.meta.url))
  // Source modules sit one level below the package root; built modules sit one level deeper, under dist.
  const candidates: Array<string> = Array.map(["..", "../.."], (up) =>
    path.resolve(path.dirname(module), up, "skills", "traits", "SKILL.md")
  )
  const found = yield* Effect.filter(candidates, fs.exists, { concurrency: "unbounded" })
  if (!Array.isArrayNonEmpty(found)) return Option.none<SkillStatus>()
  const packaged = yield* fs.realPath(found[0])
  const expected = yield* fs.readFileString(packaged).pipe(Effect.map(normalize))
  const copies: Array<string> = Array.map(skillDirectories, (skills) =>
    path.join(projectRoot, skills, "traits", "SKILL.md")
  )
  const installed = yield* Effect.filter(copies, fs.exists, { concurrency: "unbounded" })
  const stale = yield* Effect.filter(
    installed,
    (file) => fs.readFileString(file).pipe(Effect.map((text) => normalize(text) !== expected)),
    { concurrency: "unbounded" }
  )
  return Option.some<SkillStatus>({ packaged, stale })
})

/** Replaces each stale installed copy with an exact copy of the packaged skill and returns the paths it updated. */
export const sync = Effect.fn("Skill.sync")(function* (projectRoot: string) {
  const fs = yield* FileSystem.FileSystem
  const status = yield* check(projectRoot)
  if (Option.isNone(status)) return Option.none<ReadonlyArray<string>>()
  const { packaged, stale } = status.value
  // Removing first replaces a stale symlink itself instead of writing through it to its target.
  yield* Effect.forEach(stale, (file) => fs.remove(file).pipe(Effect.andThen(fs.copyFile(packaged, file))))
  return Option.some(stale)
})

export const staleInstructions = (status: SkillStatus): Option.Option<string> =>
  Array.isReadonlyArrayNonEmpty(status.stale)
    ? Option.some(
        String.stripMargin(`
        | Stale Traits skill: ${pipe(status.stale, Array.join(", "))} ${status.stale.length === 1 ? "differs" : "differ"} from the skill packaged with this server (traits ${PackageJson.version}). Before other work, replace each listed SKILL.md with an exact copy of ${status.packaged}. Installed copies are generated and marked DO NOT EDIT BY HAND; outdated guidance conflicts with this server's tools. Running "traits sync-skill" with the project's package runner, or rerunning the package manager or skills CLI installation that created a copy, is equivalent. Tell the user the skill was updated, and reload skills if the agent caches them.
        `)
      )
    : Option.none()
