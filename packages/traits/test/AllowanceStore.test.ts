import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Effect, FileSystem, Layer, Queue, Stream } from "effect"
import { TestClock } from "effect/testing"

import * as DecisionSpend from "../Allowance/DecisionSpend.ts"
import { AllowanceErrorReason, AllowanceWindow } from "../Allowance/index.ts"
import * as AllowanceStore from "../AllowanceStore/index.ts"
import * as Database from "../Database/index.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import { TokenCount, Money } from "../schema/index.ts"
import { T } from "../Tables/index.ts"
import * as TraitsSession from "../TraitsSession.ts"
import * as TempAllowance from "./TempAllowance.ts"
import * as TestDatabase from "./TestDatabase.ts"

const used = (cost: Money.Usd, inputTokens = TokenCount.make(1)) =>
  DecisionSpend.DecisionSpend.make({
    requests: 1,
    tokens: { input: inputTokens },
    cost
  })

const session = AllowanceStore.layer.pipe(Layer.provide(TraitsSession.layer))
const store = session.pipe(Layer.provideMerge(TempAllowance.database))

const storeAt = (root: string, main?: string) =>
  session.pipe(Layer.provide(Layer.succeed(GitRoot, { root, main })), Layer.provide(TestDatabase.layerAt(root)))

layer(NodeServices.layer)("checkout allowance", (it) => {
  it.effect("returns zero weekly and session spend before the first request", () =>
    Effect.gen(function* () {
      const allowance = yield* AllowanceStore.AllowanceStore
      const weekly = yield* allowance.status
      const session = yield* allowance.sessionSpend
      const empty = DecisionSpend.DecisionSpend.make({})
      assert.deepEqual(weekly.spend, empty)
      assert.deepEqual(session, empty)
    }).pipe(Effect.provide(store))
  )

  it.effect("decodes weekly and session totals at nanodollar precision", () =>
    Effect.gen(function* () {
      const allowance = yield* AllowanceStore.AllowanceStore
      yield* allowance.record(used(Money.Usd.make(0.000000001)))
      yield* allowance.record(DecisionSpend.DecisionSpend.make({ requests: 1, unpricedRequests: 1 }))
      const weekly = yield* allowance.status
      const session = yield* allowance.sessionSpend
      const expected = DecisionSpend.DecisionSpend.make({
        requests: 2,
        tokens: { input: TokenCount.make(1) },
        cost: Money.Usd.make(0.000000001),
        unpricedRequests: 1
      })
      assert.deepEqual(weekly.spend, expected)
      assert.deepEqual(session, expected)
    }).pipe(Effect.provide(store))
  )

  it.effect("reports malformed usage as a database failure for weekly and session spend", () =>
    Effect.gen(function* () {
      const allowance = yield* AllowanceStore.AllowanceStore
      const db = yield* Database.Database
      yield* allowance.record(used(Money.Usd.make(1)))
      for (const values of [
        { input: -1 },
        { input: 0, output: -1 },
        { output: 0, cost: -1 },
        { cost: Number.MAX_SAFE_INTEGER - 1 },
        { cost: 0, unpriced: -1 }
      ]) {
        yield* db.update(T.usage).set(values)
        const weekly = yield* Effect.flip(allowance.status)
        const session = yield* Effect.flip(allowance.sessionSpend)
        assert.strictEqual(weekly.reason._tag, "InvalidData")
        assert.strictEqual(session.reason._tag, "InvalidData")
      }
    }).pipe(Effect.provide(store))
  )

  it.effect("uses the main checkout's allowance from a linked worktree", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const main = yield* fs.makeTempDirectoryScoped()
      const root = yield* fs.makeTempDirectoryScoped()
      yield* Effect.gen(function* () {
        const allowance = yield* AllowanceStore.AllowanceStore
        yield* allowance.set(undefined, Money.Usd.make(100))
        yield* allowance.record(used(Money.Usd.make(60)))
      }).pipe(Effect.provide(storeAt(root, main)))
      const status = AllowanceStore.AllowanceStore.use((allowance) => allowance.status)
      const local = yield* status.pipe(Effect.provide(storeAt(root)))
      assert.isUndefined(local.limit)
      assert.strictEqual(local.spend.cost, 0)
      const shared = yield* status.pipe(Effect.provide(storeAt(main)))
      assert.strictEqual(shared.available, 40)
    })
  )

  it.effect("shares a pause across worktrees and rejects stale pause requests after funding", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const main = yield* fs.makeTempDirectoryScoped()
      const root = yield* fs.makeTempDirectoryScoped()
      yield* AllowanceStore.AllowanceStore.use((store) => store.pause(undefined)).pipe(
        Effect.provide(storeAt(root, main))
      )
      const status = AllowanceStore.AllowanceStore.use((store) => store.status)
      const paused = yield* status.pipe(Effect.provide(storeAt(main)))
      assert.isTrue(paused.paused)
      assert.isUndefined(paused.limit)
      yield* AllowanceStore.AllowanceStore.use((store) => store.set(undefined, Money.Usd.make(100))).pipe(
        Effect.provide(storeAt(main))
      )
      const stale = yield* AllowanceStore.AllowanceStore.use((store) => store.pause(undefined)).pipe(
        Effect.provide(storeAt(root, main)),
        Effect.flip
      )
      assert.instanceOf(stale, AllowanceStore.AllowanceChangedError)
      const resumed = yield* status.pipe(Effect.provide(storeAt(root, main)))
      assert.isFalse(resumed.paused)
      assert.strictEqual(resumed.limit, 100)
    })
  )

  it.effect("preserves the limit and usage on resume and rejects a stale resume", () =>
    Effect.gen(function* () {
      const allowance = yield* AllowanceStore.AllowanceStore
      const initial = Money.Usd.make(100)
      yield* allowance.set(undefined, initial)
      yield* allowance.record(used(Money.Usd.make(60)))
      yield* allowance.pause(initial)
      yield* allowance.set(initial, Money.Unlimited)
      yield* allowance.pause(Money.Unlimited)
      const stale = yield* Effect.flip(allowance.resume(initial))
      assert.instanceOf(stale, AllowanceStore.AllowanceChangedError)
      const paused = yield* allowance.status
      assert.isTrue(paused.paused)
      yield* allowance.resume(Money.Unlimited)
      const resumed = yield* allowance.status
      assert.deepEqual(resumed, { ...paused, paused: false })
      assert.strictEqual(resumed.limit, -1)
      assert.strictEqual(resumed.spend.cost, 60)
    }).pipe(Effect.provide(store))
  )

  it.effect("distinguishes a zero budget from unset, paused and unlimited", () =>
    Effect.gen(function* () {
      const allowance = yield* AllowanceStore.AllowanceStore
      const zero = Money.Usd.make(0)
      yield* allowance.set(undefined, zero)
      const balance = yield* allowance.status
      assert.strictEqual(balance.limit, 0)
      assert.strictEqual(balance.available, 0)
      assert.isFalse(balance.paused)
      const blocked = yield* Effect.flip(allowance.assertAvailable)
      assert.strictEqual(blocked.reason._tag, "Exhausted")
      const stale = yield* Effect.flip(allowance.set(undefined, Money.Unlimited))
      assert.instanceOf(stale, AllowanceStore.AllowanceChangedError)
      yield* allowance.set(zero, Money.Unlimited)
      yield* allowance.assertAvailable
    }).pipe(Effect.provide(store))
  )

  it.effect("tracks usage while unlimited and applies it when a finite limit returns", () =>
    Effect.gen(function* () {
      const allowance = yield* AllowanceStore.AllowanceStore
      yield* allowance.set(undefined, Money.Unlimited)
      yield* allowance.record(used(Money.Usd.make(500)))
      yield* allowance.assertAvailable
      const balance = yield* allowance.status
      assert.deepEqual([balance.limit, balance.available, balance.spend.cost], [-1, -1, 500])
      yield* allowance.set(balance.limit, Money.Usd.make(100))
      const exhausted = yield* Effect.flip(allowance.assertAvailable)
      assert.strictEqual(exhausted.reason._tag, "Exhausted")
    }).pipe(Effect.provide(store))
  )

  it.effect("applies reported prices independently of token counts", () =>
    Effect.gen(function* () {
      const allowance = yield* AllowanceStore.AllowanceStore
      yield* allowance.set(undefined, Money.Usd.make(0.003))
      yield* allowance.record(used(Money.Usd.make(0)))
      const free = yield* allowance.status
      assert.deepEqual(free.spend, used(Money.Usd.make(0)))
      assert.strictEqual(free.available, 0.003)
      yield* allowance.record(used(Money.Usd.make(0.002), TokenCount.make(500)))
      const balance = yield* allowance.status
      assert.deepEqual([balance.spend.cost, balance.available], [0.002, 0.001])
      const mine = yield* allowance.sessionSpend
      const theirs = yield* AllowanceStore.AllowanceStore.use((other) => other.sessionSpend).pipe(
        Effect.provide(Layer.fresh(AllowanceStore.layer)),
        Effect.provideService(TraitsSession.TraitsSession, { id: "other", inherited: false })
      )
      const expected = yield* DecisionSpend.add(
        used(Money.Usd.make(0)),
        used(Money.Usd.make(0.002), TokenCount.make(500))
      )
      assert.deepEqual(mine, expected)
      assert.deepEqual(theirs, DecisionSpend.DecisionSpend.make({}))
    }).pipe(Effect.provide(store))
  )

  it.effect("subtracts exact USD charges even when requests use identical token counts", () =>
    Effect.gen(function* () {
      const allowance = yield* AllowanceStore.AllowanceStore
      yield* allowance.set(undefined, Money.Usd.make(0.300000001))
      yield* allowance.record(used(Money.Usd.make(0.1)))
      yield* allowance.record(used(Money.Usd.make(0.2)))
      const balance = yield* allowance.status
      assert.strictEqual(balance.spend.cost, 0.3)
      assert.strictEqual(balance.available, 0.000000001)
      yield* allowance.record(used(Money.Usd.make(0.000000001)))
      const exhausted = yield* Effect.flip(allowance.assertAvailable)
      assert.strictEqual(exhausted.reason._tag, "Exhausted")
    }).pipe(Effect.provide(store))
  )

  it.effect("blocks finite spending while a price is missing and recovers at expiry", () =>
    Effect.gen(function* () {
      const allowance = yield* AllowanceStore.AllowanceStore
      const limit = Money.Usd.make(1)
      yield* allowance.set(undefined, limit)
      yield* allowance.record({ ...used(Money.Usd.make(0)), unpricedRequests: 1 })
      const blocked = yield* Effect.flip(allowance.assertAvailable)
      assert.strictEqual(blocked.reason._tag, "Unpriced")
      yield* allowance.set(limit, Money.Unlimited)
      yield* allowance.assertAvailable
      yield* allowance.set(Money.Unlimited, limit)
      yield* TestClock.adjust(AllowanceWindow)
      yield* allowance.assertAvailable
      const balance = yield* allowance.status
      assert.strictEqual(balance.available, limit)
    }).pipe(Effect.provide(store))
  )

  it.effect("acknowledges only the unpriced requests shown without changing history or funding", () =>
    Effect.gen(function* () {
      const allowance = yield* AllowanceStore.AllowanceStore
      const other = yield* AllowanceStore.AllowanceStore.pipe(Effect.provide(Layer.fresh(session)))
      const missing = { ...used(Money.Usd.make(0)), unpricedRequests: 1 }
      yield* allowance.set(undefined, Money.Usd.make(1))
      yield* allowance.record(used(Money.Usd.make(0.25)))
      yield* allowance.record(missing)
      const first = yield* allowance.pendingUnpriced
      yield* other.record(missing)
      const initial = yield* first.clear
      assert.strictEqual(initial, 1)
      const partial = yield* other.status
      assert.isTrue(partial.blockedByPrice)
      const pending = yield* other.pendingUnpriced
      assert.strictEqual(pending.count, 1)
      const remaining = yield* pending.clear
      assert.strictEqual(remaining, 1)
      const balance = yield* allowance.status
      assert.strictEqual(balance.spend.unpricedRequests, 2)
      assert.strictEqual(balance.available, 0.75)
      assert.strictEqual(balance.unpriced, "block")
      assert.include(balance.warning ?? "", "Actual charges may exceed")
      yield* allowance.assertAvailable
      yield* allowance.record(missing)
      const blocked = yield* other.status
      assert.isTrue(blocked.blockedByPrice)
      yield* allowance.record(used(Money.Usd.make(0.75)))
      yield* allowance.pause(balance.limit)
      const latest = yield* allowance.pendingUnpriced
      yield* latest.clear
      const exhausted = yield* other.status
      assert.isTrue(exhausted.paused)
      assert.isFalse(exhausted.blockedByPrice)
      assert.strictEqual(exhausted.available, 0)
      const empty = yield* other.pendingUnpriced
      assert.strictEqual(empty.count, 0)
    }).pipe(Effect.provide(store))
  )

  it.effect("rejects stale policy changes after a pause with or without a funded limit", () =>
    Effect.gen(function* () {
      const allowance = yield* AllowanceStore.AllowanceStore
      for (const limit of [undefined, Money.Usd.make(1)]) {
        if (limit !== undefined) yield* allowance.set(undefined, limit)
        const before = yield* allowance.status
        yield* allowance.pause(limit)
        const stale = yield* Effect.flip(allowance.configure({ expected: before, unpriced: "warn" }))
        assert.instanceOf(stale, AllowanceStore.AllowanceChangedError)
        const after = yield* allowance.status
        assert.isTrue(after.paused)
        assert.strictEqual(after.unpriced, before.unpriced)
      }
    }).pipe(Effect.provide(store))
  )

  it.effect("warns across worktrees without bypassing known costs, zero limits or explicit pauses", () =>
    Effect.gen(function* () {
      const allowance = yield* AllowanceStore.AllowanceStore
      const limit = Money.Usd.make(1)
      yield* allowance.set(undefined, limit)
      yield* allowance.record({ ...used(Money.Usd.make(0)), unpricedRequests: 1 })
      yield* allowance.record(used(Money.Usd.make(0.25)))
      const blocked = yield* allowance.status
      assert.strictEqual(blocked.unpriced, "block")
      assert.isTrue(blocked.blockedByPrice)
      yield* allowance.configure({ expected: blocked, unpriced: "warn" })
      const other = yield* AllowanceStore.AllowanceStore.pipe(Effect.provide(Layer.fresh(session)))
      const balance = yield* other.status
      assert.strictEqual(balance.available, 0.75)
      assert.include(balance.warning ?? "", "Actual charges may exceed")
      yield* other.assertAvailable
      const stale = yield* Effect.flip(allowance.configure({ expected: blocked, unpriced: "block" }))
      assert.instanceOf(stale, AllowanceStore.AllowanceChangedError)
      yield* allowance.record(used(Money.Usd.make(0.75)))
      const exhausted = yield* Effect.flip(other.assertAvailable)
      assert.strictEqual(exhausted.reason._tag, "Exhausted")
      yield* allowance.set(limit, Money.Usd.make(0))
      const zero = yield* allowance.status
      assert.strictEqual(zero.unpriced, "warn")
      assert.strictEqual(zero.available, 0)
      yield* allowance.pause(zero.limit)
      const paused = yield* allowance.status
      yield* allowance.configure({ expected: paused, unpriced: "block" })
      const restored = yield* allowance.status
      assert.isTrue(restored.paused)
      assert.isTrue(restored.blockedByPrice)
      assert.strictEqual(restored.limit, 0)
      assert.isUndefined(restored.warning)
    }).pipe(Effect.provide(store))
  )

  for (const first of ["priced", "unpriced"] as const) {
    it.effect(`waits for both spending and missing prices to expire when the ${first} request expires first`, () =>
      Effect.gen(function* () {
        const allowance = yield* AllowanceStore.AllowanceStore
        yield* allowance.set(undefined, Money.Usd.make(1))
        const priced = used(Money.Usd.make(1))
        const unpriced = { ...used(Money.Usd.make(0)), unpricedRequests: 1 }
        yield* allowance.record(first === "priced" ? priced : unpriced)
        yield* TestClock.adjust(1000)
        yield* allowance.record(first === "priced" ? unpriced : priced)
        const events = yield* Queue.unbounded<void>()
        yield* allowance.changes.pipe(
          Stream.runForEach(() => Queue.offer(events, undefined)),
          Effect.forkScoped
        )
        yield* Queue.take(events)
        yield* TestClock.adjust(AllowanceWindow - 1000)
        const early = yield* Queue.clear(events)
        assert.isEmpty(early)
        const balance = yield* allowance.status
        assert.strictEqual(balance.available, 0)
        assert.strictEqual(balance.blockedByPrice, first === "priced")
        yield* TestClock.adjust(1000)
        yield* Queue.take(events)
        yield* allowance.assertAvailable
      }).pipe(Effect.provide(store))
    )
  }

  it.effect("warn mode wakes when known spend expires even if newer prices are missing", () =>
    Effect.gen(function* () {
      const allowance = yield* AllowanceStore.AllowanceStore
      const initial = yield* allowance.status
      yield* allowance.configure({ expected: initial, unpriced: "warn", limit: Money.Usd.make(1) })
      yield* allowance.record(used(Money.Usd.make(1)))
      yield* TestClock.adjust(1000)
      yield* allowance.record({ ...used(Money.Usd.make(0)), unpricedRequests: 1 })
      const events = yield* Queue.unbounded<void>()
      yield* allowance.changes.pipe(
        Stream.runForEach(() => Queue.offer(events, undefined)),
        Effect.forkScoped
      )
      yield* Queue.take(events)
      yield* TestClock.adjust(AllowanceWindow - 1000)
      yield* Queue.take(events)
      const balance = yield* allowance.status
      assert.strictEqual(balance.available, 1)
      assert.isDefined(balance.warning)
    }).pipe(Effect.provide(store))
  )

  it.effect("rejects writes when the expected limit is missing or stale", () =>
    Effect.gen(function* () {
      const allowance = yield* AllowanceStore.AllowanceStore
      const missing = yield* Effect.flip(allowance.set(Money.Usd.make(100), Money.Usd.make(200)))
      assert.instanceOf(missing, AllowanceStore.AllowanceChangedError)
      yield* allowance.set(undefined, Money.Usd.make(100))
      const staleInitial = yield* Effect.flip(allowance.set(undefined, Money.Usd.make(500)))
      assert.instanceOf(staleInitial, AllowanceStore.AllowanceChangedError)
      yield* allowance.set(Money.Usd.make(100), Money.Usd.make(50))
      const staleRaise = yield* Effect.flip(allowance.set(Money.Usd.make(100), Money.Usd.make(200)))
      assert.instanceOf(staleRaise, AllowanceStore.AllowanceChangedError)
      const saved = yield* allowance.status
      assert.strictEqual(saved.limit, 50)
    }).pipe(Effect.provide(store))
  )

  it.effect("records overshoot and blocks new requests until the limit is raised", () =>
    Effect.gen(function* () {
      const allowance = yield* AllowanceStore.AllowanceStore
      yield* allowance.set(undefined, Money.Usd.make(100))
      yield* allowance.record(used(Money.Usd.make(150)))
      const exhausted = yield* Effect.flip(allowance.assertAvailable)
      assert.deepInclude(exhausted, { _tag: "AllowanceError", reason: AllowanceErrorReason.cases.Exhausted.make({}) })
      const balance = yield* allowance.status
      assert.deepEqual([balance.spend.cost, balance.available], [150, 0])
      yield* allowance.set(Money.Usd.make(100), Money.Usd.make(200))
      yield* allowance.assertAvailable
      const raised = yield* allowance.status
      assert.deepEqual([raised.limit, raised.available], [200, 50])
    }).pipe(Effect.provide(store))
  )

  it.effect("wakes at the first expiry that restores funds after an overshoot without any writes", () =>
    Effect.gen(function* () {
      const allowance = yield* AllowanceStore.AllowanceStore
      yield* allowance.set(undefined, Money.Usd.make(100))
      yield* allowance.record(used(Money.Usd.make(10)))
      yield* TestClock.adjust(1000)
      yield* allowance.record(used(Money.Usd.make(80)))
      yield* TestClock.adjust(1000)
      yield* allowance.record(used(Money.Usd.make(40)))
      const events = yield* Queue.unbounded<void>()
      yield* allowance.changes.pipe(
        Stream.runForEach(() => Queue.offer(events, undefined)),
        Effect.forkScoped
      )
      yield* Queue.take(events)
      yield* TestClock.adjust(AllowanceWindow - 1001)
      const early = yield* Queue.clear(events)
      assert.isEmpty(early)
      yield* TestClock.adjust(1)
      yield* Queue.take(events)
      const balance = yield* allowance.status
      assert.strictEqual(balance.available, 60)
    }).pipe(Effect.provide(store))
  )

  it.effect("still schedules replenishment when the filesystem cannot watch the shared store", () =>
    Effect.gen(function* () {
      const allowance = yield* AllowanceStore.AllowanceStore
      yield* allowance.set(undefined, Money.Usd.make(100))
      yield* allowance.record(used(Money.Usd.make(100)))
      const events = yield* Queue.unbounded<void>()
      yield* allowance.changes.pipe(
        Stream.runForEach(() => Queue.offer(events, undefined)),
        Effect.forkScoped
      )
      yield* Queue.take(events)
      yield* TestClock.adjust(AllowanceWindow)
      yield* Queue.take(events)
      yield* allowance.assertAvailable
    }).pipe(
      Effect.provide(store),
      Effect.updateService(FileSystem.FileSystem, (fs) => ({ ...fs, watch: () => Stream.empty }))
    )
  )

  it.effect("counts only the last seven days and prunes expired usage when the database reopens", () =>
    Effect.gen(function* () {
      const allowance = yield* AllowanceStore.AllowanceStore
      yield* allowance.set(undefined, Money.Usd.make(100))
      yield* allowance.record(used(Money.Usd.make(100)))
      const { root } = yield* GitRoot
      yield* TestClock.adjust(AllowanceWindow - 1)
      yield* Database.openAt(root).pipe(Effect.scoped)
      const within = yield* Effect.flip(allowance.assertAvailable)
      assert.deepInclude(within, { _tag: "AllowanceError", reason: AllowanceErrorReason.cases.Exhausted.make({}) })
      yield* TestClock.adjust(1)
      const after = yield* allowance.status
      assert.deepEqual([after.spend.cost, after.available], [0, 100])
      const beforeReopen = yield* allowance.sessionSpend
      assert.strictEqual(beforeReopen.requests, 1)
      yield* Database.openAt(root).pipe(Effect.scoped)
      const forgotten = yield* allowance.sessionSpend
      assert.strictEqual(forgotten.requests, 0)
    }).pipe(Effect.provide(store))
  )
})
