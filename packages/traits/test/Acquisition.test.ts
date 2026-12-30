import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, layer } from "@effect/vitest"
import * as Array from "effect/Array"
import * as CryptoDigest from "effect/crypto/Digest"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import { pipe } from "effect/Function"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import * as ChildProcess from "effect/process/ChildProcess"
import * as S from "effect/Schema"
import * as String from "effect/String"

import * as Acquisition from "../Acquisition/index.ts"
import { evolve } from "../Evolution/index.ts"
import { Journal } from "../experimental/Journal/index.ts"
import { Digest, Reason } from "../schema/index.ts"
import * as Trait from "../Trait/index.ts"
import * as TraitsConfig from "../TraitsConfig/index.ts"
import * as TraitsLock from "../TraitsLock/index.ts"
import * as ProcessUtil from "../util/ProcessUtil.ts"
import * as TempRemote from "./TempRemote.ts"
import * as TempRepo from "./TempRepo.ts"
import * as TestDatabase from "./TestDatabase.ts"

const definition = (name: string, assertion = "Functions are named.") =>
  `---\nname: ${name}\nsubject: Functions.\nassertion: ${assertion}\npurpose: Names help readers.\n---\n`

const configured = (root: string) =>
  Layer.mergeAll(TraitsConfig.layer, TraitsLock.layer, TestDatabase.layerLockFromDirectory(root)).pipe(
    Layer.provideMerge(TempRepo.layerRoot(root))
  )

interface State {
  readonly enabled: ReadonlyArray<string>
  readonly disabled: ReadonlyArray<string>
  readonly pending: ReadonlyArray<string>
  readonly unreadable: ReadonlyArray<string>
  readonly removed: ReadonlyArray<string>
  readonly traitFiles: ReadonlyArray<string>
}

const state = (root: string, directory?: string) =>
  Effect.all({ status: Acquisition.survey(directory), traitFiles: Trait.discover }, { concurrency: 1 }).pipe(
    Effect.map(({ status, traitFiles }): State => {
      const { pending, ...settled } = status
      return {
        ...settled,
        pending: Array.map(pending, ({ path, previous }) => (previous === undefined ? path : `${path} (${previous})`)),
        traitFiles
      }
    }),
    Effect.provide(configured(root))
  )

const expectState = (target: { readonly root: string; readonly directory?: string }, expected: State) =>
  Effect.map(state(target.root, target.directory), (actual) => assert.deepEqual(actual, expected))

const give = Effect.fnUntraced(
  function* ({
    path,
    enabled,
    directory
  }: {
    readonly root: string
    readonly path: string
    readonly enabled: boolean
    readonly directory?: string
  }) {
    const { pending } = yield* Acquisition.survey(directory)
    const candidate = pipe(
      Array.findFirst(pending, (candidate) => candidate.path === path),
      Option.getOrUndefined
    )
    if (candidate === undefined) {
      return assert.fail(`Expected ${path} to be pending`)
    }
    yield* Acquisition.record({ path, digest: candidate.digest, enabled })
  },
  (effect, args) => Effect.provide(effect, configured(args.root))
)

layer(Layer.mergeAll(NodeServices.layer, CryptoDigest.layerWebCrypto))("Acquisition", (it) => {
  it.effect("finds ignored traits in a directory and checks against them only once enabled", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const root = yield* TempRepo.make({
        ".gitignore": "node_modules/\n",
        "traits.json": `{ "models": { "decision": "openai/gpt" }, "exclude": ["skip"] }`,
        "traits/local.md": definition("local"),
        "node_modules/dep/traits/a.md": definition("a"),
        "node_modules/dep/traits/b.md": definition("b"),
        "node_modules/dep/traits/README.txt": "",
        "node_modules/dep/node_modules/nested/traits/n.md": definition("n"),
        "node_modules/other/traits/o.md": definition("o")
      })
      const a = "node_modules/dep/traits/a.md"
      const b = "node_modules/dep/traits/b.md"

      yield* expectState(
        { root },
        {
          enabled: [],
          disabled: [],
          pending: [],
          unreadable: [],
          removed: [],
          traitFiles: ["traits/local.md"]
        }
      )
      yield* expectState(
        { root, directory: "node_modules/dep" },
        {
          enabled: [],
          disabled: [],
          pending: [a, b],
          unreadable: [],
          removed: [],
          traitFiles: ["traits/local.md"]
        }
      )

      const outdated = yield* pipe("0", String.repeat(64), S.decodeEffect(Digest.Digest))
      const stale = yield* Effect.flip(
        Acquisition.record({ path: a, digest: outdated, enabled: true }).pipe(Effect.provide(configured(root)))
      )
      assert.strictEqual(stale._tag, "StaleRulingError")
      const own = yield* Effect.flip(
        Acquisition.record({ path: "traits/local.md", digest: outdated, enabled: true }).pipe(
          Effect.provide(configured(root))
        )
      )
      assert.strictEqual(own._tag, "NotAcquirableError")
      // The directory is needed only until a ruling names a file of the package.
      yield* give({ root, path: a, enabled: true, directory: "node_modules/dep" })
      yield* expectState(
        { root },
        {
          enabled: [a],
          disabled: [],
          pending: [b],
          unreadable: [],
          removed: [],
          traitFiles: [a, "traits/local.md"]
        }
      )

      yield* give({ root, path: b, enabled: false })
      const saved = yield* fs.readFileString(path.join(root, "traits-lock.json"))
      assert.match(
        saved,
        /^\{\n {2}"node_modules\/dep\/traits": \{\n {4}"a": "y:[0-9a-f]{64}",\n {4}"b": "n:[0-9a-f]{64}"\n {2}\}\n\}\n$/u
      )
      const config = yield* fs.readFileString(path.join(root, "traits.json"))
      assert.strictEqual(config, `{ "models": { "decision": "openai/gpt" }, "exclude": ["skip"] }`)
      yield* expectState(
        { root },
        {
          enabled: [a],
          disabled: [b],
          pending: [],
          unreadable: [],
          removed: [],
          traitFiles: [a, "traits/local.md"]
        }
      )

      // A ruling without a digest is on the definition as it stands, and replaces the ruling already given.
      yield* Acquisition.record({ path: a, enabled: false }).pipe(Effect.provide(configured(root)))
      yield* Acquisition.record({ path: b, enabled: true }).pipe(Effect.provide(configured(root)))
      yield* expectState(
        { root },
        { enabled: [b], disabled: [a], pending: [], unreadable: [], removed: [], traitFiles: [b, "traits/local.md"] }
      )
      yield* Acquisition.record({ path: a, enabled: true }).pipe(Effect.provide(configured(root)))
      yield* Acquisition.record({ path: b, enabled: false }).pipe(Effect.provide(configured(root)))
      yield* expectState(
        { root },
        { enabled: [a], disabled: [b], pending: [], unreadable: [], removed: [], traitFiles: [a, "traits/local.md"] }
      )

      // A changed definition is left out until it is reviewed again.
      yield* fs.writeFileString(path.join(root, a), definition("a", "Functions are documented."))
      yield* fs.writeFileString(path.join(root, b), definition("b", "Functions are short."))
      yield* expectState(
        { root },
        {
          enabled: [],
          disabled: [],
          pending: [`${a} (enabled)`, `${b} (disabled)`],
          unreadable: [],
          removed: [],
          traitFiles: ["traits/local.md"]
        }
      )
      yield* give({ root, path: b, enabled: true })
      yield* give({ root, path: a, enabled: false })
      yield* expectState(
        { root },
        {
          enabled: [b],
          disabled: [a],
          pending: [],
          unreadable: [],
          removed: [],
          traitFiles: [b, "traits/local.md"]
        }
      )

      // A trait the package adds in another of its directories is found from the rulings already given.
      const added = "node_modules/dep/src/traits/added.md"
      yield* TempRepo.write({ root, file: added, content: definition("added") })
      const upgraded = yield* state(root)
      assert.deepEqual(upgraded.pending, [added])
      yield* fs.remove(path.join(root, added))

      yield* fs.remove(path.join(root, b))
      yield* fs.writeFileString(path.join(root, a), "not a trait")
      yield* expectState(
        { root },
        {
          enabled: [],
          disabled: [],
          pending: [],
          unreadable: [a],
          removed: [b],
          traitFiles: ["traits/local.md"]
        }
      )
      const rulings = Effect.map(fs.readFileString(path.join(root, "traits-lock.json")), String.includes('"b"'))
      const kept = yield* rulings
      assert.isTrue(kept)
      yield* Acquisition.reconcile().pipe(Effect.provide(configured(root)))
      const dropped = yield* rulings
      assert.isFalse(dropped)
      yield* expectState(
        { root },
        {
          enabled: [],
          disabled: [],
          pending: [],
          unreadable: [a],
          removed: [],
          traitFiles: ["traits/local.md"]
        }
      )
    })
  )

  it.effect("drops rulings on files that have become the project's own", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const digest = String.repeat("0", 64)
      const root = yield* TempRepo.make({
        "traits.json": `{ "models": { "decision": "openai/gpt" } }`,
        "traits-lock.json": `{ "traits": { "local": "y:${digest}" }, ".": { "notes": "n:${digest}" } }`,
        "traits/local.md": definition("local"),
        "notes.md": ""
      })
      const found = yield* state(root)
      assert.deepEqual(found.removed, ["notes.md", "traits/local.md"])
      assert.deepEqual(found.traitFiles, ["traits/local.md"])
      yield* Acquisition.reconcile().pipe(Effect.provide(configured(root)))
      const saved = yield* fs.readFileString(path.join(root, "traits-lock.json"))
      assert.strictEqual(saved, "{}\n")
    })
  )

  it.effect("writes the lock file as the formatter returns it and keeps the file when that is not JSON", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const config = (mode: string) =>
        `{ "models": { "decision": "openai/gpt" }, "format": { "command": "node", "args": ["format.mjs", "${mode}", "{path}"] } }`
      const root = yield* TempRepo.make({
        ".gitignore": "node_modules/\n",
        "traits.json": config("tabs"),
        "format.mjs":
          'let text = ""; process.stdin.on("data", (chunk) => (text += chunk)).on("end", () => process.stdout.write(process.argv[2] === "tabs" && process.argv[3] === "traits-lock.json" ? JSON.stringify(JSON.parse(text), null, "\\t") : "formatted"))',
        "node_modules/dep/traits/a.md": definition("a"),
        "node_modules/dep/traits/b.md": definition("b")
      })
      const file = path.join(root, "traits-lock.json")

      yield* give({ root, path: "node_modules/dep/traits/a.md", enabled: true, directory: "node_modules/dep" })
      const saved = yield* fs.readFileString(file)
      assert.match(saved, /^\{\n\t"node_modules\/dep\/traits": \{\n\t\t"a": "y:[0-9a-f]{64}"\n\t\}\n\}$/u)

      yield* fs.writeFileString(path.join(root, "traits.json"), config("text"))
      const failure = yield* Effect.flip(
        give({ root, path: "node_modules/dep/traits/b.md", enabled: true, directory: "node_modules/dep" })
      )
      assert.strictEqual(failure._tag, "SchemaError")
      const kept = yield* fs.readFileString(file)
      assert.strictEqual(kept, saved)
    })
  )

  it.effect("finds submodule traits, leaves out disabled ones and ignores the project's own", () =>
    Effect.gen(function* () {
      const root = yield* TempRepo.make({
        "traits.json": `{ "models": { "decision": "openai/gpt" }, "disable": ["vendor/traits/skipped.md"] }`,
        "traits/local.md": definition("local"),
        "vendor/traits/shared.md": definition("shared"),
        "vendor/traits/skipped.md": definition("skipped"),
        "vendor/a.ts": ""
      })
      // A gitlink is the superproject's index entry for a submodule.
      yield* ChildProcess.make("git", [
        "-C",
        root,
        "update-index",
        "--add",
        "--cacheinfo",
        "160000,1111111111111111111111111111111111111111,vendor"
      ]).pipe(ProcessUtil.run, ProcessUtil.checked)
      const found = yield* state(root, ".")
      assert.deepEqual(found.pending, ["vendor/traits/shared.md"])
      yield* give({ root, path: "vendor/traits/shared.md", enabled: true, directory: "." })
      const enabled = yield* state(root)
      assert.deepEqual(enabled.enabled, ["vendor/traits/shared.md"])
      assert.deepEqual(enabled.traitFiles, ["traits/local.md", "vendor/traits/shared.md"])

      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      yield* fs.remove(path.join(root, "vendor"), { recursive: true })
      yield* fs.makeDirectory(path.join(root, "vendor"))
      const unfetched = yield* state(root)
      assert.deepEqual(unfetched.unreadable, ["vendor/traits/shared.md"])
      assert.deepEqual(unfetched.removed, [])
    })
  )

  it.effect("enables traits saved in a submodule, drops removed ones and refuses other ignored directories", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const root = yield* TempRepo.make({
        "traits.json": `{ "models": { "decision": "openai/gpt" } }`,
        ".gitignore": "ignored/\n",
        "ignored/a.ts": "",
        "traits/local.md": definition("local"),
        "vendor/traits/shared.md": definition("shared")
      })
      yield* ChildProcess.make("git", [
        "-C",
        root,
        "update-index",
        "--add",
        "--cacheinfo",
        "160000,1111111111111111111111111111111111111111,vendor"
      ]).pipe(ProcessUtil.run, ProcessUtil.checked)
      const run = Effect.provide(configured(root))
      yield* run(Journal.enable)
      const trait = {
        subject: "Functions.",
        assertion: "Functions are named.",
        purpose: Reason.make("Names help readers.")
      }

      yield* run(
        evolve({
          after: [{ directory: "vendor/traits", trait: { ...trait, name: Trait.TraitName.make("added") } }],
          reason: Reason.make("Add a shared trait.")
        })
      )
      const added = yield* state(root)
      assert.deepEqual(added.enabled, ["vendor/traits/added.md"])
      assert.deepEqual(added.traitFiles, ["traits/local.md", "vendor/traits/added.md"])
      assert.deepEqual(added.pending, ["vendor/traits/shared.md"])

      const taken = yield* run(
        evolve({
          after: [{ directory: "vendor/traits", trait: { ...trait, name: Trait.TraitName.make("shared") } }],
          reason: Reason.make("Overwrite an unreviewed trait.")
        }).pipe(Effect.flip)
      )
      assert.include(taken.message, "vendor/traits/shared.md")

      yield* run(
        evolve({
          before: ["vendor/traits/added.md"],
          after: [
            {
              trait: {
                ...trait,
                name: Trait.TraitName.make("added"),
                assertion: "Functions are named for what they return."
              }
            }
          ],
          reason: Reason.make("Sharpen the shared trait.")
        })
      )
      const revised = yield* state(root)
      assert.deepEqual(revised.enabled, ["vendor/traits/added.md"])
      assert.deepEqual(revised.traitFiles, ["traits/local.md", "vendor/traits/added.md"])

      const refused = yield* run(
        evolve({
          after: [{ directory: "ignored/traits", trait: { ...trait, name: Trait.TraitName.make("hidden") } }],
          reason: Reason.make("Add an ignored trait.")
        }).pipe(Effect.flip)
      )
      assert.include(refused.message, "ignored/traits/hidden.md")
      const left = yield* fs.exists(path.join(root, "ignored/traits/hidden.md"))
      assert.isFalse(left)
      const unchanged = yield* state(root)
      assert.deepEqual(unchanged.enabled, ["vendor/traits/added.md"])

      yield* run(evolve({ before: ["vendor/traits/added.md"], reason: Reason.make("Remove the shared trait.") }))
      const removed = yield* state(root)
      assert.deepEqual(removed.enabled, [])
      assert.deepEqual(removed.unreadable, [])
      assert.deepEqual(removed.traitFiles, ["traits/local.md"])
    })
  )

  it.effect("counts what a submodule with rulings is behind the branch it follows by, without checking it out", () =>
    Effect.gen(function* () {
      const { upstream, attach, layer: github } = yield* TempRemote.make
      const root = yield* TempRepo.make({ "traits.json": `{ "models": { "decision": "openai/gpt" } }` })
      const vendor = yield* attach(root, "vendor")
      const run = Effect.provide(Layer.provideMerge(configured(root), github))
      const pinned = yield* TempRemote.git(vendor, ["rev-parse", "HEAD"])
      const unruled = yield* run(Acquisition.outdated)
      assert.deepEqual(unruled, [])
      yield* TempRepo.write({
        root,
        file: "traits-lock.json",
        content: `{ "vendor/traits": { "shared": "y:${pipe("a", String.repeat(64))}" } }`
      })
      const current = yield* run(Acquisition.outdated)
      assert.deepEqual(current, [])
      yield* upstream("later")
      const behind = yield* run(Acquisition.outdated)
      assert.deepEqual(behind, [{ submodule: "vendor", branch: "origin/main", commits: 1, traits: 1 }])

      yield* TempRemote.git(vendor, ["checkout", "--quiet", "-b", "next"])
      yield* TempRepo.write({ root: vendor, file: "traits/first.md", content: definition("first") })
      yield* TempRepo.write({ root: vendor, file: "notes.md", content: "" })
      yield* TempRemote.git(vendor, ["add", "."])
      yield* TempRemote.git(vendor, ["commit", "--quiet", "-m", "first"])
      yield* TempRepo.write({ root: vendor, file: "traits/second.md", content: definition("second") })
      yield* TempRemote.git(vendor, ["add", "."])
      yield* TempRemote.git(vendor, ["commit", "--quiet", "-m", "second"])
      yield* TempRemote.git(vendor, ["push", "--quiet", "origin", "next"])
      yield* TempRemote.git(vendor, ["checkout", "--quiet", "--detach", pinned])
      yield* TempRemote.git(vendor, ["branch", "--quiet", "-D", "next"])
      yield* TempRepo.write({
        root,
        file: ".gitmodules",
        content: `[submodule "shared"]\n\tpath = vendor\n\turl = ../shared\n\tbranch = next\n`
      })
      const following = yield* run(Acquisition.outdated)
      assert.deepEqual(following, [{ submodule: "vendor", branch: "origin/next", commits: 2, traits: 2 }])

      const checkedOut = yield* TempRemote.git(vendor, ["rev-parse", "HEAD"])
      assert.strictEqual(checkedOut, pinned)
    })
  )

  it.effect("verifies that staged rulings are on submodule traits a fresh clone would get", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path
      const root = yield* TempRepo.make({
        "traits.json": `{ "models": { "decision": "openai/gpt" } }`,
        "vendor/traits/shared.md": definition("shared")
      })
      const vendor = path.join(root, "vendor")
      const git = (directory: string, args: ReadonlyArray<string>) =>
        ChildProcess.make("git", [
          "-C",
          directory,
          "-c",
          "user.name=t",
          "-c",
          "user.email=t@example.com",
          ...args
        ]).pipe(ProcessUtil.run, ProcessUtil.checked)
      const rule = (digit: string) =>
        TempRepo.write({
          root,
          file: "traits-lock.json",
          content: `{ "vendor/traits": { "shared": "y:${pipe(digit, String.repeat(64))}" } }`
        }).pipe(Effect.andThen(git(root, ["add", "traits-lock.json"])))
      const expectProblems = (expected: ReadonlyArray<string>) =>
        Acquisition.verify.pipe(
          Effect.match({
            onSuccess: () => Array.empty<string>(),
            onFailure: (error) =>
              error._tag === "UnpublishedSubmoduleError"
                ? Array.map(error.submodules, (entry) => `${entry.submodule}: ${entry.problem._tag}`)
                : [error._tag]
          }),
          Effect.map((actual) => assert.deepEqual(actual, expected)),
          Effect.provide(TempRepo.layerRoot(root))
        )
      yield* git(vendor, ["init", "--quiet"])
      yield* git(vendor, ["add", "."])
      yield* git(vendor, ["commit", "--quiet", "-m", "shared"])
      yield* git(vendor, ["update-ref", "refs/remotes/origin/main", "HEAD"])
      yield* git(root, ["add", "traits.json", "vendor"])
      yield* git(root, ["commit", "--quiet", "-m", "project"])
      yield* expectProblems([])

      yield* rule("a")
      yield* expectProblems([])

      yield* TempRepo.write({ root: vendor, file: "traits/shared.md", content: definition("shared", "Changed.") })
      yield* expectProblems(["vendor: Uncommitted"])

      yield* git(vendor, ["commit", "--quiet", "-am", "change"])
      yield* expectProblems(["vendor: Unstaged", "vendor: Unpushed"])

      yield* git(root, ["add", "vendor"])
      yield* expectProblems(["vendor: Unpushed"])

      yield* git(vendor, ["update-ref", "refs/remotes/origin/main", "HEAD"])
      yield* expectProblems([])

      yield* git(root, ["commit", "--quiet", "-m", "ruling"])
      yield* TempRepo.write({ root: vendor, file: "traits/shared.md", content: definition("shared", "Again.") })
      yield* expectProblems([])
    })
  )
})
