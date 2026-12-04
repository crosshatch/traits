import { NodeServices } from "@effect/platform-node"
import { expect, it } from "@effect/vitest"
import { Effect, FileSystem, Option, Path, String } from "effect"

import * as Skill from "../_util/Skill.ts"
import PackageJson from "../package.json" with { type: "json" }

const normalize = String.replaceAll("\r\n", "\n")

it.effect(
  "reports installed skill copies that differ from the packaged skill",
  Effect.fn("test.Skill.check")(function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const root = yield* fs.makeTempDirectoryScoped({ prefix: "traits-skill-" }).pipe(Effect.flatMap(fs.realPath))
    const packaged = path.resolve(import.meta.dirname, "../skills/traits/SKILL.md")
    const text = yield* fs.readFileString(packaged).pipe(Effect.map(normalize))
    const install = Effect.fnUntraced(function* (skills: string, contents: string) {
      const file = path.join(root, skills, "traits", "SKILL.md")
      yield* fs.makeDirectory(path.dirname(file), { recursive: true })
      yield* fs.writeFileString(file, contents)
      return file
    })
    yield* install(".agents/skills", String.replaceAll("\n", "\r\n")(text))
    const stale = yield* install(".claude/skills", "---\nname: traits\n---\nOutdated guidance.\n")
    const status = yield* Skill.check(root)
    expect(status).toEqual(Option.some({ packaged: yield* fs.realPath(packaged), stale: [stale] }))
    const instructions = Option.flatMap(status, Skill.staleInstructions)
    expect(Option.getOrThrow(instructions)).toContain(`Stale Traits skill: ${stale} differs`)
    expect(Option.getOrThrow(instructions)).toContain(`traits ${PackageJson.version}`)
    yield* fs.remove(stale)
    const current = yield* Skill.check(root)
    expect(Option.flatMap(current, Skill.staleInstructions)).toEqual(Option.none())
  }, Effect.provide(NodeServices.layer))
)

it.effect(
  "replaces stale installed copies with the packaged skill",
  Effect.fn("test.Skill.sync")(function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const root = yield* fs.makeTempDirectoryScoped({ prefix: "traits-skill-sync-" }).pipe(Effect.flatMap(fs.realPath))
    const packaged = path.resolve(import.meta.dirname, "../skills/traits/SKILL.md")
    const stale = path.join(root, ".claude/skills/traits/SKILL.md")
    yield* fs.makeDirectory(path.dirname(stale), { recursive: true })
    yield* fs.writeFileString(stale, "---\nname: traits\n---\nOutdated guidance.\n")
    const updated = yield* Skill.sync(root)
    expect(updated).toEqual(Option.some([stale]))
    const installed = yield* fs.readFileString(stale)
    const expected = yield* fs.readFileString(packaged)
    expect(installed).toBe(expected)
    const repeated = yield* Skill.sync(root)
    expect(repeated).toEqual(Option.some([]))
  }, Effect.provide(NodeServices.layer))
)

it.effect(
  "marks the packaged skill as generated",
  Effect.fn("test.Skill.marker")(function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const text = yield* fs
      .readFileString(path.resolve(import.meta.dirname, "../skills/traits/SKILL.md"))
      .pipe(Effect.map(normalize))
    expect(text).toMatch(/^---\n[\s\S]*?\n---\n\n<!-- DO NOT EDIT BY HAND -->\n/)
  }, Effect.provide(NodeServices.layer))
)
