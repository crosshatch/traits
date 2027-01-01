import * as NodeServices from "@effect/platform-node/NodeServices"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import { pipe } from "effect/Function"
import * as Order from "effect/Order"
import * as Path from "effect/Path"
import * as Record from "effect/Record"
import * as S from "effect/Schema"
import reylo from "reylo/rolldown"
import { defineConfig } from "vite-plus"
import type { Rolldown } from "vite-plus/pack"

/** The license of the package in a directory, with the files that state it. Some packages only name it in their manifest. */
const license = Effect.fnUntraced(function* (directory: string) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const read = (file: string) => fs.readFileString(path.join(directory, file))
  const manifest = yield* read("package.json").pipe(
    Effect.flatMap(S.decodeEffect(S.fromJsonString(S.Struct({ name: S.String, version: S.String, license: S.String }))))
  )
  const files = yield* Effect.map(
    fs.readDirectory(directory),
    Array.filter((file) => /^(?:licen[cs]e|notice|third_party_notices)/iu.test(file))
  )
  const texts = yield* Effect.forEach(Array.sort(files, Order.String), read, { concurrency: 1 })
  return Array.join([`## ${manifest.name} ${manifest.version} (${manifest.license})`, ...texts], "\n\n")
})

/** Writes the licenses of the bundled packages to `licenses.md`, since most require that copies include them. */
const licenses = (): Rolldown.Plugin => ({
  name: "licenses",
  generateBundle(_, bundle) {
    return pipe(
      Record.values(bundle),
      Array.flatMap((output) => (output.type === "chunk" ? output.moduleIds : [])),
      Array.flatMap((id) => /^.*[/\\]node_modules[/\\](?:@[^/\\]+[/\\])?[^/\\]+/u.exec(id) ?? []),
      Array.dedupe,
      Effect.forEach(license, { concurrency: 1 }),
      Effect.map((sections) => {
        this.emitFile({
          type: "asset",
          fileName: "licenses.md",
          source: Array.join(["# Licenses of bundled packages", ...Array.sort(sections, Order.String)], "\n\n")
        })
      }),
      Effect.provide(NodeServices.layer),
      Effect.runPromise
    )
  }
})

// Bundle the published command with its dependencies. `tsrs -b` writes the rest of `dist`, which is not published.
export default defineConfig({
  pack: {
    entry: { traits: "Cli/main.ts" },
    outDir: "dist/bin",
    fixedExtension: false,
    dts: false,
    sourcemap: false,
    outputOptions: { comments: { jsdoc: false } },
    plugins: [reylo(), licenses()],
    deps: {
      onlyBundle: false,
      // Packages with native code stay in `dependencies`. The rest are `devDependencies`, which are bundled.
      onlyImport: ["oxc-parser"]
    }
  }
})
