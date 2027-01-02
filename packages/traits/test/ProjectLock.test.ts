import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, layer } from "@effect/vitest"
import * as Array from "effect/Array"
import * as Context from "effect/Context"
import * as CryptoDigest from "effect/crypto/Digest"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import { pipe } from "effect/Function"
import * as Layer from "effect/Layer"
import * as Logger from "effect/Logger"
import * as Option from "effect/Option"
import * as Path from "effect/Path"
import * as SqlClient from "effect/sql/SqlClient"
import * as TestClock from "effect/testing/TestClock"

import * as Database from "../Database/index.ts"
import * as ProjectLock from "../ProjectLock/index.ts"
import listLocks from "./listLocks.sql"
import * as TestDatabase from "./TestDatabase.ts"

layer(Layer.mergeAll(NodeServices.layer, CryptoDigest.layerWebCrypto))("ProjectLock", (it) => {
  it.effect("serializes concurrent updates to a file, within a process and between processes", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const directory = yield* fs.makeTempDirectoryScoped()
      const increment = pipe(
        (content: string | undefined) =>
          Effect.succeed(String(Number(content ?? "0") + 1)).pipe(Effect.delay("1 millis")),
        ProjectLock.updateFile(directory, "count")
      )
      // Each layer has its own connection, as each process would, so the two contend only through the database.
      yield* Effect.forEach(
        [TestDatabase.layerLockFromDirectory(directory), TestDatabase.layerLockFromDirectory(directory)],
        (process) =>
          increment.pipe(
            Effect.replicateEffect(10, { concurrency: "unbounded", discard: true }),
            Effect.provide(process)
          ),
        { concurrency: "unbounded", discard: true }
      ).pipe(
        // Waiters wait in real time.
        TestClock.withLive
      )
      const count = yield* fs.readFileString(path.join(directory, "count"))
      assert.strictEqual(count, "20")
    })
  )

  it.effect("takes the lock of a holder that died, and leaves the database free while holding it", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const directory = yield* fs.makeTempDirectoryScoped()
      yield* Effect.gen(function* () {
        const db = yield* SqlClient.SqlClient
        // No process has this ID.
        yield* db`INSERT INTO locks ${db.insert({ key: "work", holder: "dead", pid: 2 ** 31 - 2 })}`
        const held = yield* db`INSERT INTO models ${db.insert({ provider: "openai", model: "example" })}`.pipe(
          Database.transaction,
          Effect.andThen(Database.run(listLocks)),
          ProjectLock.withLock("work")
        )
        assert.deepEqual(
          Array.map(held, ({ key, pid }) => ({ key, pid })),
          [{ key: "work", pid: process.pid }]
        )
        const left = yield* Database.run(listLocks)
        assert.deepEqual(left, [])
      }).pipe(Effect.provide(TestDatabase.layerLockFromDirectory(directory)), TestClock.withLive)
    })
  )

  it.effect("waits for a holder whose process is alive, however long it has held the lock", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const directory = yield* fs.makeTempDirectoryScoped()
      yield* Effect.gen(function* () {
        const db = yield* SqlClient.SqlClient
        yield* db`INSERT INTO locks ${db.insert({ key: "work", holder: "other", pid: process.pid })}`
        const waiting = yield* Effect.void.pipe(ProjectLock.withLock("work"), Effect.timeoutOption("200 millis"))
        assert.isTrue(Option.isNone(waiting))
        const held = yield* Database.run(listLocks)
        assert.deepEqual(held, [{ key: "work", holder: "other", pid: process.pid }])
        yield* db`DELETE FROM locks`
        const taken = yield* Effect.void.pipe(ProjectLock.withLock("work"), Effect.timeoutOption("2 seconds"))
        assert.isTrue(Option.isSome(taken))
      }).pipe(Effect.provide(TestDatabase.layerLockFromDirectory(directory)), TestClock.withLive)
    })
  )

  it.effect("acquires the lock once another connection stops writing", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const directory = yield* fs.makeTempDirectoryScoped()
      yield* Effect.gen(function* () {
        const db = yield* SqlClient.SqlClient
        const writer = yield* TestDatabase.layerFromDirectory(directory).pipe(
          Layer.build,
          Effect.map(Context.get(SqlClient.SqlClient))
        )
        yield* db.unsafe("PRAGMA busy_timeout = 0")
        yield* writer.unsafe("BEGIN IMMEDIATE")
        yield* writer.unsafe("COMMIT").pipe(Effect.delay("50 millis"), Effect.forkScoped)
        const held = yield* Database.run(listLocks).pipe(ProjectLock.withLock("work"))
        assert.deepEqual(
          Array.map(held, (lock) => lock.key),
          ["work"]
        )
        const left = yield* Database.run(listLocks)
        assert.deepEqual(left, [])
      }).pipe(Effect.provide(TestDatabase.layerLockFromDirectory(directory)), TestClock.withLive)
    })
  )

  it.effect("releases the lock once another connection stops writing", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const directory = yield* fs.makeTempDirectoryScoped()
      yield* Effect.gen(function* () {
        const db = yield* SqlClient.SqlClient
        const writer = yield* TestDatabase.layerFromDirectory(directory).pipe(
          Layer.build,
          Effect.map(Context.get(SqlClient.SqlClient))
        )
        // SQLite waits by blocking the thread, which would keep the writer in this process from finishing.
        yield* db.unsafe("PRAGMA busy_timeout = 0")
        yield* writer
          .unsafe("BEGIN IMMEDIATE")
          .pipe(
            Effect.andThen(writer.unsafe("COMMIT").pipe(Effect.delay("50 millis"), Effect.forkScoped)),
            ProjectLock.withLock("work")
          )
        const left = yield* Database.run(listLocks)
        assert.deepEqual(left, [])
      }).pipe(Effect.provide(TestDatabase.layerLockFromDirectory(directory)), TestClock.withLive)
    })
  )

  it.effect("keeps the result and warns when the database stays too busy to release the lock", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const directory = yield* fs.makeTempDirectoryScoped()
      yield* Effect.gen(function* () {
        const db = yield* SqlClient.SqlClient
        const writer = yield* TestDatabase.layerFromDirectory(directory).pipe(
          Layer.build,
          Effect.map(Context.get(SqlClient.SqlClient))
        )
        yield* db.unsafe("PRAGMA busy_timeout = 0")
        const warnings: Array<unknown> = []
        const result = yield* writer.unsafe("BEGIN IMMEDIATE").pipe(
          Effect.as("done"),
          ProjectLock.withLock("work"),
          Effect.provideService(
            Logger.CurrentLoggers,
            new Set([
              Logger.make(({ logLevel, message }) => {
                warnings.push({ logLevel, message })
              })
            ])
          )
        )
        assert.strictEqual(result, "done")
        assert.deepEqual(warnings, [
          {
            logLevel: "Warn",
            message: [
              "Could not release the lock on work. Commands that need it will wait until this process exits. Cannot access the Traits database: database is locked"
            ]
          }
        ])
      }).pipe(Effect.provide(TestDatabase.layerLockFromDirectory(directory)), TestClock.withLive)
    })
  )
})
