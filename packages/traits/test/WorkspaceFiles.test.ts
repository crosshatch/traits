import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Effect, FileSystem, Layer, Number, Path, Ref } from "effect"
import { Digest as CryptoDigest } from "effect/crypto"
import { ChildProcess, ChildProcessSpawner } from "effect/process"

import * as Input from "../Input/index.ts"
import * as Trait from "../Trait/index.ts"
import * as ProcessUtil from "../util/ProcessUtil.ts"
import * as TempRepo from "./TempRepo.ts"

const list = (root: string, selection?: Parameters<typeof TempRepo.layer>[1]) =>
  Effect.all({ files: Input.select, traitFiles: Trait.discover }, { concurrency: 1 }).pipe(
    Effect.provide(TempRepo.layer(root, selection))
  )

layer(Layer.mergeAll(NodeServices.layer, CryptoDigest.layerWebCrypto))("WorkspaceFiles", (it) => {
  it.effect("selects what Git would track, narrowed by include and exclude, and adds whitelisted traits", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({
        ".gitignore": "node_modules/\nignored.ts\n",
        "a.ts": "",
        "ignored.ts": "",
        "docs/b.md": "",
        "docs/skip/c.md": "",
        "traits/x.md": "",
        "src/y.trait.md": "",
        "node_modules/dep/index.js": "",
        "node_modules/dep/traits/z.md": "",
        "node_modules/other/traits/w.md": ""
      })

      const all = yield* list(root)
      assert.deepEqual(all, {
        files: [".gitignore", "a.ts", "docs/b.md", "docs/skip/c.md", "src/y.trait.md", "traits/x.md"],
        traitFiles: ["src/y.trait.md", "traits/x.md"]
      })

      const typescript = yield* list(root, { include: ["*.ts"] })
      assert.deepEqual(typescript, {
        files: ["a.ts"],
        traitFiles: ["src/y.trait.md", "traits/x.md"]
      })

      const narrowed = yield* list(root, {
        include: ["docs", "src/**", "traits/*.md"],
        exclude: ["docs/skip"],
        whitelist: ["node_modules/dep"]
      })
      assert.deepEqual(narrowed, {
        files: ["docs/b.md", "src/y.trait.md", "traits/x.md"],
        traitFiles: ["node_modules/dep/traits/z.md", "src/y.trait.md", "traits/x.md"]
      })
      const unignored = yield* list(root, { gitignore: false, exclude: ["node_modules/other"] })
      assert.includeMembers([...unignored.files], ["ignored.ts", "node_modules/dep/index.js"])
      assert.deepEqual(unignored.traitFiles, ["node_modules/dep/traits/z.md", "src/y.trait.md", "traits/x.md"])
    })
  )

  it.effect("excludes aliases of skipped files, Git metadata, nested worktrees and external targets", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const root = yield* TempRepo.make({ "skip/private.ts": "", ".worktrees/other/a.ts": "", "safe.ts": "" })
      const outside = yield* TempRepo.make({ "private.ts": "" })
      yield* fs.symlink(path.join(root, "skip/private.ts"), path.join(root, "alias.ts"))
      yield* fs.symlink(path.join(root, "skip/private.ts"), path.join(root, "alias.trait.md"))
      yield* fs.symlink(path.join(root, ".git/config"), path.join(root, "metadata"))
      yield* fs.symlink(path.join(outside, "private.ts"), path.join(root, "external.ts"))
      const selected = yield* list(root, { gitignore: false, exclude: ["skip"], whitelist: ["alias.trait.md"] })
      assert.deepEqual(selected, { files: ["safe.ts"], traitFiles: [] })
    })
  )

  it.effect("preserves whitespace in tracked filenames and skips deleted files", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      // Windows forbids tabs in filenames. Exercise Git's tab delimiter on systems that allow them.
      const filename = path.sep === "\\" ? "a b.ts" : "a\tb.ts"
      const root = yield* TempRepo.make({ [filename]: "", "deleted.trait.md": "" })
      yield* ChildProcess.make("git", ["-C", root, "add", "--force", "."]).pipe(ProcessUtil.run, ProcessUtil.checked)
      yield* fs.remove(path.join(root, "deleted.trait.md"))
      const listed = yield* list(root)
      assert.deepEqual(listed, { files: [filename], traitFiles: [] })
    })
  )

  it.effect("only imports submodule traits when explicitly whitelisted", () =>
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
      const whitelisted = yield* list(root, { whitelist: ["vendor"] })
      assert.deepEqual(whitelisted, {
        files: [],
        traitFiles: ["vendor/traits/example.md"]
      })
    })
  )

  it.effect("lists once for the resolvers built together", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({ "a.ts": "" })
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
      const spawned = yield* Ref.make(0)
      const counting = ChildProcessSpawner.make((command) =>
        Ref.update(spawned, Number.increment).pipe(Effect.andThen(spawner.spawn(command)))
      )
      const alone = yield* Layer.build(Trait.layerFromFs).pipe(
        Effect.provide(TempRepo.layer(root)),
        Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, counting),
        Effect.andThen(Ref.getAndSet(spawned, 0))
      )
      const together = yield* Layer.build(Layer.mergeAll(Trait.layerFromFs, Input.layerFromFs)).pipe(
        Effect.provide(TempRepo.layer(root)),
        Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, counting),
        Effect.andThen(Ref.get(spawned))
      )
      assert.isAbove(alone, 0)
      assert.strictEqual(together, alone)
    })
  )
})
