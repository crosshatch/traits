import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Arbitrary, Array, Effect, FileSystem, Layer, PlatformError, Queue, Schema as S, Stream } from "effect"
import { TestClock } from "effect/testing"

import {
  AllowanceChangedError,
  AllowanceErrorReason,
  AllowanceStore,
  AllowanceWindow,
  DecisionSpend,
  watchChanges
} from "../Allowance/index.ts"
import { Database } from "../Database/index.ts"
import { GitRoot } from "../Git/GitRoot.ts"
import { LocalDatabase } from "../Local/index.ts"
import { TokenCount, Money } from "../schema/index.ts"
import { T } from "../Tables/index.ts"
import * as TraitsSession from "../TraitsSession.ts"
import * as TempAllowance from "./TempAllowance.ts"

const used = (cost: Money.Usd, inputTokens = TokenCount.make(1)) =>
  DecisionSpend.DecisionSpend.make({
    requests: 1,
    tokens: { input: inputTokens },
    cost
  })

const store = TraitsSession.layer.pipe(Layer.provideMerge(TempAllowance.database))

const storeAt = (root: string, main?: string) =>
  TraitsSession.layer.pipe(
    Layer.provideMerge(LocalDatabase.layerFromGitRoot),
    Layer.provide(Layer.succeed(GitRoot, { root, main }))
  )

layer(NodeServices.layer)("checkout allowance", (it) => {
  it.effect.prop(
    "matches a rolling ledger across charges, missing prices, acknowledgments and expiry",
    [
      Arbitrary.array(Arbitrary.schema(S.Literals(["charge", "missing", "clear", "day", "week"])), {
        minLength: 2,
        maxLength: 20
      })
    ],
    ([actions]) =>
      Effect.gen(function* () {
        yield* AllowanceStore.set(undefined, Money.Usd.make(5))
        let day = 0
        const ledger: Array<{ readonly day: number; readonly cost: number }> = []
        let acknowledged = 0
        for (const action of actions) {
          if (action === "day" || action === "week") {
            const days = action === "day" ? 1 : 7
            day += days
            yield* TestClock.adjust(days * 86_400_000)
          } else if (action === "clear") {
            const snapshot = yield* AllowanceStore.pendingUnpriced
            yield* snapshot.clear
            acknowledged = ledger.length
          } else {
            const cost = action === "charge" ? 1 : 0
            ledger.push({ day, cost })
            yield* AllowanceStore.record({ ...used(Money.Usd.make(cost)), unpricedRequests: 1 - cost })
          }
          const cutoff = day - 7
          const current = Array.filter(ledger, (row) => row.day > cutoff)
          const spent = Array.reduce(current, 0, (sum, row) => sum + row.cost)
          const pending = Array.some(Array.drop(ledger, acknowledged), (row) => row.day > cutoff && row.cost === 0)
          const balance = yield* AllowanceStore.status
          assert.strictEqual(balance.spend.requests, current.length)
          assert.strictEqual(balance.spend.cost, spent)
          assert.strictEqual(balance.available, pending ? 0 : Math.max(0, 5 - spent))
        }
      }).pipe(Effect.provide(store)),
    { arbitrary: { runs: 30, concurrency: 1 } }
  )

  it.effect("returns zero weekly and session spend before the first request", () =>
    Effect.gen(function* () {
      const weekly = yield* AllowanceStore.status
      const session = yield* AllowanceStore.sessionSpend
      const empty = DecisionSpend.DecisionSpend.make({})
      assert.deepEqual(weekly.spend, empty)
      assert.deepEqual(session, empty)
    }).pipe(Effect.provide(store))
  )

  it.effect("decodes weekly and session totals at nanodollar precision", () =>
    Effect.gen(function* () {
      yield* AllowanceStore.record(used(Money.Usd.make(0.000000001)))
      yield* AllowanceStore.record(DecisionSpend.DecisionSpend.make({ requests: 1, unpricedRequests: 1 }))
      const weekly = yield* AllowanceStore.status
      const session = yield* AllowanceStore.sessionSpend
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
      const db = yield* Database
      yield* AllowanceStore.record(used(Money.Usd.make(1)))
      for (const values of [
        { input: -1 },
        { input: 0, output: -1 },
        { output: 0, cost: -1 },
        { cost: Number.MAX_SAFE_INTEGER - 1 },
        { cost: 0, unpriced: -1 }
      ]) {
        yield* db.update(T.usage).set(values)
        const weekly = yield* Effect.flip(AllowanceStore.status)
        const session = yield* Effect.flip(AllowanceStore.sessionSpend)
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
        yield* AllowanceStore.set(undefined, Money.Usd.make(100))
        yield* AllowanceStore.record(used(Money.Usd.make(60)))
      }).pipe(Effect.provide(storeAt(root, main)))
      const local = yield* AllowanceStore.status.pipe(Effect.provide(storeAt(root)))
      assert.isUndefined(local.limit)
      assert.strictEqual(local.spend.cost, 0)
      const shared = yield* AllowanceStore.status.pipe(Effect.provide(storeAt(main)))
      assert.strictEqual(shared.available, 40)
    })
  )

  it.effect("shares a pause across worktrees and rejects stale pause requests after funding", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const main = yield* fs.makeTempDirectoryScoped()
      const root = yield* fs.makeTempDirectoryScoped()
      yield* AllowanceStore.pause(undefined).pipe(Effect.provide(storeAt(root, main)))
      const paused = yield* AllowanceStore.status.pipe(Effect.provide(storeAt(main)))
      assert.isTrue(paused.paused)
      assert.isUndefined(paused.limit)
      yield* AllowanceStore.set(undefined, Money.Usd.make(100)).pipe(Effect.provide(storeAt(main)))
      const stale = yield* AllowanceStore.pause(undefined).pipe(Effect.provide(storeAt(root, main)), Effect.flip)
      assert.instanceOf(stale, AllowanceChangedError)
      const resumed = yield* AllowanceStore.status.pipe(Effect.provide(storeAt(root, main)))
      assert.isFalse(resumed.paused)
      assert.strictEqual(resumed.limit, 100)
    })
  )

  it.effect("preserves the limit and usage on resume and rejects a stale resume", () =>
    Effect.gen(function* () {
      const initial = Money.Usd.make(100)
      yield* AllowanceStore.set(undefined, initial)
      yield* AllowanceStore.record(used(Money.Usd.make(60)))
      yield* AllowanceStore.pause(initial)
      yield* AllowanceStore.set(initial, Money.Unlimited)
      yield* AllowanceStore.pause(Money.Unlimited)
      const stale = yield* Effect.flip(AllowanceStore.resume(initial))
      assert.instanceOf(stale, AllowanceChangedError)
      const paused = yield* AllowanceStore.status
      assert.isTrue(paused.paused)
      yield* AllowanceStore.resume(Money.Unlimited)
      const resumed = yield* AllowanceStore.status
      assert.deepEqual(resumed, { ...paused, paused: false })
      assert.strictEqual(resumed.limit, -1)
      assert.strictEqual(resumed.spend.cost, 60)
    }).pipe(Effect.provide(store))
  )

  it.effect("distinguishes a zero budget from unset, paused and unlimited", () =>
    Effect.gen(function* () {
      const zero = Money.Usd.make(0)
      yield* AllowanceStore.set(undefined, zero)
      const balance = yield* AllowanceStore.status
      assert.strictEqual(balance.limit, 0)
      assert.strictEqual(balance.available, 0)
      assert.isFalse(balance.paused)
      const blocked = yield* Effect.flip(AllowanceStore.assertAvailable)
      assert.strictEqual(blocked.reason._tag, "Exhausted")
      const stale = yield* Effect.flip(AllowanceStore.set(undefined, Money.Unlimited))
      assert.instanceOf(stale, AllowanceChangedError)
      yield* AllowanceStore.set(zero, Money.Unlimited)
      yield* AllowanceStore.assertAvailable
    }).pipe(Effect.provide(store))
  )

  it.effect("tracks usage while unlimited and applies it when a finite limit returns", () =>
    Effect.gen(function* () {
      yield* AllowanceStore.set(undefined, Money.Unlimited)
      yield* AllowanceStore.record(used(Money.Usd.make(500)))
      yield* AllowanceStore.assertAvailable
      const balance = yield* AllowanceStore.status
      assert.deepEqual([balance.limit, balance.available, balance.spend.cost], [-1, -1, 500])
      yield* AllowanceStore.set(balance.limit, Money.Usd.make(100))
      const exhausted = yield* Effect.flip(AllowanceStore.assertAvailable)
      assert.strictEqual(exhausted.reason._tag, "Exhausted")
    }).pipe(Effect.provide(store))
  )

  it.effect("applies reported prices independently of token counts", () =>
    Effect.gen(function* () {
      yield* AllowanceStore.set(undefined, Money.Usd.make(0.003))
      yield* AllowanceStore.record(used(Money.Usd.make(0)))
      const free = yield* AllowanceStore.status
      assert.deepEqual(free.spend, used(Money.Usd.make(0)))
      assert.strictEqual(free.available, 0.003)
      yield* AllowanceStore.record(used(Money.Usd.make(0.002), TokenCount.make(500)))
      const balance = yield* AllowanceStore.status
      assert.deepEqual([balance.spend.cost, balance.available], [0.002, 0.001])
      const mine = yield* AllowanceStore.sessionSpend
      const theirs = yield* AllowanceStore.sessionSpend.pipe(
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
      yield* AllowanceStore.set(undefined, Money.Usd.make(0.300000001))
      yield* AllowanceStore.record(used(Money.Usd.make(0.1)))
      yield* AllowanceStore.record(used(Money.Usd.make(0.2)))
      const balance = yield* AllowanceStore.status
      assert.strictEqual(balance.spend.cost, 0.3)
      assert.strictEqual(balance.available, 0.000000001)
      yield* AllowanceStore.record(used(Money.Usd.make(0.000000001)))
      const exhausted = yield* Effect.flip(AllowanceStore.assertAvailable)
      assert.strictEqual(exhausted.reason._tag, "Exhausted")
    }).pipe(Effect.provide(store))
  )

  it.effect("blocks finite spending while a price is missing and recovers at expiry", () =>
    Effect.gen(function* () {
      const limit = Money.Usd.make(1)
      yield* AllowanceStore.set(undefined, limit)
      yield* AllowanceStore.record({ ...used(Money.Usd.make(0)), unpricedRequests: 1 })
      const blocked = yield* Effect.flip(AllowanceStore.assertAvailable)
      assert.strictEqual(blocked.reason._tag, "Unpriced")
      yield* AllowanceStore.set(limit, Money.Unlimited)
      yield* AllowanceStore.assertAvailable
      yield* AllowanceStore.set(Money.Unlimited, limit)
      yield* TestClock.adjust(AllowanceWindow)
      yield* AllowanceStore.assertAvailable
      const balance = yield* AllowanceStore.status
      assert.strictEqual(balance.available, limit)
    }).pipe(Effect.provide(store))
  )

  it.effect("acknowledges only the unpriced requests shown without changing history or funding", () =>
    Effect.gen(function* () {
      const other = yield* TraitsSession.layer.pipe(Layer.fresh, Layer.build)
      const missing = { ...used(Money.Usd.make(0)), unpricedRequests: 1 }
      yield* AllowanceStore.set(undefined, Money.Usd.make(1))
      yield* AllowanceStore.record(used(Money.Usd.make(0.25)))
      yield* AllowanceStore.record(missing)
      const first = yield* AllowanceStore.pendingUnpriced
      yield* AllowanceStore.record(missing).pipe(Effect.provide(other))
      const initial = yield* first.clear
      assert.strictEqual(initial, 1)
      const partial = yield* AllowanceStore.status.pipe(Effect.provide(other))
      assert.isTrue(partial.blockedByPrice)
      const pending = yield* AllowanceStore.pendingUnpriced.pipe(Effect.provide(other))
      assert.strictEqual(pending.count, 1)
      const remaining = yield* pending.clear
      assert.strictEqual(remaining, 1)
      const balance = yield* AllowanceStore.status
      assert.strictEqual(balance.spend.unpricedRequests, 2)
      assert.strictEqual(balance.available, 0.75)
      assert.strictEqual(balance.unpriced, "block")
      assert.include(balance.warning ?? "", "Actual charges may exceed")
      yield* AllowanceStore.assertAvailable
      yield* AllowanceStore.record(missing)
      const blocked = yield* AllowanceStore.status.pipe(Effect.provide(other))
      assert.isTrue(blocked.blockedByPrice)
      yield* AllowanceStore.record(used(Money.Usd.make(0.75)))
      yield* AllowanceStore.pause(balance.limit)
      const latest = yield* AllowanceStore.pendingUnpriced
      yield* latest.clear
      const exhausted = yield* AllowanceStore.status.pipe(Effect.provide(other))
      assert.isTrue(exhausted.paused)
      assert.isFalse(exhausted.blockedByPrice)
      assert.strictEqual(exhausted.available, 0)
      const empty = yield* AllowanceStore.pendingUnpriced.pipe(Effect.provide(other))
      assert.strictEqual(empty.count, 0)
    }).pipe(Effect.provide(store))
  )

  it.effect("rejects stale policy changes after a pause with or without a funded limit", () =>
    Effect.gen(function* () {
      for (const limit of [undefined, Money.Usd.make(1)]) {
        if (limit !== undefined) yield* AllowanceStore.set(undefined, limit)
        const before = yield* AllowanceStore.status
        yield* AllowanceStore.pause(limit)
        const stale = yield* Effect.flip(AllowanceStore.configure({ expected: before, unpriced: "warn" }))
        assert.instanceOf(stale, AllowanceChangedError)
        const after = yield* AllowanceStore.status
        assert.isTrue(after.paused)
        assert.strictEqual(after.unpriced, before.unpriced)
      }
    }).pipe(Effect.provide(store))
  )

  it.effect("warns across worktrees without bypassing known costs, zero limits or explicit pauses", () =>
    Effect.gen(function* () {
      const limit = Money.Usd.make(1)
      yield* AllowanceStore.set(undefined, limit)
      yield* AllowanceStore.record({ ...used(Money.Usd.make(0)), unpricedRequests: 1 })
      yield* AllowanceStore.record(used(Money.Usd.make(0.25)))
      const blocked = yield* AllowanceStore.status
      assert.strictEqual(blocked.unpriced, "block")
      assert.isTrue(blocked.blockedByPrice)
      yield* AllowanceStore.configure({ expected: blocked, unpriced: "warn" })
      const other = yield* TraitsSession.layer.pipe(Layer.fresh, Layer.build)
      const balance = yield* AllowanceStore.status.pipe(Effect.provide(other))
      assert.strictEqual(balance.available, 0.75)
      assert.include(balance.warning ?? "", "Actual charges may exceed")
      yield* AllowanceStore.assertAvailable.pipe(Effect.provide(other))
      const stale = yield* Effect.flip(AllowanceStore.configure({ expected: blocked, unpriced: "block" }))
      assert.instanceOf(stale, AllowanceChangedError)
      yield* AllowanceStore.record(used(Money.Usd.make(0.75)))
      const exhausted = yield* AllowanceStore.assertAvailable.pipe(Effect.provide(other), Effect.flip)
      assert.strictEqual(exhausted.reason._tag, "Exhausted")
      yield* AllowanceStore.set(limit, Money.Usd.make(0))
      const zero = yield* AllowanceStore.status
      assert.strictEqual(zero.unpriced, "warn")
      assert.strictEqual(zero.available, 0)
      yield* AllowanceStore.pause(zero.limit)
      const paused = yield* AllowanceStore.status
      yield* AllowanceStore.configure({ expected: paused, unpriced: "block" })
      const restored = yield* AllowanceStore.status
      assert.isTrue(restored.paused)
      assert.isTrue(restored.blockedByPrice)
      assert.strictEqual(restored.limit, 0)
      assert.isUndefined(restored.warning)
    }).pipe(Effect.provide(store))
  )

  for (const first of ["priced", "unpriced"] as const) {
    it.effect(`signals both expiries when the ${first} request expires first`, () =>
      Effect.gen(function* () {
        yield* AllowanceStore.set(undefined, Money.Usd.make(1))
        const priced = used(Money.Usd.make(1))
        const unpriced = { ...used(Money.Usd.make(0)), unpricedRequests: 1 }
        yield* AllowanceStore.record(first === "priced" ? priced : unpriced)
        yield* TestClock.adjust(1000)
        yield* AllowanceStore.record(first === "priced" ? unpriced : priced)
        const events = yield* watchChanges.pipe(Stream.unwrap, Stream.toQueue({ capacity: "unbounded" }))
        yield* Queue.take(events)
        yield* TestClock.adjust(AllowanceWindow - 1000)
        const changes = yield* Queue.clear(events)
        assert.lengthOf(changes, 1)
        const balance = yield* AllowanceStore.status
        assert.strictEqual(balance.available, 0)
        assert.strictEqual(balance.blockedByPrice, first === "priced")
        yield* TestClock.adjust(1000)
        yield* Queue.take(events)
        yield* AllowanceStore.assertAvailable
      }).pipe(Effect.provide(store))
    )
  }

  it.effect("warn mode wakes when known spend expires even if newer prices are missing", () =>
    Effect.gen(function* () {
      const initial = yield* AllowanceStore.status
      yield* AllowanceStore.configure({ expected: initial, unpriced: "warn", limit: Money.Usd.make(1) })
      yield* AllowanceStore.record(used(Money.Usd.make(1)))
      yield* TestClock.adjust(1000)
      yield* AllowanceStore.record({ ...used(Money.Usd.make(0)), unpricedRequests: 1 })
      const events = yield* watchChanges.pipe(Stream.unwrap, Stream.toQueue({ capacity: "unbounded" }))
      yield* Queue.take(events)
      yield* TestClock.adjust(AllowanceWindow - 1000)
      yield* Queue.take(events)
      const balance = yield* AllowanceStore.status
      assert.strictEqual(balance.available, 1)
      assert.isDefined(balance.warning)
    }).pipe(Effect.provide(store))
  )

  it.effect("rejects writes when the expected limit is missing or stale", () =>
    Effect.gen(function* () {
      const missing = yield* Effect.flip(AllowanceStore.set(Money.Usd.make(100), Money.Usd.make(200)))
      assert.instanceOf(missing, AllowanceChangedError)
      yield* AllowanceStore.set(undefined, Money.Usd.make(100))
      const staleInitial = yield* Effect.flip(AllowanceStore.set(undefined, Money.Usd.make(500)))
      assert.instanceOf(staleInitial, AllowanceChangedError)
      yield* AllowanceStore.set(Money.Usd.make(100), Money.Usd.make(50))
      const staleRaise = yield* Effect.flip(AllowanceStore.set(Money.Usd.make(100), Money.Usd.make(200)))
      assert.instanceOf(staleRaise, AllowanceChangedError)
      const saved = yield* AllowanceStore.status
      assert.strictEqual(saved.limit, 50)
    }).pipe(Effect.provide(store))
  )

  it.effect("records overshoot and blocks new requests until the limit is raised", () =>
    Effect.gen(function* () {
      yield* AllowanceStore.set(undefined, Money.Usd.make(100))
      yield* AllowanceStore.record(used(Money.Usd.make(150)))
      const exhausted = yield* Effect.flip(AllowanceStore.assertAvailable)
      assert.deepInclude(exhausted, { _tag: "AllowanceError", reason: AllowanceErrorReason.cases.Exhausted.make({}) })
      const balance = yield* AllowanceStore.status
      assert.deepEqual([balance.spend.cost, balance.available], [150, 0])
      yield* AllowanceStore.set(Money.Usd.make(100), Money.Usd.make(200))
      yield* AllowanceStore.assertAvailable
      const raised = yield* AllowanceStore.status
      assert.deepEqual([raised.limit, raised.available], [200, 50])
    }).pipe(Effect.provide(store))
  )

  it.effect("signals each expiry after an overshoot until funds return without any writes", () =>
    Effect.gen(function* () {
      yield* AllowanceStore.set(undefined, Money.Usd.make(100))
      yield* AllowanceStore.record(used(Money.Usd.make(10)))
      yield* TestClock.adjust(1000)
      yield* AllowanceStore.record(used(Money.Usd.make(80)))
      yield* TestClock.adjust(1000)
      yield* AllowanceStore.record(used(Money.Usd.make(40)))
      const events = yield* watchChanges.pipe(Stream.unwrap, Stream.toQueue({ capacity: "unbounded" }))
      yield* Queue.take(events)
      yield* TestClock.adjust(AllowanceWindow - 1001)
      const changes = yield* Queue.clear(events)
      assert.lengthOf(changes, 1)
      yield* TestClock.adjust(1)
      yield* Queue.take(events)
      const balance = yield* AllowanceStore.status
      assert.strictEqual(balance.available, 60)
      yield* TestClock.adjust(AllowanceWindow)
      const later = yield* Queue.clear(events)
      assert.isEmpty(later)
    }).pipe(Effect.provide(store))
  )

  for (const mode of ["paused", "zero limit"] as const) {
    it.effect(`skips usage expiries (${mode})`, () =>
      Effect.gen(function* () {
        const limit = Money.Usd.make(mode === "paused" ? 1 : 0)
        yield* AllowanceStore.set(undefined, limit)
        yield* AllowanceStore.record(used(Money.Usd.make(1)))
        if (mode === "paused") yield* AllowanceStore.pause(limit)
        const events = yield* watchChanges.pipe(Stream.unwrap, Stream.toQueue({ capacity: "unbounded" }))
        yield* Queue.take(events)
        yield* TestClock.adjust(AllowanceWindow)
        const later = yield* Queue.clear(events)
        assert.isEmpty(later)
      }).pipe(Effect.provide(store))
    )
  }

  it.effect("checks immediately on readiness and once after a burst of writes", () =>
    Effect.gen(function* () {
      const writes = yield* Queue.unbounded<FileSystem.WatchEvent>()
      const changes = yield* watchChanges.pipe(
        Stream.unwrap,
        Stream.toQueue({ capacity: "unbounded" }),
        Effect.updateService(FileSystem.FileSystem, (fs) => ({
          ...fs,
          watch: (_, options) =>
            Stream.suspend(() => {
              options?.onReady?.()
              return Stream.fromQueue(writes)
            })
        }))
      )
      yield* Queue.take(changes)
      yield* Queue.offer(writes, { _tag: "Update", path: "file" })
      yield* TestClock.adjust(50)
      yield* Queue.offer(writes, { _tag: "Update", path: "file" })
      yield* TestClock.adjust(99)
      const early = yield* Queue.clear(changes)
      assert.isEmpty(early)
      yield* TestClock.adjust(1)
      const afterBurst = yield* Queue.clear(changes)
      assert.lengthOf(afterBurst, 1)
    }).pipe(Effect.provide(store))
  )

  for (const timing of ["before", "after"] as const) {
    it.effect(`still schedules replenishment when watching fails ${timing} readiness`, () =>
      Effect.gen(function* () {
        yield* AllowanceStore.set(undefined, Money.Usd.make(100))
        yield* AllowanceStore.record(used(Money.Usd.make(100)))
        const events = yield* watchChanges.pipe(Stream.unwrap, Stream.toQueue({ capacity: "unbounded" }))
        yield* Queue.take(events)
        yield* TestClock.adjust(AllowanceWindow - 1)
        const early = yield* Queue.clear(events)
        assert.isEmpty(early)
        yield* TestClock.adjust(1)
        yield* Queue.take(events)
        yield* AllowanceStore.assertAvailable
      }).pipe(
        Effect.provide(store),
        Effect.updateService(FileSystem.FileSystem, (fs) => ({
          ...fs,
          watch: (_, options) =>
            Stream.fromEffectDrain(
              Effect.gen(function* () {
                if (timing === "after") {
                  options?.onReady?.()
                  yield* Effect.sleep(10)
                }
                return yield* PlatformError.systemError({
                  _tag: "PermissionDenied",
                  module: "FileSystem",
                  method: "watch"
                })
              })
            )
        }))
      )
    )
  }

  it.effect("counts only the last seven days and prunes expired usage when the database reopens", () =>
    Effect.gen(function* () {
      yield* AllowanceStore.set(undefined, Money.Usd.make(100))
      yield* AllowanceStore.record(used(Money.Usd.make(100)))
      const { root } = yield* GitRoot
      yield* TestClock.adjust(AllowanceWindow - 1)
      yield* Layer.build(LocalDatabase.layerAt(root)).pipe(Effect.scoped)
      const within = yield* Effect.flip(AllowanceStore.assertAvailable)
      assert.deepInclude(within, { _tag: "AllowanceError", reason: AllowanceErrorReason.cases.Exhausted.make({}) })
      yield* TestClock.adjust(1)
      const after = yield* AllowanceStore.status
      assert.deepEqual([after.spend.cost, after.available], [0, 100])
      const beforeReopen = yield* AllowanceStore.sessionSpend
      assert.strictEqual(beforeReopen.requests, 1)
      yield* Layer.build(LocalDatabase.layerAt(root)).pipe(Effect.scoped)
      const forgotten = yield* AllowanceStore.sessionSpend
      assert.strictEqual(forgotten.requests, 0)
    }).pipe(Effect.provide(store))
  )
})
