import { NodeServices } from "@effect/platform-node"
import { expect, it } from "@effect/vitest"
import { sql } from "drizzle-orm"
import {
  Array,
  Deferred,
  Effect,
  Fiber,
  FileSystem,
  Layer,
  Option,
  Path,
  pipe,
  PlatformError,
  Queue,
  Result,
  Schedule,
  Semaphore,
  identity,
  Stream,
  String,
  Struct
} from "effect"
import { DecisionModel, LanguageModel } from "effect/ai"
import { Digest } from "effect/crypto"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { Reactivity } from "effect/reactivity"

import PackageJson from "../package.json" with { type: "json" }
import { ProjectPaths } from "../ProjectPaths.ts"
import { T } from "../tables/index.ts"
import { T as IndexT } from "../tables/traitIndex/index.ts"
import * as Trait from "../Trait.ts"
import * as TraitDatabase from "../TraitDatabase.ts"
import * as TraitIndex from "../TraitIndex.ts"
import { TraitsContext } from "../TraitsContext.ts"
import * as TraitStore from "../TraitStore.ts"
import * as TraitWriteLock from "../TraitWriteLock.ts"
import { databaseDirectory } from "./fixtures/databaseDirectory.ts"

const watchReady = Stream.make({ _tag: "Create", path: ".traits-watch-ready" } satisfies FileSystem.WatchEvent)

const layerStoreLibsql = (dir: string, watchChanges = false, fileReadConcurrency = 16, databaseFile?: string) =>
  TraitStore.layer.pipe(
    Layer.provide(
      Layer.effect(
        TraitsContext,
        Effect.gen(function* () {
          const semaphore = yield* Semaphore.make(fileReadConcurrency)
          return {
            asDecision: identity,
            asFileRead: semaphore.withPermits(1),
            configRoot: dir,
            excludes: [],
            config: {
              decisionConcurrency: 1,
              fileReadConcurrency,
              excludeGitignored: true,
              excludes: [],
              layerDecisionModel: Layer.effect(
                DecisionModel.DecisionModel,
                Effect.die("No model requests in storage tests")
              ),
              layerLanguageModel: Layer.effect(
                LanguageModel.LanguageModel,
                Effect.die("No model requests in storage tests")
              )
            }
          }
        })
      )
    ),
    Layer.provideMerge(TraitIndex.layer),
    Layer.provide(
      databaseFile === undefined
        ? TraitWriteLock.layerMemory
        : TraitWriteLock.layer.pipe(Layer.provide(TraitDatabase.layerFile(databaseFile)))
    ),
    Layer.provide([Digest.layerWebCrypto, Reactivity.layer]),
    Layer.provide(Layer.succeed(ProjectPaths, { projectRoot: dir, traitsDirectory: dir })),
    Layer.provide(
      Layer.effect(
        FileSystem.FileSystem,
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem
          return watchChanges
            ? fs
            : FileSystem.FileSystem.of({ ...fs, watch: () => Stream.concat(watchReady, Stream.never) })
        })
      )
    )
  )

const awaitTraits = Effect.fn("test.awaitTraits")(function* (matches: (traits: ReadonlyArray<Trait.Trait>) => boolean) {
  const store = yield* TraitStore.TraitStore
  return yield* store.ls.pipe(
    Effect.filterOrFail(matches, (traits) => `Waiting for trait synchronization; observed ${JSON.stringify(traits)}`),
    Effect.retry({ schedule: Schedule.spaced("10 millis"), times: 300 })
  )
})

const writer = (store: TraitStore.TraitStore["Service"]) => ({
  add: (trait: Trait.Trait) =>
    store.commit([
      TraitStore.TraitChange.cases.Put.make({ trait, expected: TraitStore.TraitExpectation.cases.Absent.make({}) })
    ]),
  update: (trait: Trait.Trait) =>
    Effect.flatMap(store.snapshot, (snapshot) =>
      store.commit([
        TraitStore.TraitChange.cases.Put.make({ trait, expected: TraitStore.expectation(snapshot, trait.name) })
      ])
    ),
  rm: (names: ReadonlyArray<Trait.TraitName>) =>
    Effect.flatMap(store.snapshot, (snapshot) =>
      store.commit(
        pipe(
          snapshot.traits,
          Array.filterMap((stored) =>
            names.includes(stored.trait.name)
              ? Result.succeed(
                  TraitStore.TraitChange.cases.Remove.make({ traitName: stored.trait.name, version: stored.version })
                )
              : Result.failVoid
          )
        )
      )
    )
})

it.effect(
  "keeps the trait index out of the shared worktree database and preserves its telemetry",
  Effect.fnUntraced(
    function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const root = yield* databaseDirectory("traits-shared-storage-")
      const directory = path.join(root, ".agents", "traits")
      const databaseFile = path.join(root, ".agents", "traits", "traits.sqlite")
      const payload = Buffer.from('{"resourceLogs":[]}')
      yield* Effect.gen(function* () {
        const db = yield* TraitDatabase.TraitDatabase
        yield* db
          .insert(T.runs)
          .values({ id: "existing-run", sectionId: "worker", command: ["node"], cwd: root, startedAt: 1 })
        yield* db
          .insert(T.exports)
          .values({ runId: "existing-run", signal: "logs", contentType: "application/json", receivedAt: 2, payload })
        // Earlier versions shared their trait index through this database.
        yield* db.run(sql`CREATE TABLE traits (name text PRIMARY KEY, requirement text NOT NULL)`)
      }).pipe(Effect.provide(TraitDatabase.layerFile(databaseFile)))
      const trait = Trait.Trait.make({
        name: Trait.TraitName.make("shared-storage"),
        subject: Trait.TraitSubject.make("Storage."),
        assertion: Trait.TraitAssertion.make("Keep telemetry during index rebuilds."),
        purpose: Trait.TraitPurpose.make("Preserve debugging history.")
      })
      yield* fs.makeDirectory(directory, { recursive: true })
      yield* fs.writeFileString(path.join(directory, "shared-storage.md"), Trait.serialize(trait))
      yield* Effect.gen(function* () {
        const store = yield* TraitStore.TraitStore
        const indexed = yield* store.ls
        expect(indexed).toEqual([trait])
        const updated = Trait.Trait.make({ ...trait, assertion: Trait.TraitAssertion.make("Updated assertion.") })
        yield* writer(store).update(updated)
        yield* store.refresh
        const listed = yield* store.ls
        expect(listed).toEqual([updated])
      }).pipe(Effect.provide(layerStoreLibsql(directory, false, 16, databaseFile)))
      yield* Effect.gen(function* () {
        const db = yield* TraitDatabase.TraitDatabase
        const tables = yield* db.all<{ readonly name: string }>(
          sql`SELECT name FROM sqlite_master WHERE type = 'table'`
        )
        expect(Array.map(tables, (table) => table.name)).not.toContain("traits")
        const runs = yield* db.select().from(T.runs)
        const exports = yield* db.select().from(T.exports)
        expect(runs).toMatchObject([{ id: "existing-run" }])
        expect(exports).toHaveLength(1)
        expect(Buffer.from(exports[0]!.payload)).toEqual(payload)
      }).pipe(Effect.provide(TraitDatabase.layerFile(databaseFile)))
    },
    Effect.provide([NodeServices.layer, Reactivity.layer])
  )
)

it.effect(
  "waits for another process's write lock and rejects a write based on the trait it changed",
  Effect.fnUntraced(
    function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
      const root = yield* databaseDirectory("traits-write-lock-")
      const directory = path.join(root, "traits")
      const databaseFile = path.join(root, "traits.sqlite")
      const original = Trait.Trait.make({
        name: Trait.TraitName.make("contended"),
        subject: Trait.TraitSubject.make("Concurrent writes."),
        assertion: Trait.TraitAssertion.make("Original."),
        purpose: Trait.TraitPurpose.make("Never lose another agent's write.")
      })
      const concurrent = Trait.Trait.make({
        ...original,
        assertion: Trait.TraitAssertion.make("Written by another process.")
      })
      const file = path.join(directory, `${original.name}.md`)
      yield* fs.makeDirectory(directory, { recursive: true })
      yield* fs.writeFileString(file, Trait.serialize(original))
      yield* Effect.gen(function* () {
        const store = yield* TraitStore.TraitStore
        const snapshot = yield* store.snapshot
        const fixture = yield* path.fromFileUrl(new URL("./fixtures/holdWriteLock.ts", import.meta.url))
        const child = yield* spawner.spawn(
          ChildProcess.make(process.execPath, [fixture, databaseFile, file, Trait.serialize(concurrent)], {
            stderr: "inherit"
          })
        )
        const ready = yield* child.stdout.pipe(
          Stream.decodeText(),
          Stream.splitLines,
          Stream.take(1),
          Stream.runCollect
        )
        expect(ready).toEqual(["locked"])
        // Without the lock this write would land first and then be overwritten; without busy_timeout it would fail with SQLITE_BUSY.
        const result = yield* store
          .commit([
            TraitStore.TraitChange.cases.Put.make({
              trait: Trait.Trait.make({ ...original, assertion: Trait.TraitAssertion.make("Written here.") }),
              expected: TraitStore.expectation(snapshot, original.name)
            })
          ])
          .pipe(Effect.flip)
        expect(result).toBeInstanceOf(TraitStore.TraitChangedError)
        expect(result).toMatchObject({ traitNames: [original.name] })
        const code = yield* child.exitCode
        expect(code).toBe(0)
        const text = yield* fs.readFileString(file)
        expect(text).toBe(Trait.serialize(concurrent))
      }).pipe(Effect.provide(layerStoreLibsql(directory, false, 16, databaseFile)))
    },
    Effect.provide([NodeServices.layer, Reactivity.layer])
  ),
  { timeout: 20000 }
)

it.live(
  "hydrates once after watcher readiness and includes changes made before registration",
  Effect.fnUntraced(function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const dir = yield* fs.makeTempDirectoryScoped({ prefix: "traits-watch-startup-" })
    const requested = yield* Deferred.make<void>()
    const register = yield* Deferred.make<void>()
    const trait = Trait.Trait.make({
      name: Trait.TraitName.make("startup"),
      subject: Trait.TraitSubject.make("Startup."),
      assertion: Trait.TraitAssertion.make("Original."),
      purpose: Trait.TraitPurpose.make("Synchronize once.")
    })
    const file = path.join(dir, "startup.md")
    yield* fs.writeFileString(file, Trait.serialize(trait))
    let scans = 0
    let reads = 0
    const watched = FileSystem.FileSystem.of({
      ...fs,
      watch: (directory, options) =>
        Stream.unwrap(
          Effect.gen(function* () {
            yield* Deferred.succeed(requested, undefined)
            yield* Deferred.await(register)
            return fs.watch(directory, options)
          })
        ),
      readDirectory: (directory) => {
        if (directory === dir) scans++
        return fs.readDirectory(directory)
      },
      readFileString: (entry, encoding) => {
        if (entry === file) reads++
        return fs.readFileString(entry, encoding)
      }
    })
    const opening = yield* Effect.gen(function* () {
      const store = yield* TraitStore.TraitStore
      const initial = yield* store.ls
      // Allow the trailing probe notification to pass through the debounce.
      yield* Effect.sleep("100 millis")
      const again = yield* store.ls
      expect(again).toEqual(initial)
      return initial
    }).pipe(
      Effect.provide(layerStoreLibsql(dir, true)),
      Effect.provideService(FileSystem.FileSystem, watched),
      Effect.forkChild
    )
    yield* Deferred.await(requested)
    const edited = Trait.Trait.make({
      ...trait,
      assertion: Trait.TraitAssertion.make("Changed while watcher was offline.")
    })
    yield* fs.writeFileString(file, Trait.serialize(edited))
    yield* Deferred.succeed(register, undefined)
    const indexed = yield* Fiber.join(opening)
    expect(indexed).toEqual([edited])
    expect(scans).toBe(1)
    expect(reads).toBe(1)
  }, Effect.provide(NodeServices.layer))
)

it.live(
  "falls back without hanging when a watcher never acknowledges readiness",
  Effect.fnUntraced(function* () {
    const fs = yield* FileSystem.FileSystem
    const dir = yield* fs.makeTempDirectoryScoped({ prefix: "traits-watch-silent-" })
    let closed = 0
    const watched = FileSystem.FileSystem.of({
      ...fs,
      watch: () =>
        Stream.never.pipe(
          Stream.ensuring(
            Effect.sync(() => {
              closed++
            })
          )
        )
    })
    yield* Effect.gen(function* () {
      const store = yield* TraitStore.TraitStore
      const rows = yield* store.ls
      expect(rows).toEqual([])
      expect(closed).toBe(1)
    }).pipe(Effect.provide(layerStoreLibsql(dir, true)), Effect.provideService(FileSystem.FileSystem, watched))
  }, Effect.provide(NodeServices.layer)),
  { timeout: 10000 }
)

it.effect(
  "offers consent-based recovery with distinct schema and malformed-document diagnostics without writing",
  Effect.fn("test.TraitStore.parseError")(function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const dir = yield* fs.makeTempDirectoryScoped({ prefix: "traits-parse-" })
    const trait = Trait.Trait.make({
      name: Trait.TraitName.make("old-format"),
      subject: Trait.TraitSubject.make("Stored policies."),
      assertion: Trait.TraitAssertion.make("Preserve this rule."),
      purpose: Trait.TraitPurpose.make("Preserve stored intent.")
    })
    const file = path.join(dir, "old-format.md")
    yield* Effect.gen(function* () {
      const store = yield* TraitStore.TraitStore
      for (const fixture of [
        {
          text: "---\nname: old-format\n---\nPreserve this rule.",
          tag: "SchemaError",
          diagnostic: "Does not match the installed Trait schema"
        },
        {
          text: "---\nname: [\n---\nPreserve this rule.",
          tag: "InvalidYamlError",
          diagnostic: "this is not a schema migration"
        }
      ]) {
        yield* fs.writeFileString(file, fixture.text)
        yield* store.refresh.pipe(Effect.result)
        for (const operation of [
          store.ls,
          store.get(trait.name),
          writer(store).update(trait),
          writer(store).rm([trait.name])
        ]) {
          const result = yield* Effect.result<unknown, Effect.Error<typeof operation>, never>(operation)
          expect(Result.isFailure(result)).toBe(true)
          if (Result.isFailure(result)) {
            expect(result.failure).toMatchObject({
              _tag: "TraitParseError",
              failures: [{ path: file, cause: { _tag: fixture.tag } }],
              checked: 1,
              message: expect.stringContaining(fixture.diagnostic)
            })
            const { message } = result.failure
            for (const instruction of [
              `Installed traits version: ${PackageJson.version}`,
              "Check for version skew before migrating",
              "update the traits package and have the MCP server restarted",
              "ask the user to restart the Traits MCP server",
              "Ask the developer:",
              "Do not change files before approval",
              "If declined, leave files unchanged",
              "repair every failing file listed above",
              "authoritative assertions, scope, exceptions, examples",
              "ask a focused question",
              '"required":["name","assertion","purpose"]',
              "Validate all repaired files",
              "original arguments",
              "Synchronization after file repairs is automatic",
              "original operation failed"
            ])
              expect(message).toContain(instruction)
          }
        }
        const text = yield* fs.readFileString(file)
        expect(text).toBe(fixture.text)
      }
    }).pipe(Effect.provide(layerStoreLibsql(dir)))
  }, Effect.provide(NodeServices.layer))
)

it.effect(
  "reports every unparseable trait at once and flags store-wide schema failures as possible version skew",
  Effect.fn("test.TraitStore.parseErrors")(function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const dir = yield* fs.makeTempDirectoryScoped({ prefix: "traits-parse-all-" })
    const valid = Trait.Trait.make({
      name: Trait.TraitName.make("valid"),
      assertion: Trait.TraitAssertion.make("Stay readable."),
      purpose: Trait.TraitPurpose.make("Remain readable.")
    })
    const newer = (name: string) =>
      `---\nname: ${name}\nassertion: Stay readable.\npurpose: Remain readable.\nseverity: high\n---\n`
    yield* fs.writeFileString(path.join(dir, "valid.md"), Trait.serialize(valid))
    yield* fs.writeFileString(path.join(dir, "first.md"), newer("first"))
    yield* fs.writeFileString(path.join(dir, "second.md"), newer("second"))
    yield* Effect.gen(function* () {
      const store = yield* TraitStore.TraitStore
      const partial = yield* store.ls.pipe(Effect.flip)
      expect(partial).toMatchObject({
        _tag: "TraitParseError",
        checked: 3,
        failures: [{ path: path.join(dir, "first.md") }, { path: path.join(dir, "second.md") }]
      })
      expect(partial.message).not.toContain("Every trait file read failed")
      // Identical diagnostics are listed once beneath every file they apply to.
      expect(partial.message).toContain(
        `- ${path.join(dir, "first.md")}\n- ${path.join(dir, "second.md")}\n  Does not match`
      )
      expect(pipe(partial.message, String.split("Does not match the installed Trait schema"))).toHaveLength(2)
      const scanned = yield* TraitStore.scan(dir)
      expect(Option.getOrThrow(scanned)).toMatchObject({
        checked: 3,
        failures: [{ path: path.join(dir, "first.md") }, { path: path.join(dir, "second.md") }]
      })
      yield* fs.remove(path.join(dir, "valid.md"))
      yield* store.refresh.pipe(Effect.ignore)
      const all = yield* store.ls.pipe(Effect.flip)
      expect(all).toMatchObject({ _tag: "TraitParseError", checked: 2 })
      expect(all.message).toContain("Every trait file read failed schema validation")
    }).pipe(Effect.provide(layerStoreLibsql(dir)))
  }, Effect.provide(NodeServices.layer))
)

it.effect(
  "stores complete traits by unique name without overwriting duplicates",
  Effect.fn("test.TraitStore")(function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const dir = yield* fs.makeTempDirectoryScoped({ prefix: "traits-names-" })
    const initial = Trait.Trait.make({
      name: Trait.TraitName.make("test-trait"),
      subject: Trait.TraitSubject.make(
        "Asynchronous tests in TypeScript and TSX, except where a synchronous framework contract must be preserved."
      ),
      assertion: Trait.TraitAssertion.make("Original"),
      purpose: Trait.TraitPurpose.make("Preserve test lifecycle behavior."),
      body: Trait.TraitBody.make("Use the Effect-aware test APIs.\n\nSupporting context.\n\n---\nExample.\n")
    })
    yield* Effect.gen(function* () {
      const store = yield* TraitStore.TraitStore
      yield* writer(store).add(initial)
      const loaded = yield* store.get(initial.name)
      expect(loaded).toEqual(initial)
      const updated = Trait.Trait.make({
        ...initial,
        assertion: Trait.TraitAssertion.make("Replacement"),
        body: Trait.TraitBody.make("Updated context.\n")
      })
      yield* writer(store).update(updated)
      const reloaded = yield* store.get(initial.name)
      expect(reloaded).toEqual(updated)
      const listed = yield* store.ls
      expect(listed).toEqual([updated])
      const file = path.join(dir, `${initial.name}.md`)
      const text = yield* fs.readFileString(file)
      expect(text).toContain(`name: ${initial.name}`)
      expect(text).not.toContain("id:")
      const files = yield* fs.readDirectory(dir)
      expect(files).toEqual([`${initial.name}.md`])
      const collision = yield* writer(store).add(initial).pipe(Effect.result)
      expect(Result.isFailure(collision)).toBe(true)
      if (Result.isFailure(collision)) {
        expect(collision.failure).toBeInstanceOf(TraitStore.TraitChangedError)
        expect(collision.failure).toMatchObject({ name: "TraitChangedError", traitNames: [initial.name] })
      }
      const afterCollision = yield* store.get(initial.name)
      expect(afterCollision).toEqual(updated)
      const renamed = Trait.Trait.make({ ...updated, name: Trait.TraitName.make("renamed-trait") })
      // An update based on a version the file no longer has, here because it was never created, writes nothing.
      const { version } = yield* store.snapshot
      const staleUpdate = yield* store
        .commit([
          TraitStore.TraitChange.cases.Put.make({
            trait: renamed,
            expected: TraitStore.TraitExpectation.cases.Present.make({ version })
          })
        ])
        .pipe(Effect.flip)
      expect(staleUpdate).toMatchObject({ _tag: "TraitChangedError", traitNames: [renamed.name] })
      const staleFile = yield* fs.exists(path.join(dir, `${renamed.name}.md`))
      expect(staleFile).toBe(false)
      yield* writer(store).add(renamed)
      yield* writer(store).rm([initial.name])
      const afterRename = yield* store.ls
      expect(afterRename).toEqual([renamed])
      const withoutOptionalFields = Trait.Trait.make({
        name: renamed.name,
        assertion: renamed.assertion,
        purpose: renamed.purpose
      })
      yield* writer(store).update(withoutOptionalFields)
      const cleared = yield* store.get(renamed.name)
      expect(cleared).toEqual(withoutOptionalFields)
      const missing = yield* store.get(initial.name).pipe(Effect.result)
      expect(Result.isFailure(missing)).toBe(true)
      if (Result.isFailure(missing))
        expect(missing.failure).toMatchObject({
          _tag: "TraitNotFoundError",
          name: "TraitNotFoundError",
          traitName: initial.name
        })
      yield* writer(store).rm([renamed.name])
      const remaining = yield* store.ls
      expect(remaining).toEqual([])
    }).pipe(Effect.provide(layerStoreLibsql(dir)))
  }, Effect.provide(NodeServices.layer))
)

it.effect(
  "rejects mismatched filenames on reads, updates, removals, and listing",
  Effect.fn("test.TraitStore.nameMismatch")(function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const dir = yield* fs.makeTempDirectoryScoped({ prefix: "traits-mismatch-" })
    const actual = Trait.Trait.make({
      name: Trait.TraitName.make("actual-name"),
      subject: Trait.TraitSubject.make("An artifact."),
      assertion: Trait.TraitAssertion.make("Preserve its identity."),
      purpose: Trait.TraitPurpose.make("Avoid identity mismatches.")
    })
    const wrongName = Trait.TraitName.make("wrong-name")
    const file = path.join(dir, `${wrongName}.md`)
    yield* fs.writeFileString(file, Trait.serialize(actual))
    yield* Effect.gen(function* () {
      const store = yield* TraitStore.TraitStore
      for (const operation of [
        store.get(wrongName),
        writer(store).update(Trait.Trait.make({ ...actual, name: wrongName })),
        writer(store).rm([wrongName]),
        store.ls
      ]) {
        const result = yield* Effect.result<unknown, Effect.Error<typeof operation>, never>(operation)
        expect(Result.isFailure(result)).toBe(true)
        if (Result.isFailure(result))
          expect(result.failure).toMatchObject({
            _tag: "TraitFilenameMismatchError",
            path: file,
            expectedFilename: `${actual.name}.md`
          })
      }
      const text = yield* fs.readFileString(file)
      expect(text).toBe(Trait.serialize(actual))
      yield* fs.remove(file)
      yield* store.refresh
      yield* writer(store).add(actual)
      const loaded = yield* store.get(actual.name)
      expect(loaded).toEqual(actual)
    }).pipe(Effect.provide(layerStoreLibsql(dir)))
  }, Effect.provide(NodeServices.layer))
)
it.live(
  "automatically indexes external create/replace/delete events and repairs, and closes the watcher",
  Effect.fn("test.TraitStore.watch")(function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const dir = yield* fs.makeTempDirectoryScoped({ prefix: "traits-watch-" })
    let closed = 0
    const watched = FileSystem.FileSystem.of({
      ...fs,
      watch: (directory, options) =>
        fs.watch(directory, options).pipe(
          Stream.ensuring(
            Effect.sync(() => {
              closed++
            })
          )
        )
    })
    yield* Effect.gen(function* () {
      const store = yield* TraitStore.TraitStore
      const db = yield* TraitIndex.TraitIndex
      const original = Trait.Trait.make({
        name: Trait.TraitName.make("watched-trait"),
        subject: Trait.TraitSubject.make("Watched files."),
        assertion: Trait.TraitAssertion.make("Initial assertion."),
        purpose: Trait.TraitPurpose.make("Synchronize automatically.")
      })
      const file = path.join(dir, `${original.name}.md`)
      const temporary = path.join(dir, ".editor-temp")
      yield* fs.writeFileString(temporary, Trait.serialize(original))
      yield* fs.rename(temporary, file)
      yield* awaitTraits((traits) => traits.length === 1)
      const created = yield* store.get(original.name)
      expect(created).toEqual(original)

      const edited = Trait.Trait.make({ ...original, assertion: Trait.TraitAssertion.make("Edited assertion.") })
      yield* fs.writeFileString(file, Trait.serialize(edited))
      yield* awaitTraits((traits) => traits[0]?.assertion === edited.assertion)
      yield* fs.writeFileString(file, "---\nname: [\n---\n")
      const invalid = yield* store.ls.pipe(
        Effect.result,
        Effect.filterOrFail(Result.isFailure, () => "Waiting for invalidation"),
        Effect.retry({ schedule: Schedule.spaced("10 millis"), times: 300 })
      )
      expect(invalid.failure).toBeInstanceOf(TraitStore.TraitParseError)
      const retained = yield* db.select().from(IndexT.traits)
      expect(retained).toMatchObject([{ assertion: edited.assertion }])

      yield* fs.writeFileString(temporary, Trait.serialize(original))
      yield* fs.rename(temporary, file)
      yield* awaitTraits((traits) => traits[0]?.assertion === original.assertion)
      yield* fs.remove(file)
      yield* awaitTraits((traits) => traits.length === 0)
    }).pipe(Effect.provide(layerStoreLibsql(dir, true)), Effect.provideService(FileSystem.FileSystem, watched))
    expect(closed).toBe(1)
  }, Effect.provide(NodeServices.layer))
)

it.live(
  "falls back to polling after watch failure and retries the directory watch",
  Effect.fn("test.TraitStore.watchRetry")(function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const dir = yield* fs.makeTempDirectoryScoped({ prefix: "traits-watch-retry-" })
    let attempts = 0
    const watched = FileSystem.FileSystem.of({
      ...fs,
      watch: (directory, options) => {
        attempts++
        return attempts === 1
          ? Stream.fail(
              PlatformError.systemError({
                _tag: "Unknown",
                module: "FileSystem",
                method: "watch",
                pathOrDescriptor: directory,
                cause: "Injected watch failure"
              })
            )
          : fs.watch(directory, options)
      }
    })
    yield* Effect.gen(function* () {
      const trait = Trait.Trait.make({
        name: Trait.TraitName.make("watch-recovery"),
        subject: Trait.TraitSubject.make("Watcher recovery."),
        assertion: Trait.TraitAssertion.make("Recover automatically."),
        purpose: Trait.TraitPurpose.make("Avoid stale reads after watch failure.")
      })
      yield* fs.writeFileString(path.join(dir, `${trait.name}.md`), Trait.serialize(trait))
      yield* awaitTraits((traits) => traits[0]?.name === trait.name)
      yield* Effect.sync(() => attempts).pipe(
        Effect.filterOrFail(
          (count) => count >= 2,
          () => "Waiting for watch restart"
        ),
        Effect.retry({ schedule: Schedule.spaced("10 millis"), times: 300 })
      )
      expect(attempts).toBeGreaterThanOrEqual(2)
    }).pipe(Effect.provide(layerStoreLibsql(dir, true)), Effect.provideService(FileSystem.FileSystem, watched))
  }, Effect.provide(NodeServices.layer))
)

it.live(
  "polls external changes and repairs when watching is unsupported",
  Effect.fn("test.TraitStore.polling")(function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const dir = yield* fs.makeTempDirectoryScoped({ prefix: "traits-poll-" })
    const unsupported = FileSystem.FileSystem.of({
      ...fs,
      watch: () => Stream.die(new Error("Watch backend unsupported"))
    })
    yield* Effect.gen(function* () {
      const store = yield* TraitStore.TraitStore
      const trait = Trait.Trait.make({
        name: Trait.TraitName.make("polled"),
        subject: Trait.TraitSubject.make("External files."),
        assertion: Trait.TraitAssertion.make("Poll without a watcher."),
        purpose: Trait.TraitPurpose.make("Support unavailable watch backends.")
      })
      const file = path.join(dir, `${trait.name}.md`)
      yield* fs.writeFileString(file, Trait.serialize(trait))
      yield* awaitTraits((traits) => traits[0]?.name === trait.name)
      yield* fs.writeFileString(file, "---\nname: [\n---\n")
      const invalid = yield* store.ls.pipe(
        Effect.result,
        Effect.filterOrFail(Result.isFailure, () => "Waiting for polling invalidation"),
        Effect.retry({ schedule: Schedule.spaced("10 millis"), times: 300 })
      )
      expect(invalid.failure).toBeInstanceOf(TraitStore.TraitParseError)
      yield* fs.writeFileString(file, Trait.serialize(trait))
      yield* awaitTraits((traits) => traits[0]?.name === trait.name)
      yield* fs.remove(file)
      yield* awaitTraits((traits) => traits.length === 0)
    }).pipe(Effect.provide(layerStoreLibsql(dir, true)), Effect.provideService(FileSystem.FileSystem, unsupported))
  }, Effect.provide(NodeServices.layer))
)

it.live(
  "bounds concurrent file reads during hydration, refresh and incremental reconciliation",
  Effect.fn("test.TraitStore.fileReadConcurrency")(function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    for (const concurrency of [1, 3]) {
      const dir = yield* fs.makeTempDirectoryScoped({ prefix: "traits-read-limit-" })
      const events = yield* Queue.unbounded<FileSystem.WatchEvent>()
      const documents = Array.map(Array.range(0, 11), (index) =>
        Trait.Trait.make({
          name: Trait.TraitName.make(`bounded-${index}`),
          subject: Trait.TraitSubject.make("File reads."),
          assertion: Trait.TraitAssertion.make("Bound in-flight reads."),
          purpose: Trait.TraitPurpose.make("Protect resources.")
        })
      )
      yield* Effect.forEach(
        documents,
        (trait) => fs.writeFileString(path.join(dir, `${trait.name}.md`), Trait.serialize(trait)),
        { discard: true }
      )
      let active = 0
      let peak = 0
      let delivered = 0
      const observed = FileSystem.FileSystem.of({
        ...fs,
        watch: () =>
          Stream.fromQueue(events).pipe(
            Stream.tap(() =>
              Effect.sync(() => {
                delivered++
              })
            ),
            (stream) => Stream.concat(watchReady, stream)
          ),
        readFileString: (file, encoding) =>
          path.dirname(file) !== dir
            ? fs.readFileString(file, encoding)
            : Effect.acquireUseRelease(
                Effect.sync(() => {
                  active++
                  peak = Math.max(peak, active)
                }),
                () => fs.readFileString(file, encoding).pipe(Effect.delay("5 millis")),
                () =>
                  Effect.sync(() => {
                    active--
                  })
              )
      })
      yield* Effect.gen(function* () {
        const store = yield* TraitStore.TraitStore
        expect(peak).toBe(concurrency)
        expect(active).toBe(0)
        peak = 0
        yield* store.refresh
        expect(peak).toBe(concurrency)
        expect(active).toBe(0)
        peak = 0
        yield* Queue.offerAll(
          events,
          Array.map(documents, (trait): FileSystem.WatchEvent => ({
            _tag: "Update",
            path: path.join(dir, `${trait.name}.md`)
          }))
        )
        yield* Effect.sync(() => delivered).pipe(
          Effect.filterOrFail(
            (count) => count === documents.length,
            () => "Waiting for file events"
          ),
          Effect.retry({ schedule: Schedule.spaced("1 millis"), times: 1000 })
        )
        yield* Effect.yieldNow
        const traits = yield* store.ls
        expect(traits).toHaveLength(documents.length)
        expect(peak).toBe(concurrency)
        expect(active).toBe(0)
      }).pipe(
        Effect.provide(layerStoreLibsql(dir, true, concurrency)),
        Effect.provideService(FileSystem.FileSystem, observed)
      )
    }
  }, Effect.provide(NodeServices.layer))
)

it.live(
  "reconciles only notified files, skips self-write SQL, and retains events arriving during reconciliation",
  Effect.fn("test.TraitStore.incremental")(function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const dir = yield* fs.makeTempDirectoryScoped({ prefix: "traits-incremental-" })
    const events = yield* Queue.unbounded<FileSystem.WatchEvent>()
    const original = Trait.Trait.make({
      name: Trait.TraitName.make("incremental"),
      subject: Trait.TraitSubject.make("Changes."),
      assertion: Trait.TraitAssertion.make("Original."),
      purpose: Trait.TraitPurpose.make("Bound reconciliation work.")
    })
    const other = Trait.Trait.make({ ...original, name: Trait.TraitName.make("untouched") })
    const file = path.join(dir, `${original.name}.md`)
    const otherFile = path.join(dir, `${other.name}.md`)
    yield* fs.writeFileString(file, Trait.serialize(original))
    yield* fs.writeFileString(otherFile, Trait.serialize(other))
    let scans = 0
    let otherReads = 0
    let captured: Deferred.Deferred<void> | undefined
    let resume: Deferred.Deferred<void> | undefined
    let delivered = 0
    const watched = FileSystem.FileSystem.of({
      ...fs,
      watch: () =>
        Stream.fromQueue(events).pipe(
          Stream.tap(() =>
            Effect.sync(() => {
              delivered++
            })
          ),
          (stream) => Stream.concat(watchReady, stream)
        ),
      readDirectory: (directory) => {
        if (directory === dir) scans++
        return fs.readDirectory(directory)
      },
      readFileString: Effect.fnUntraced(function* (entry, encoding) {
        if (entry === otherFile) otherReads++
        const text = yield* fs.readFileString(entry, encoding)
        if (entry === file && captured !== undefined && resume !== undefined) {
          const latch = captured
          const release = resume
          captured = undefined
          yield* Deferred.succeed(latch, undefined)
          yield* Deferred.await(release)
        }
        return text
      })
    })
    const notify = Effect.fnUntraced(function* (entry: string) {
      const count = delivered
      yield* Queue.offer(events, { _tag: "Update", path: entry })
      yield* Effect.sync(() => delivered).pipe(
        Effect.filterOrFail(
          (value) => value > count,
          () => "Waiting for event delivery"
        ),
        Effect.retry({ schedule: Schedule.spaced("1 millis"), times: 1000 })
      )
      yield* Effect.yieldNow
    })
    yield* Effect.gen(function* () {
      const store = yield* TraitStore.TraitStore
      const db = yield* TraitIndex.TraitIndex
      expect(scans).toBe(1)
      expect(otherReads).toBe(1)
      const updated = Trait.Trait.make({ ...original, assertion: Trait.TraitAssertion.make("Own write.") })
      yield* writer(store).update(updated)
      yield* db.run(
        sql`CREATE TRIGGER reject_redundant_update BEFORE UPDATE ON traits BEGIN SELECT RAISE(ABORT, 'redundant SQL'); END`
      )
      yield* notify(file)
      const same = yield* store.get(original.name)
      expect(same).toEqual(updated)
      yield* db.run(sql`DROP TRIGGER reject_redundant_update`)

      const firstEdit = Trait.Trait.make({ ...original, assertion: Trait.TraitAssertion.make("First external edit.") })
      const secondEdit = Trait.Trait.make({
        ...original,
        assertion: Trait.TraitAssertion.make("Second external edit.")
      })
      captured = yield* Deferred.make<void>()
      const observed = captured
      resume = yield* Deferred.make<void>()
      yield* fs.writeFileString(file, Trait.serialize(firstEdit))
      yield* notify(file)
      const reading = yield* store.get(original.name).pipe(Effect.forkChild)
      yield* Deferred.await(observed)
      yield* fs.writeFileString(file, Trait.serialize(secondEdit))
      yield* notify(file)
      yield* Deferred.succeed(resume, undefined)
      const latest = yield* Fiber.join(reading)
      expect(latest).toEqual(secondEdit)

      // One invalid file blocks the whole pending batch, preserving all previously indexed rows.
      yield* fs.writeFileString(file, Trait.serialize(original))
      yield* fs.writeFileString(otherFile, "---\nname: [\n---\n")
      yield* Queue.offerAll(events, [
        { _tag: "Update", path: file },
        { _tag: "Update", path: otherFile }
      ])
      yield* notify(otherFile)
      const invalid = yield* store.ls.pipe(Effect.result)
      expect(Result.isFailure(invalid)).toBe(true)
      const rows = yield* db.select().from(IndexT.traits)
      expect(rows).toContainEqual(expect.objectContaining({ name: original.name, assertion: secondEdit.assertion }))
      yield* fs.writeFileString(otherFile, Trait.serialize(other))
      yield* notify(otherFile)
      const repaired = yield* store.ls
      expect(repaired).toEqual([original, other])
      expect(scans).toBe(1)
      yield* db.run(
        sql`CREATE TRIGGER reject_incremental_update BEFORE UPDATE ON traits WHEN OLD.name = 'untouched' BEGIN SELECT RAISE(ABORT, 'injected batch failure'); END`
      )
      yield* fs.writeFileString(file, Trait.serialize(secondEdit))
      yield* fs.writeFileString(
        otherFile,
        Trait.serialize(Trait.Trait.make({ ...other, assertion: Trait.TraitAssertion.make("Updated batch.") }))
      )
      yield* Queue.offerAll(events, [
        { _tag: "Update", path: file },
        { _tag: "Update", path: otherFile }
      ])
      yield* notify(otherFile)
      const failedBatch = yield* store.ls.pipe(Effect.result)
      expect(Result.isFailure(failedBatch)).toBe(true)
      const rolledBack = yield* db.select().from(IndexT.traits)
      expect(rolledBack).toContainEqual(expect.objectContaining({ name: original.name, assertion: original.assertion }))
      yield* db.run(sql`DROP TRIGGER reject_incremental_update`)
      const recoveredBatch = yield* store.ls
      expect(recoveredBatch[0]?.assertion).toBe(secondEdit.assertion)
      expect(recoveredBatch[1]?.assertion).toBe("Updated batch.")
      expect(scans).toBe(1)
      // A notification without a usable filename deliberately requests a full rescan.
      yield* notify(dir)
      yield* store.ls
      expect(scans).toBe(2)
    }).pipe(Effect.provide(layerStoreLibsql(dir, true)), Effect.provideService(FileSystem.FileSystem, watched))
  }, Effect.provide(NodeServices.layer))
)

it.effect(
  "hydrates on startup, serves SQLite-only reads, and rebuilds transactionally when invalidated",
  Effect.fn("test.TraitStore.index")(function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const dir = yield* fs.makeTempDirectoryScoped({ prefix: "traits-index-test-" })
    const original = Trait.Trait.make({
      name: Trait.TraitName.make("indexed-trait"),
      subject: Trait.TraitSubject.make("Stored traits."),
      assertion: Trait.TraitAssertion.make("Original assertion."),
      purpose: Trait.TraitPurpose.make("Keep indexed content current.")
    })
    const file = path.join(dir, `${original.name}.md`)
    yield* fs.writeFileString(file, Trait.serialize(original))
    yield* fs.utimes(file, 1000, 1000)
    let reads = 0
    const counted = FileSystem.FileSystem.of({
      ...fs,
      readFileString: (file, encoding) => {
        if (path.dirname(file) === dir) reads++
        return fs.readFileString(file, encoding)
      }
    })
    yield* Effect.gen(function* () {
      const store = yield* TraitStore.TraitStore
      const db = yield* TraitIndex.TraitIndex
      const startup = yield* db.select().from(IndexT.traits)
      expect(startup).toMatchObject([{ name: original.name, assertion: original.assertion }])
      const initial = yield* store.ls
      expect(initial).toEqual([original])
      const loaded = yield* store.get(original.name)
      expect(loaded).toEqual(original)
      const unchanged = yield* store.ls
      expect(unchanged).toEqual([original])
      expect(reads).toBe(1)

      const edited = Trait.Trait.make({ ...original, assertion: Trait.TraitAssertion.make("Modified assertion.") })
      yield* fs.writeFileString(file, Trait.serialize(edited))
      yield* fs.utimes(file, 1000, 1000)
      const beforeRefresh = yield* store.get(original.name)
      expect(beforeRefresh).toEqual(original)
      expect(reads).toBe(1)
      yield* store.refresh
      const refreshed = yield* store.get(original.name)
      expect(refreshed).toEqual(edited)
      expect(reads).toBe(2)

      yield* fs.writeFileString(file, "---\nname: [\n---\n")
      const invalid = yield* store.refresh.pipe(Effect.result)
      expect(Result.isFailure(invalid)).toBe(true)
      if (Result.isFailure(invalid)) expect(invalid.failure).toBeInstanceOf(TraitStore.TraitParseError)
      const unchangedRows = yield* db.select().from(IndexT.traits)
      expect(unchangedRows).toMatchObject([{ assertion: edited.assertion }])
      const blocked = yield* store.ls.pipe(Effect.result)
      expect(Result.isFailure(blocked)).toBe(true)
      yield* fs.writeFileString(file, Trait.serialize(edited))
      yield* store.refresh
      const repaired = yield* store.ls
      expect(repaired).toEqual([edited])

      yield* fs.remove(file)
      yield* store.refresh
      const deleted = yield* store.ls
      expect(deleted).toEqual([])
      const missing = yield* store.get(original.name).pipe(Effect.result)
      expect(Result.isFailure(missing)).toBe(true)
      if (Result.isFailure(missing)) expect(missing.failure).toBeInstanceOf(TraitStore.TraitNotFoundError)
    }).pipe(Effect.provide(layerStoreLibsql(dir)), Effect.provideService(FileSystem.FileSystem, counted))
  }, Effect.provide(NodeServices.layer))
)

it.effect(
  "writes through before returning, serializes mutations, and recovers from a failed database write",
  Effect.fn("test.TraitStore.writeThrough")(function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const dir = yield* fs.makeTempDirectoryScoped({ prefix: "traits-write-through-" })
    yield* Effect.gen(function* () {
      const store = yield* TraitStore.TraitStore
      const db = yield* TraitIndex.TraitIndex
      const original = Trait.Trait.make({
        name: Trait.TraitName.make("write-through"),
        subject: Trait.TraitSubject.make("Stored traits."),
        assertion: Trait.TraitAssertion.make("Original assertion."),
        purpose: Trait.TraitPurpose.make("Keep both representations synchronized."),
        body: Trait.TraitBody.make("Original body.\n")
      })
      const additions = yield* Effect.all(
        [writer(store).add(original).pipe(Effect.result), writer(store).add(original).pipe(Effect.result)],
        { concurrency: "unbounded" }
      )
      expect(Array.filter(additions, Result.isSuccess)).toHaveLength(1)
      const inserted = yield* db.select().from(IndexT.traits)
      expect(inserted).toMatchObject([{ name: original.name, body: original.body }])

      const updated = Trait.Trait.make({
        ...Struct.omit(original, ["body"]),
        assertion: Trait.TraitAssertion.make("Updated assertion.")
      })
      yield* writer(store).update(updated)
      const replaced = yield* db.select().from(IndexT.traits)
      expect(replaced).toMatchObject([{ assertion: updated.assertion, body: null }])

      yield* db.run(
        sql`CREATE TRIGGER reject_trait_update BEFORE UPDATE ON traits BEGIN SELECT RAISE(ABORT, 'injected write failure'); END`
      )
      const failed = yield* writer(store).update(original).pipe(Effect.result)
      expect(Result.isFailure(failed)).toBe(true)
      const afterFailure = yield* db.select().from(IndexT.traits)
      expect(afterFailure).toMatchObject([{ assertion: updated.assertion }])
      const autoRecovered = yield* store.get(original.name)
      expect(autoRecovered).toEqual(original)
      const markdown = yield* fs.readFileString(path.join(dir, `${original.name}.md`))
      expect(markdown).toBe(Trait.serialize(original))
      yield* db.run(sql`DROP TRIGGER reject_trait_update`)
      const recovered = yield* store.get(original.name)
      expect(recovered).toEqual(original)
      yield* writer(store).rm([original.name])
      const removed = yield* db.select().from(IndexT.traits)
      expect(removed).toEqual([])
      const files = yield* fs.readDirectory(dir)
      expect(files).toEqual([])
    }).pipe(Effect.provide(layerStoreLibsql(dir)))
  }, Effect.provide(NodeServices.layer))
)

it.effect(
  "automatically retries failed insert/delete synchronization without serving stale rows",
  Effect.fn("test.TraitStore.failedWrites")(function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    for (const operation of ["INSERT", "DELETE"] as const) {
      const dir = yield* fs.makeTempDirectoryScoped({ prefix: "traits-failed-write-" })
      yield* Effect.gen(function* () {
        const store = yield* TraitStore.TraitStore
        const db = yield* TraitIndex.TraitIndex
        const trait = Trait.Trait.make({
          name: Trait.TraitName.make("failed-write"),
          subject: Trait.TraitSubject.make("Trait persistence."),
          assertion: Trait.TraitAssertion.make("Keep successful reads synchronized."),
          purpose: Trait.TraitPurpose.make("Require explicit recovery from failed writes.")
        })
        if (operation === "DELETE") yield* writer(store).add(trait)
        const before = yield* db.select().from(IndexT.traits)
        yield* db.run(
          sql.raw(
            `CREATE TRIGGER reject_write BEFORE ${operation} ON traits BEGIN SELECT RAISE(ABORT, 'injected failure'); END`
          )
        )
        const write = operation === "INSERT" ? writer(store).add(trait) : writer(store).rm([trait.name])
        const failed = yield* Effect.result<unknown, Effect.Error<typeof write>, never>(write)
        expect(Result.isFailure(failed)).toBe(true)
        const blocked = yield* store.ls.pipe(Effect.result)
        expect(Result.isFailure(blocked)).toBe(true)
        const retained = yield* db.select().from(IndexT.traits)
        expect(retained).toEqual(before)
        yield* db.run(sql`DROP TRIGGER reject_write`)
        const recovered = yield* store.ls
        expect(recovered).toEqual(operation === "INSERT" ? [trait] : [])
        const exists = yield* fs.exists(path.join(dir, `${trait.name}.md`))
        expect(exists).toBe(operation === "INSERT")
      }).pipe(Effect.provide(layerStoreLibsql(dir)))
    }
  }, Effect.provide(NodeServices.layer))
)

it.effect(
  "finishes database synchronization when interrupted after publishing a file",
  Effect.fn("test.TraitStore.interruption")(function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const dir = yield* fs.makeTempDirectoryScoped({ prefix: "traits-interrupt-" })
    const published = yield* Deferred.make<void>()
    const resume = yield* Deferred.make<void>()
    const original = Trait.Trait.make({
      name: Trait.TraitName.make("interrupted-write"),
      subject: Trait.TraitSubject.make("Trait mutations."),
      assertion: Trait.TraitAssertion.make("Original."),
      purpose: Trait.TraitPurpose.make("Finish write-through before cancellation.")
    })
    yield* fs.writeFileString(path.join(dir, `${original.name}.md`), Trait.serialize(original))
    const controlled = FileSystem.FileSystem.of({
      ...fs,
      rename: Effect.fn("test.publish")(function* (from, to) {
        yield* fs.rename(from, to)
        yield* Deferred.succeed(published, undefined)
        yield* Deferred.await(resume)
      })
    })
    yield* Effect.gen(function* () {
      const store = yield* TraitStore.TraitStore
      const db = yield* TraitIndex.TraitIndex
      const updated = Trait.Trait.make({ ...original, assertion: Trait.TraitAssertion.make("Replacement.") })
      const writing = yield* writer(store).update(updated).pipe(Effect.forkScoped)
      yield* Deferred.await(published)
      const interruption = yield* Fiber.interrupt(writing).pipe(Effect.forkScoped)
      yield* Deferred.succeed(resume, undefined)
      yield* Fiber.join(interruption)
      const rows = yield* db.select().from(IndexT.traits)
      expect(rows).toMatchObject([{ name: original.name, assertion: updated.assertion }])
      const content = yield* fs.readFileString(path.join(dir, `${original.name}.md`))
      expect(content).toBe(Trait.serialize(updated))
      const files = yield* fs.readDirectory(dir)
      expect(files).toEqual([`${original.name}.md`])
    }).pipe(Effect.provide(layerStoreLibsql(dir)), Effect.provideService(FileSystem.FileSystem, controlled))
  }, Effect.provide(NodeServices.layer))
)

it.effect(
  "preserves the previous Markdown and removes temporary files when staging a write fails",
  Effect.fn("test.TraitStore.atomicFailure")(function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const dir = yield* fs.makeTempDirectoryScoped({ prefix: "traits-atomic-" })
    const original = Trait.Trait.make({
      name: Trait.TraitName.make("atomic-write"),
      subject: Trait.TraitSubject.make("Trait files."),
      assertion: Trait.TraitAssertion.make("Preserve complete content."),
      purpose: Trait.TraitPurpose.make("Avoid damaging the previous file on write failure.")
    })
    const file = path.join(dir, `${original.name}.md`)
    yield* fs.writeFileString(file, Trait.serialize(original))
    const failing = FileSystem.FileSystem.of({
      ...fs,
      writeFileString: Effect.fn("test.failStaging")(function* (target) {
        yield* fs.writeFileString(target, "partial staging content")
        yield* fs.readFileString(path.join(dir, "missing-file"))
      })
    })
    yield* Effect.gen(function* () {
      const store = yield* TraitStore.TraitStore
      const result = yield* writer(store)
        .update(Trait.Trait.make({ ...original, assertion: Trait.TraitAssertion.make("Replacement.") }))
        .pipe(Effect.result)
      expect(Result.isFailure(result)).toBe(true)
      const content = yield* fs.readFileString(file)
      expect(content).toBe(Trait.serialize(original))
      const recovered = yield* store.get(original.name)
      expect(recovered).toEqual(original)
      const files = yield* fs.readDirectory(dir)
      expect(files).toEqual([`${original.name}.md`])
    }).pipe(Effect.provide(layerStoreLibsql(dir)), Effect.provideService(FileSystem.FileSystem, failing))
  }, Effect.provide(NodeServices.layer))
)

it.effect(
  "saves a trait after the trait directory is removed while the store is running",
  Effect.fn("test.TraitStore.removedDirectory")(function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const root = yield* fs.makeTempDirectoryScoped({ prefix: "traits-removed-directory-" })
    const dir = path.join(root, "traits")
    const trait = Trait.Trait.make({
      name: Trait.TraitName.make("recreated-directory"),
      subject: Trait.TraitSubject.make("Stored policies."),
      assertion: Trait.TraitAssertion.make("Save after the directory is recreated."),
      purpose: Trait.TraitPurpose.make("Keep approved saves from failing.")
    })
    yield* Effect.gen(function* () {
      const store = yield* TraitStore.TraitStore
      yield* store.ls
      yield* fs.remove(dir, { recursive: true })
      yield* writer(store).add(trait)
      const saved = yield* fs.readFileString(path.join(dir, `${trait.name}.md`))
      expect(saved).toBe(Trait.serialize(trait))
    }).pipe(Effect.provide(layerStoreLibsql(dir)))
  }, Effect.provide(NodeServices.layer))
)
