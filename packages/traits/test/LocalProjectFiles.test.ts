import { NodeServices } from "@effect/platform-node"
import { describe, expect, it as plain, layer } from "@effect/vitest"
import { Array, Effect, FileSystem, Option, Path } from "effect"
import type { ChildProcessSpawner } from "effect/process"

import type { LocalPaths } from "../local/LocalPaths.ts"
import * as LocalProjectFiles from "../local/LocalProjectFiles.ts"
import * as LocalRun from "../local/LocalRun.ts"
import { configText, git, localPaths } from "./_localWorkspace.ts"

/** Runs the effect in a temporary Git repository that is a workspace's root. */
const withRepository = <A, E>(
  effect: (
    root: string
  ) => Effect.Effect<A, E, LocalPaths | FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner>
) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    // The real path, since the temporary directory is reached through a symbolic link on some systems.
    const root = yield* Effect.flatMap(fs.makeTempDirectoryScoped(), fs.realPath)
    yield* git(root, "init", "--quiet", "--initial-branch", "main")
    return yield* effect(root).pipe(Effect.provide(localPaths(path.join(root, "traits"))))
  })

layer(NodeServices.layer)((it) => {
  it.effect("lists the files Git tracks or would track, less those the given patterns match", () =>
    withRepository(
      Effect.fn(function* (root) {
        const fs = yield* FileSystem.FileSystem
        const path = yield* Path.Path
        const files = yield* LocalProjectFiles.make(["**/*.{svg,png}", "pnpm-lock.yaml"])
        yield* fs.makeDirectory(path.join(root, "src", "assets"), { recursive: true })
        yield* fs.makeDirectory(path.join(root, "node_modules", "dependency"), { recursive: true })
        yield* fs.writeFileString(path.join(root, ".gitignore"), "node_modules/\n")
        yield* fs.writeFileString(path.join(root, "src", "tracked.ts"), "tracked")
        yield* fs.writeFileString(path.join(root, "src", "assets", "logo.svg"), "<svg/>")
        yield* fs.writeFileString(path.join(root, "src", "assets", "icon.png"), "png")
        yield* fs.writeFileString(path.join(root, "pnpm-lock.yaml"), "lock")
        yield* fs.writeFileString(path.join(root, "node_modules", "dependency", "index.js"), "ignored")
        yield* git(root, "add", "--all")
        yield* git(root, "commit", "--quiet", "--message", "first")
        yield* fs.writeFileString(path.join(root, "src", "a name with spaces.ts"), "untracked")

        const paths = yield* files.paths
        expect(paths).toEqual({ check: [".gitignore", "src/a name with spaces.ts", "src/tracked.ts"], generated: [] })
        expect(files.root.href).toBe(new URL(`file://${root}`).href)
      })
    )
  )

  it.effect("reads a file's text and location, and nothing for one that holds no text", () =>
    withRepository(
      Effect.fn(function* (root) {
        const fs = yield* FileSystem.FileSystem
        const path = yield* Path.Path
        const files = yield* LocalProjectFiles.make([])
        yield* fs.writeFileString(path.join(root, "text.ts"), "const café = 1\n")
        yield* fs.writeFile(path.join(root, "image.png"), new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0xff, 0xfe]))
        yield* fs.writeFile(path.join(root, "zeros.bin"), new Uint8Array([0x61, 0x00, 0x62]))
        yield* fs.writeFileString(path.join(root, "deleted.ts"), "gone")
        yield* fs.makeDirectory(path.join(root, "directory"))
        yield* git(root, "add", "--all")
        yield* git(root, "commit", "--quiet", "--message", "first")
        yield* fs.remove(path.join(root, "deleted.ts"))

        const { check } = yield* files.paths
        expect(check).toContain("deleted.ts")
        const text = yield* files.read("text.ts")
        expect(text).toEqual(Option.some({ uri: new URL(`file://${root}/text.ts`), text: "const café = 1\n" }))
        const others = yield* Effect.forEach(["image.png", "zeros.bin", "deleted.ts", "directory"], files.read, {
          concurrency: 1
        })
        expect(others).toEqual([Option.none(), Option.none(), Option.none(), Option.none()])
      })
    )
  )

  it.effect("lists apart the files Git marks generated, with linguist-generated set or true", () =>
    withRepository(
      Effect.fn(function* (root) {
        const fs = yield* FileSystem.FileSystem
        const path = yield* Path.Path
        const files = yield* LocalProjectFiles.make([])
        yield* fs.makeDirectory(path.join(root, "api", "client"), { recursive: true })
        yield* fs.writeFileString(
          path.join(root, ".gitattributes"),
          "api/client/** linguist-generated=true\nschema.graphql.ts linguist-generated\napi/client/kept.ts -linguist-generated\n"
        )
        yield* fs.writeFileString(path.join(root, "api", "client", "schema.ts"), "// This file was auto-generated.")
        yield* fs.writeFileString(path.join(root, "api", "client", "kept.ts"), "kept")
        yield* fs.writeFileString(path.join(root, "schema.graphql.ts"), "generated")
        yield* fs.writeFileString(path.join(root, "src.ts"), "hand-written")
        yield* git(root, "add", "--all")
        yield* git(root, "commit", "--quiet", "--message", "first")
        // A file Git does not track yet is asked about too.
        yield* fs.writeFileString(path.join(root, "api", "client", "new.ts"), "untracked")

        const paths = yield* files.paths
        expect(paths).toEqual({
          check: [".gitattributes", "api/client/kept.ts", "src.ts"],
          generated: ["api/client/new.ts", "api/client/schema.ts", "schema.graphql.ts"]
        })
      })
    )
  )

  it.effect(
    "lists apart the files whose first lines say a generator wrote them, and checks every file when asked to",
    () =>
      withRepository(
        Effect.fn(function* (root) {
          const fs = yield* FileSystem.FileSystem
          const path = yield* Path.Path
          const write = (file: string, text: string) => fs.writeFileString(path.join(root, file), text)
          yield* fs.makeDirectory(path.join(root, "client"))
          yield* fs.makeDirectory(path.join(root, "traits"))
          yield* write(
            "client/types.gen.ts",
            "// This file is auto-generated by @hey-api/openapi-ts\n\nexport type Pet = { name: string }\n"
          )
          yield* write("client/marked.ts", "export const marked = 1\n")
          yield* write(".gitattributes", "client/marked.ts linguist-generated\n")
          // A file that only mentions generated code further down is written by hand.
          yield* write(
            "src.ts",
            `${Array.join(
              Array.makeBy(6, (line) => `const line${line} = ${line}`),
              "\n"
            )}\n// This file was auto-generated once, but is edited by hand now.\n`
          )
          yield* write("traits/config.json", configText({ exclude: ["traits/**"] }))
          yield* git(root, "add", "--all")
          yield* git(root, "commit", "--quiet", "--message", "first")

          const skipping = yield* LocalProjectFiles.make([".gitattributes", "traits/**"])
          expect(yield* skipping.paths).toEqual({
            check: ["src.ts"],
            generated: ["client/marked.ts", "client/types.gen.ts"]
          })
          const including = yield* LocalProjectFiles.make([".gitattributes", "traits/**"], { includeGenerated: true })
          expect(yield* including.paths).toEqual({
            check: ["client/marked.ts", "client/types.gen.ts", "src.ts"],
            generated: []
          })

          // The --include-generated flag and includeGenerated in traits/config.json each check them.
          const listed = Effect.fn(function* (includeGenerated: boolean) {
            const { files } = yield* LocalRun.prepareWith({ includeGenerated })
            return yield* files.paths
          })
          expect((yield* listed(false)).generated).toHaveLength(2)
          expect((yield* listed(true)).generated).toEqual([])
          yield* write("traits/config.json", configText({ exclude: ["traits/**"], includeGenerated: true }))
          expect((yield* listed(false)).generated).toEqual([])
        })
      )
  )
})

describe("hasGeneratorHeader", () => {
  plain.each([
    "/**\n * This file was auto-generated by @openapi-qraft/cli.\n * Do not make direct changes to the file.\n */",
    "// This file is auto-generated by @hey-api/openapi-ts",
    "/**\n * This file was auto-generated by openapi-typescript.\n */",
    "// Code generated by protoc-gen-go. DO NOT EDIT.\n\npackage api",
    "/* eslint-disable */\n// @generated by Relay",
    "/**\n * Client\n**/\n/* !!! This is code generated by Prisma. Do not edit directly. !!! */",
    "// <auto-generated>\n//     This code was generated by a tool.\n// </auto-generated>",
    "# This file was automatically generated. Do not modify."
  ])("finds a generator's header in %j", (text) => {
    expect(LocalProjectFiles.hasGeneratorHeader(text)).toBe(true)
  })

  plain.each([
    "// IDs are generated by the database.\nexport const id = 1",
    "// Do not edit this list without updating the docs.\nexport const list = []",
    "// Users are auto-generated by the seed script.\nexport const seed = 1",
    `${Array.join(
      Array.makeBy(5, () => "const a = 1"),
      "\n"
    )}\n// This file was auto-generated by a tool.`,
    `// ${"x".repeat(1100)}\n// This file was auto-generated by a tool.`
  ])("finds no generator's header in %j", (text) => {
    expect(LocalProjectFiles.hasGeneratorHeader(text)).toBe(false)
  })
})
