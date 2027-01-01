import { fileURLToPath } from "node:url"

import { assert } from "@effect/vitest"
import * as Config from "effect/Config"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"
import * as ChildProcess from "effect/process/ChildProcess"

import * as ProcessUtil from "../util/ProcessUtil.ts"
import * as TempRepo from "./TempRepo.ts"

export const entry = fileURLToPath(new URL("../Cli/main.ts", import.meta.url))

export const example = {
  "traits/example.md": "---\nname: example\npurpose: Example\nassertion: Avoid bad.\n---\n"
}

/** A fresh repository and a source CLI with an isolated home and an offline provider. */
export const make = Effect.fnUntraced(function* (files: Record<string, string>) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const home = yield* fs.makeTempDirectoryScoped().pipe(Effect.flatMap(fs.realPath))
  const env = {
    PATH: yield* Config.String("PATH"),
    HOME: home,
    USERPROFILE: home,
    XDG_CONFIG_HOME: home,
    XDG_CACHE_HOME: home,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: path.join(home, "gitconfig"),
    CI: "true",
    DO_NOT_TRACK: "1",
    OPENAI_API_KEY: "test",
    NODE_OPTIONS: `--import=${import.meta.resolve("./workers/OfflineProviderPreload.ts")}`
  }
  const root = yield* TempRepo.make({
    ".gitignore": "node_modules/\n/traits.sqlite\n/traits.sqlite-*\n",
    "traits.json": '{"models":{"decision":"openai/test"},"concurrency":1,"include":["**/*.ts"]}',
    ...files
  })
  const run = Effect.fnUntraced(function* (
    args: ReadonlyArray<string>,
    {
      cwd = root,
      variables = {},
      code = 0
    }: {
      readonly cwd?: string
      readonly variables?: Record<string, string | undefined>
      readonly code?: number
    } = {}
  ) {
    const { exit } = yield* ChildProcess.make(
      process.execPath,
      ["--import", import.meta.resolve("reylo/register"), entry, ...args],
      {
        cwd,
        env: { ...env, ...variables }
      }
    ).pipe(ProcessUtil.run)
    assert.strictEqual(exit.exitCode, code, exit.stderr)
    return exit.stderr
  })
  return { root, env, run }
})
