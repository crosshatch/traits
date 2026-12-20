import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Effect, FileSystem, Layer } from "effect"
import { TestClock } from "effect/testing"

import * as DecisionSpend from "../Allowance/DecisionSpend.ts"
import { AllowanceErrorReason, AllowanceLimit, AllowanceWindow } from "../Allowance/index.ts"
import * as AllowanceStore from "../AllowanceStore/index.ts"
import * as Database from "../Database/index.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import * as TraitsSession from "../TraitsSession.ts"
import * as TempAllowance from "./TempAllowance.ts"
import * as TestDatabase from "./TestDatabase.ts"

const used = (tokens: number, cost = 0): DecisionSpend.DecisionSpend => ({
  ...DecisionSpend.empty,
  requests: 1,
  inputTokens: tokens,
  cost,
  unpricedRequests: cost === 0 ? 1 : 0
})

const session = AllowanceStore.layer.pipe(Layer.provide(TraitsSession.layer))
const store = session.pipe(Layer.provideMerge(TempAllowance.database))

const storeAt = (root: string, main?: string) =>
  session.pipe(Layer.provide(Layer.succeed(GitRoot, { root, main })), Layer.provide(TestDatabase.layerAt(root)))

layer(NodeServices.layer)("checkout allowance", (it) => {
  it.effect("uses the main checkout's allowance from a linked worktree", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const main = yield* fs.makeTempDirectoryScoped()
      const root = yield* fs.makeTempDirectoryScoped()
      yield* Effect.gen(function* () {
        const allowance = yield* AllowanceStore.AllowanceStore
        yield* allowance.set(undefined, AllowanceLimit.make(100))
        yield* allowance.record(used(60))
      }).pipe(Effect.provide(storeAt(root, main)))
      const status = AllowanceStore.AllowanceStore.use((allowance) => allowance.status)
      const local = yield* status.pipe(Effect.provide(storeAt(root)))
      assert.isUndefined(local.limit)
      assert.strictEqual(local.used, 0)
      const shared = yield* status.pipe(Effect.provide(storeAt(main)))
      assert.strictEqual(shared.available, 40)
    })
  )

  it.effect("records reported usage and counts zero-token requests", () =>
    Effect.gen(function* () {
      const allowance = yield* AllowanceStore.AllowanceStore
      yield* allowance.set(undefined, AllowanceLimit.make(3000))
      yield* allowance.record(used(0))
      const free = yield* allowance.status
      assert.deepEqual(free.spend, used(0))
      assert.strictEqual(free.available, 3000)
      yield* allowance.record(used(500, 0.002))
      const balance = yield* allowance.status
      assert.deepEqual([balance.used, balance.available], [500, 2500])
      const mine = yield* allowance.sessionSpend
      const theirs = yield* AllowanceStore.AllowanceStore.use((other) => other.sessionSpend).pipe(
        Effect.provide(Layer.fresh(AllowanceStore.layer)),
        Effect.provideService(TraitsSession.TraitsSession, { id: "other", inherited: false })
      )
      assert.deepEqual(mine, DecisionSpend.add(used(0), used(500, 0.002)))
      assert.deepEqual(theirs, DecisionSpend.empty)
    }).pipe(Effect.provide(store))
  )

  it.effect("rejects writes when the expected limit is missing or stale", () =>
    Effect.gen(function* () {
      const allowance = yield* AllowanceStore.AllowanceStore
      const missing = yield* Effect.flip(allowance.set(AllowanceLimit.make(100), AllowanceLimit.make(200)))
      assert.instanceOf(missing, AllowanceStore.AllowanceChangedError)
      yield* allowance.set(undefined, AllowanceLimit.make(100))
      const staleInitial = yield* Effect.flip(allowance.set(undefined, AllowanceLimit.make(500)))
      assert.instanceOf(staleInitial, AllowanceStore.AllowanceChangedError)
      yield* allowance.set(AllowanceLimit.make(100), AllowanceLimit.make(50))
      const staleRaise = yield* Effect.flip(allowance.set(AllowanceLimit.make(100), AllowanceLimit.make(200)))
      assert.instanceOf(staleRaise, AllowanceStore.AllowanceChangedError)
      const saved = yield* allowance.status
      assert.strictEqual(saved.limit, 50)
    }).pipe(Effect.provide(store))
  )

  it.effect("records overshoot and blocks new requests until the limit is raised", () =>
    Effect.gen(function* () {
      const allowance = yield* AllowanceStore.AllowanceStore
      yield* allowance.set(undefined, AllowanceLimit.make(100))
      yield* allowance.record(used(150))
      const exhausted = yield* Effect.flip(allowance.assertAvailable)
      assert.deepInclude(exhausted, { _tag: "AllowanceError", reason: AllowanceErrorReason.cases.Exhausted.make({}) })
      const balance = yield* allowance.status
      assert.deepEqual([balance.used, balance.available], [150, 0])
      yield* allowance.set(AllowanceLimit.make(100), AllowanceLimit.make(200))
      yield* allowance.assertAvailable
      const raised = yield* allowance.status
      assert.deepEqual([raised.limit, raised.available], [200, 50])
    }).pipe(Effect.provide(store))
  )

  it.effect("counts only the last seven days and prunes expired usage when the database reopens", () =>
    Effect.gen(function* () {
      const allowance = yield* AllowanceStore.AllowanceStore
      yield* allowance.set(undefined, AllowanceLimit.make(100))
      yield* allowance.record(used(100))
      const { root } = yield* GitRoot
      yield* TestClock.adjust(AllowanceWindow - 1)
      yield* Database.openAt(root).pipe(Effect.scoped)
      const within = yield* Effect.flip(allowance.assertAvailable)
      assert.deepInclude(within, { _tag: "AllowanceError", reason: AllowanceErrorReason.cases.Exhausted.make({}) })
      yield* TestClock.adjust(1)
      const after = yield* allowance.status
      assert.deepEqual([after.used, after.available], [0, 100])
      const beforeReopen = yield* allowance.sessionSpend
      assert.strictEqual(beforeReopen.requests, 1)
      yield* Database.openAt(root).pipe(Effect.scoped)
      const forgotten = yield* allowance.sessionSpend
      assert.strictEqual(forgotten.requests, 0)
    }).pipe(Effect.provide(store))
  )
})
