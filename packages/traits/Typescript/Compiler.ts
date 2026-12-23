import { createRequire } from "node:module"
import Path from "node:path"

import { Effect, String } from "effect"
import { API } from "typescript/unstable/async"
import { createVirtualFileSystem } from "typescript/unstable/fs"

import type { WorkspacePath } from "../schema/index.ts"

export const root = "/workspace/"

/** Missing virtual files must never fall through to the checkout. Only the compiler's own standard library is external. */
const compiler = (files: ReadonlyMap<WorkspacePath, string | undefined>) => {
  const require = createRequire(import.meta.resolve("typescript"))
  const platform = require.resolve(`@typescript/typescript-${process.platform}-${process.arch}/package.json`)
  const library = `${String.replaceAll(Path.dirname(platform), "\\", "/")}/lib/`
  const sources: Record<string, string> = {}
  for (const [path, content] of files) {
    if (content !== undefined) sources[root + path] = content
  }
  const fs = createVirtualFileSystem(sources)
  return new API({
    fs: {
      ...fs,
      readFile: (path) =>
        String.startsWith(path, library) && /^lib[.\w-]*\.d\.ts$/u.test(String.slice(path, library.length))
          ? undefined
          : (fs.readFile?.(path) ?? null),
      getAccessibleEntries: (path) => fs.getAccessibleEntries?.(path) ?? { files: [], directories: [] }
    }
  })
}

export const request = <A>(run: () => Promise<A>) => Effect.tryPromise({ try: run, catch: () => "Unresolved" as const })

/** A replay owns one lazy compiler process. Each query releases its snapshot even when interrupted. */
export const make = Effect.fn("Typescript.Compiler.make")(function* (
  files: ReadonlyMap<WorkspacePath, string | undefined>
) {
  const api = yield* Effect.acquireRelease(
    Effect.try({ try: () => compiler(files), catch: () => "Unresolved" as const }),
    (api) => Effect.ignore(request(() => api.close()))
  )
  // Finish initialization before concurrent requests can use the API.
  const initial = yield* request(() => api.updateSnapshot())
  yield* request(() => initial.dispose())
  return api
})
