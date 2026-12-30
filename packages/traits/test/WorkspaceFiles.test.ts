import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, layer } from "@effect/vitest"
import * as CryptoDigest from "effect/crypto/Digest"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Layer from "effect/Layer"
import * as Path from "effect/Path"
import * as ChildProcess from "effect/process/ChildProcess"

import * as Input from "../Input/index.ts"
import * as Trait from "../Trait/index.ts"
import * as ProcessUtil from "../util/ProcessUtil.ts"
import * as TempRepo from "./TempRepo.ts"

const list = (root: string, selection?: Parameters<typeof TempRepo.layer>[1]) =>
  Effect.all({ files: Input.select, traitFiles: Trait.discover }, { concurrency: 1 }).pipe(
    Effect.provide(TempRepo.layer(root, selection))
  )

layer(Layer.mergeAll(NodeServices.layer, CryptoDigest.layerWebCrypto))("WorkspaceFiles", (it) => {
  it.effect("selects what Git would track, narrowed by include and exclude, and leaves ignored traits out", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({
        ".gitignore": "node_modules/\nignored.ts\n",
        "a.ts": "",
        "ignored.ts": "",
        "docs/b.md": "",
        "docs/skip/c.md": "",
        "traits/x.md": "",
        "src/traits/y.md": "",
        "node_modules/dep/index.js": "",
        "node_modules/dep/traits/z.md": "",
        "node_modules/other/traits/w.md": ""
      })

      const all = yield* list(root)
      assert.deepEqual(all, {
        files: [".gitignore", "a.ts", "docs/b.md", "docs/skip/c.md", "src/traits/y.md", "traits/x.md"],
        traitFiles: ["src/traits/y.md", "traits/x.md"]
      })

      const typescript = yield* list(root, { include: ["*.ts"] })
      assert.deepEqual(typescript, {
        files: ["a.ts"],
        traitFiles: ["src/traits/y.md", "traits/x.md"]
      })

      const narrowed = yield* list(root, {
        include: ["docs", "src/**", "traits/*.md"],
        exclude: ["docs/skip"]
      })
      assert.deepEqual(narrowed, {
        files: ["docs/b.md", "src/traits/y.md", "traits/x.md"],
        traitFiles: ["src/traits/y.md", "traits/x.md"]
      })

      const excluded = yield* list(root, { exclude: ["traits"] })
      assert.deepEqual(excluded, {
        files: [".gitignore", "a.ts", "docs/b.md", "docs/skip/c.md", "src/traits/y.md"],
        traitFiles: ["src/traits/y.md", "traits/x.md"]
      })

      const disabled = yield* list(root, { disable: ["traits", "src/traits/*.md"] })
      assert.deepEqual(disabled, {
        files: [".gitignore", "a.ts", "docs/b.md", "docs/skip/c.md", "src/traits/y.md", "traits/x.md"],
        traitFiles: []
      })
    })
  )

  it.effect("always skips .env and its symlinks while custom filenames follow workspace rules", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const root = yield* TempRepo.make({
        ".env": "KEY=dummy",
        "app/.env": "KEY=dummy",
        ".env.example": "",
        "custom.env": "KEY=dummy"
      })
      yield* fs.symlink(path.join(root, ".env"), path.join(root, "alias.ts"))
      const defaults = yield* list(root)
      assert.deepEqual(defaults, { files: [".env.example", "custom.env"], traitFiles: [] })
      const excluded = yield* list(root, { exclude: ["custom.env"] })
      assert.deepEqual(excluded, { files: [".env.example"], traitFiles: [] })
    })
  )

  it.effect("always skips the database and its sidecar files, even when Git lists them", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const root = yield* TempRepo.make({
        "traits.sqlite": "",
        "traits.sqlite-journal": "",
        "traits.sqlite-wal": "",
        "nested/traits.sqlite": "",
        "traits.sqlite.md": "",
        "other.sqlite": ""
      })
      yield* fs.symlink(path.join(root, "traits.sqlite"), path.join(root, "alias.ts"))
      yield* ChildProcess.make("git", ["-C", root, "add", "--force", "."]).pipe(ProcessUtil.run, ProcessUtil.checked)
      const listed = yield* list(root)
      assert.deepEqual(listed, { files: ["other.sqlite", "traits.sqlite.md"], traitFiles: [] })
    })
  )

  it.effect("excludes aliases of skipped files, Git metadata, nested worktrees and external targets", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const root = yield* TempRepo.make({ "skip/private.ts": "", ".worktrees/other/a.ts": "", "safe.ts": "" })
      const outside = yield* TempRepo.make({ "private.ts": "" })
      yield* fs.symlink(path.join(root, "skip/private.ts"), path.join(root, "alias.ts"))
      yield* fs.makeDirectory(path.join(root, "traits"))
      yield* fs.symlink(path.join(root, "skip/private.ts"), path.join(root, "traits/alias.md"))
      yield* fs.symlink(path.join(root, ".git/config"), path.join(root, "metadata"))
      yield* fs.symlink(path.join(outside, "private.ts"), path.join(root, "external.ts"))
      const selected = yield* list(root, { exclude: ["skip"] })
      assert.deepEqual(selected, { files: ["safe.ts"], traitFiles: [] })
    })
  )

  it.effect("preserves whitespace in tracked filenames and skips deleted files", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      // Windows forbids tabs in filenames. Exercise Git's tab delimiter on systems that allow them.
      const filename = path.sep === "\\" ? "a b.ts" : "a\tb.ts"
      const root = yield* TempRepo.make({ [filename]: "", "traits/deleted.md": "" })
      yield* ChildProcess.make("git", ["-C", root, "add", "--force", "."]).pipe(ProcessUtil.run, ProcessUtil.checked)
      yield* fs.remove(path.join(root, "traits/deleted.md"))
      const listed = yield* list(root)
      assert.deepEqual(listed, { files: [filename], traitFiles: [] })
    })
  )

  it.effect("leaves submodule traits out", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({ "vendor/traits/example.md": "", "vendor/a.ts": "" })
      // A gitlink is the superproject's index entry for a submodule.
      yield* ChildProcess.make("git", [
        "-C",
        root,
        "update-index",
        "--add",
        "--cacheinfo",
        "160000,1111111111111111111111111111111111111111,vendor"
      ]).pipe(ProcessUtil.run, ProcessUtil.checked)
      const listed = yield* list(root)
      assert.deepEqual(listed, { files: [], traitFiles: [] })
    })
  )
})
