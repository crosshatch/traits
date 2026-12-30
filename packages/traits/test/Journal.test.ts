import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, layer } from "@effect/vitest"
import * as Array from "effect/Array"
import * as Digest from "effect/crypto/Digest"
import * as DateTime from "effect/DateTime"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import { pipe } from "effect/Function"
import * as HashMap from "effect/HashMap"
import * as Layer from "effect/Layer"
import * as Path from "effect/Path"
import * as S from "effect/Schema"
import * as String from "effect/String"

import { RecordedEvolution } from "../Evolution/index.ts"
import {
  Journal,
  JournalEntry,
  JournalIntegrityError,
  JournalIntegrityErrorReason,
  Lineage
} from "../experimental/Journal/index.ts"
import { GitRoot } from "../Git/index.ts"
import { FilePin, Reason } from "../schema/index.ts"
import * as JsonString from "../util/JsonString.ts"
import * as TempRepo from "./TempRepo.ts"
import * as TestDatabase from "./TestDatabase.ts"

const environment = TempRepo.make({}).pipe(
  Effect.map((root) => Layer.mergeAll(TempRepo.layer(root), TestDatabase.layerLockFromDirectory(root))),
  Layer.unwrap
)

const disabled = Effect.gen(function* () {
  const { root } = yield* GitRoot
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const file = path.join(root, Journal.filename)
  return {
    exists: fs.exists(file),
    read: fs.readFileString(file),
    write: (text: string) => fs.writeFileString(file, text)
  }
})

const setup = Effect.tap(disabled, () => Journal.enable)

const document = (name: string, purpose = "Explain.") => ({
  path: `traits/${name}.md`,
  content: `---\nname: ${name}\npurpose: ${purpose}\n---\n`
})

layer(Layer.mergeAll(NodeServices.layer, Digest.layerWebCrypto))("Journal", (it) => {
  it("requires nonblank evolution reasons of at most 2,000 characters", () => {
    const valid = S.is(RecordedEvolution)
    const entry = { before: [], after: [], timestamp: DateTime.makeUnsafe(0) }
    assert.isTrue(valid({ ...entry, reason: String.repeat("x", 2_000) }))
    assert.isFalse(valid({ ...entry, reason: String.repeat("x", 2_001) }))
    assert.isFalse(valid({ ...entry, reason: "  " }))
  })

  it.effect("records nothing until enabled and deletes the journal when disabled", () =>
    Effect.gen(function* () {
      const { exists, read } = yield* disabled
      const append = (name: string) =>
        Journal.append({ before: [], after: [document(name)], reason: Reason.make(name) })
      const initial = yield* Journal.enabled
      assert.isFalse(initial)
      yield* append("ignored")
      const ignored = yield* exists
      assert.isFalse(ignored)
      yield* Journal.enable
      const enabled = yield* Journal.enabled
      assert.isTrue(enabled)
      yield* append("recorded")
      const lineage = yield* Journal.read
      assert.deepEqual(
        Array.map(Array.fromIterable(lineage.evolutions.values()), (evolution) => evolution.reason),
        ["recorded"]
      )
      const text = yield* read
      assert.include(text, "recorded")
      yield* Journal.disable
      const stopped = yield* Journal.enabled
      assert.isFalse(stopped)
      yield* append("dropped")
      const deleted = yield* exists
      assert.isFalse(deleted)
      yield* Journal.disable
    }).pipe(Effect.provide(environment))
  )

  it.effect("reads fresh lineage and serializes concurrent appends", () =>
    Effect.gen(function* () {
      yield* setup
      const initial = yield* Journal.read
      assert.strictEqual(initial.evolutions.size, 0)
      const names = ["first", "second"]
      yield* Effect.forEach(
        names,
        Effect.fnUntraced(function* (name) {
          yield* Journal.append({ before: [], after: [document(name)], reason: Reason.make(name) })
        }),
        { concurrency: "unbounded" }
      )
      const lineage = yield* Journal.read
      assert.isTrue(pipe(lineage, S.is(Lineage.Lineage)))
      assert.deepEqual(
        pipe(
          Array.fromIterable(lineage.evolutions.values()),
          Array.map((evolution) => evolution.reason),
          Array.sort(String.Order)
        ),
        names
      )
    }).pipe(Effect.provide(environment))
  )

  it.effect("resolves a union of branches with duplicate records and out-of-order pins", () =>
    Effect.gen(function* () {
      const { read, write } = yield* setup
      const original = document("original")
      const left = document("left")
      const right = document("right")
      const combined = document("combined")
      yield* Journal.append({ before: [original], after: [left], reason: Reason.make("Left") })
      const first = yield* read
      yield* write("")
      yield* Journal.append({ before: [original], after: [right], reason: Reason.make("Right") })
      const second = yield* read
      yield* write(`${second}${first}${second}`)
      yield* Journal.append({ before: [right, left], after: [combined], reason: Reason.make("Merge") })
      const forward = yield* Journal.read
      const merged = yield* read
      const reversed = pipe(merged, String.trim, String.split("\n\n"), Array.reverse, Array.join("\n\n"))
      yield* write(`${reversed}\n\n`)
      const lineage = yield* Journal.read
      const { versions, evolutions } = lineage
      assert.strictEqual(HashMap.size(versions), 4)
      assert.strictEqual(evolutions.size, 3)
      const start = yield* FilePin.fromInput(original)
      const end = yield* FilePin.fromInput(combined)
      const middle = [left.path, right.path]
      for (const order of [forward, lineage]) {
        assert.deepEqual(
          Array.map(Lineage.parents(order, end), (pin) => pin.path),
          middle
        )
        assert.deepEqual(
          Array.map(Lineage.children(order, start), (pin) => pin.path),
          middle
        )
      }
      assert.deepEqual(Lineage.parents(lineage, start), [])
      assert.deepEqual(Lineage.children(lineage, end), [])
      assert.deepEqual(Lineage.parents(lineage, { ...end, path: start.path }), [])
    }).pipe(Effect.provide(environment))
  )

  it.effect("orders competing versions of the same path by digest", () =>
    Effect.gen(function* () {
      yield* setup
      const original = document("original")
      const first = document("example", "First.")
      const second = document("example", "Second.")
      const a = yield* FilePin.fromInput(first)
      const b = yield* FilePin.fromInput(second)
      const expected = Array.sort([a.digest, b.digest], String.Order)
      for (const version of a.digest > b.digest ? [first, second] : [second, first]) {
        yield* Journal.append({ before: [original], after: [version], reason: Reason.make(version.content) })
      }
      const lineage = yield* Journal.read
      const pin = yield* FilePin.fromInput(original)
      assert.deepEqual(
        Array.map(Lineage.children(lineage, pin), (child) => child.digest),
        expected
      )
    }).pipe(Effect.provide(environment))
  )

  it.effect("keeps both reasons when a reversion reuses a previous version", () =>
    Effect.gen(function* () {
      const { read } = yield* setup
      const original = document("original")
      const renamed = document("renamed")
      yield* Journal.append({ before: [original], after: [renamed], reason: Reason.make("Rename.") })
      yield* Journal.append({ before: [renamed], after: [original], reason: Reason.make("Restore.") })
      const text = yield* read
      const lines = pipe(text, String.trim, String.split("\n\n"))
      const entries = yield* Effect.forEach(lines, (line) => pipe(line, JsonString.decode(JournalEntry)), {
        concurrency: 1
      })
      assert.deepEqual(
        Array.map(entries, (entry) => entry._tag),
        ["Version", "Version", "Evolution", "Evolution"]
      )
      const lineage = yield* Journal.read
      const { versions, evolutions } = lineage
      assert.strictEqual(HashMap.size(versions), 2)
      assert.strictEqual(evolutions.size, 2)
      const pin = yield* FilePin.fromInput(original)
      const other = yield* FilePin.fromInput(renamed)
      assert.deepEqual(Lineage.parents(lineage, pin), [other])
      assert.deepEqual(Lineage.children(lineage, pin), [other])
      assert.deepEqual(
        Array.map(Array.fromIterable(evolutions.values()), (evolution) => evolution.reason),
        ["Rename.", "Restore."]
      )
    }).pipe(Effect.provide(environment))
  )

  it.effect("identifies incomplete records, digest mismatches and missing versions", () =>
    Effect.gen(function* () {
      const { read, write } = yield* setup
      const item = document("example")
      yield* Journal.append({ before: [], after: [item], reason: Reason.make("Create.") })
      const text = yield* read
      const lineage = yield* Journal.read
      const [id] = lineage.evolutions.keys()
      const failure = Effect.fnUntraced(function* (broken: string) {
        yield* write(broken)
        const error = yield* Effect.flip(Journal.read)
        assert.instanceOf(error, JournalIntegrityError)
        return error
      })
      const incomplete = yield* failure(String.trim(text))
      assert.strictEqual(incomplete.reason._tag, "IncompleteEntry")
      assert.include(incomplete.message, "blank line")
      const version = yield* failure(String.replace(text, "Explain.", "Different."))
      const changed = yield* FilePin.fromInput(document("example", "Different."))
      const file = yield* FilePin.fromInput(item)
      assert.deepEqual(
        version.reason,
        JournalIntegrityErrorReason.cases.TraitDigestMismatch.make({
          path: item.path,
          digests: { expected: file.digest, actual: changed.digest }
        })
      )
      assert.include(version.message, item.path)
      const evolution = yield* failure(String.replace(text, "Create.", "Updated."))
      assert.strictEqual(evolution.reason._tag, "EvolutionDigestMismatch")
      if (evolution.reason._tag === "EvolutionDigestMismatch") {
        assert.strictEqual(evolution.reason.digests.expected, id)
        assert.notStrictEqual(evolution.reason.digests.actual, id)
        assert.include(evolution.message, evolution.reason.digests.actual)
      }
      const missing = yield* failure(pipe(text, String.split("\n\n"), Array.drop(1), Array.join("\n\n")))
      assert.deepEqual(
        missing.reason,
        JournalIntegrityErrorReason.cases.MissingVersion.make({
          pin: file
        })
      )
      assert.include(missing.message, file.digest)
    }).pipe(Effect.provide(environment))
  )

  it.effect("distinguishes a move between paths with identical content", () =>
    Effect.gen(function* () {
      yield* setup
      const original = document("example")
      const moved = { ...original, path: "other.traits/moved.md" }
      yield* Journal.append({ before: [original], after: [moved], reason: Reason.make("Move.") })
      const lineage = yield* Journal.read
      const before = yield* FilePin.fromInput(original)
      const after = yield* FilePin.fromInput(moved)
      assert.deepEqual(Lineage.children(lineage, before), [after])
      assert.deepEqual(Lineage.parents(lineage, after), [before])
      assert.deepEqual(Lineage.children(lineage, after), [])
    }).pipe(Effect.provide(environment))
  )
})
