import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Array, Context, Effect, FileSystem, HashMap, Layer, Path, pipe, Schema as S, String } from "effect"
import { Digest } from "effect/crypto"

import * as Input from "../Input/index.ts"
import { Reason } from "../schema/Reason.ts"
import * as TraitsJournal from "../TraitsJournal/index.ts"
import * as JsonString from "../util/JsonString.ts"
import * as TempRepo from "./TempRepo.ts"
import * as TestDatabase from "./TestDatabase.ts"

const setup = Effect.fnUntraced(function* () {
  const root = yield* TempRepo.make({})
  const services = yield* Layer.build(
    TraitsJournal.layerFromFs.pipe(Layer.provide([TempRepo.layer(root), TestDatabase.lockAt(root)]))
  )
  const journal = Context.get(services, TraitsJournal.TraitsJournal)
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const file = path.join(root, TraitsJournal.filename)
  return { journal, read: fs.readFileString(file), write: (text: string) => fs.writeFileString(file, text) }
})

const document = (name: string, purpose = "Explain.") => ({
  path: `traits/${name}.md`,
  content: `---\nname: ${name}\npurpose: ${purpose}\n---\n`
})

layer(Layer.mergeAll(NodeServices.layer, Digest.layerWebCrypto))("TraitsJournal", (it) => {
  it("requires nonblank evolution reasons of at most 2,000 characters", () => {
    const valid = S.is(TraitsJournal.Evolution(Input.FilePin))
    const entry = { before: [], after: [] }
    assert.isTrue(valid({ ...entry, reason: String.repeat("x", 2_000) }))
    assert.isFalse(valid({ ...entry, reason: String.repeat("x", 2_001) }))
    assert.isFalse(valid({ ...entry, reason: "  " }))
  })

  it.effect("reads fresh lineage and serializes concurrent appends", () =>
    Effect.gen(function* () {
      const { journal } = yield* setup()
      const initial = yield* journal.read
      assert.strictEqual(initial.evolutions.size, 0)
      const names = ["first", "second"]
      yield* Effect.forEach(
        names,
        Effect.fnUntraced(function* (name) {
          const item = document(name)
          yield* journal.append({ before: [], after: [item], reason: Reason.make(name) })
        }),
        { concurrency: "unbounded" }
      )
      const lineage = yield* journal.read
      assert.isTrue(pipe(lineage, S.is(TraitsJournal.Lineage)))
      assert.deepEqual(
        pipe(
          Array.fromIterable(lineage.evolutions.values()),
          Array.map(({ reason }) => reason),
          Array.sort(String.Order)
        ),
        names
      )
    })
  )

  it.effect("resolves a union of branches with duplicate records and out-of-order pins", () =>
    Effect.gen(function* () {
      const { journal, read, write } = yield* setup()
      const original = document("original")
      const left = document("left")
      const right = document("right")
      const combined = document("combined")
      yield* journal.append({ before: [original], after: [left], reason: Reason.make("Left") })
      const first = yield* read
      yield* write("")
      yield* journal.append({ before: [original], after: [right], reason: Reason.make("Right") })
      const second = yield* read
      yield* write(`${second}${first}${second}`)
      yield* journal.append({ before: [right, left], after: [combined], reason: Reason.make("Merge") })
      const forward = yield* journal.read
      const merged = yield* read
      const reversed = pipe(merged, String.trim, String.split("\n"), Array.reverse, Array.join("\n"))
      yield* write(`${reversed}\n`)
      const lineage = yield* journal.read
      const { versions, evolutions } = lineage
      assert.strictEqual(HashMap.size(versions), 4)
      assert.strictEqual(evolutions.size, 3)
      const start = yield* Input.pin(original)
      const end = yield* Input.pin(combined)
      const middle = [left.path, right.path]
      for (const order of [forward, lineage]) {
        assert.deepEqual(
          Array.map(TraitsJournal.parents(order, end), (pin) => pin.path),
          middle
        )
        assert.deepEqual(
          Array.map(TraitsJournal.children(order, start), (pin) => pin.path),
          middle
        )
      }
      assert.deepEqual(TraitsJournal.parents(lineage, start), [])
      assert.deepEqual(TraitsJournal.children(lineage, end), [])
      assert.deepEqual(TraitsJournal.parents(lineage, { ...end, path: start.path }), [])
    })
  )

  it.effect("orders competing versions of the same path by digest", () =>
    Effect.gen(function* () {
      const { journal } = yield* setup()
      const original = document("original")
      const first = document("example", "First.")
      const second = document("example", "Second.")
      const a = yield* Input.pin(first)
      const b = yield* Input.pin(second)
      const expected = Array.sort([a.digest, b.digest], String.Order)
      for (const version of a.digest > b.digest ? [first, second] : [second, first]) {
        yield* journal.append({ before: [original], after: [version], reason: Reason.make(version.content) })
      }
      const lineage = yield* journal.read
      const pin = yield* Input.pin(original)
      assert.deepEqual(
        Array.map(TraitsJournal.children(lineage, pin), (child) => child.digest),
        expected
      )
    })
  )

  it.effect("keeps both reasons when a reversion reuses a previous version", () =>
    Effect.gen(function* () {
      const { journal, read } = yield* setup()
      const original = document("original")
      const renamed = document("renamed")
      yield* journal.append({ before: [original], after: [renamed], reason: Reason.make("Rename.") })
      yield* journal.append({ before: [renamed], after: [original], reason: Reason.make("Restore.") })
      const text = yield* read
      const lines = pipe(text, String.trim, String.split("\n"))
      const entries = yield* Effect.forEach(
        lines,
        (line) => pipe(line, JsonString.decode(TraitsJournal.TraitsJournalEntry)),
        { concurrency: 1 }
      )
      assert.deepEqual(
        Array.map(entries, (entry) => entry._tag),
        ["Version", "Version", "Evolution", "Evolution"]
      )
      const lineage = yield* journal.read
      const { versions, evolutions } = lineage
      assert.strictEqual(HashMap.size(versions), 2)
      assert.strictEqual(evolutions.size, 2)
      const pin = yield* Input.pin(original)
      const other = yield* Input.pin(renamed)
      assert.deepEqual(TraitsJournal.parents(lineage, pin), [other])
      assert.deepEqual(TraitsJournal.children(lineage, pin), [other])
      assert.deepEqual(
        Array.map(Array.fromIterable(evolutions.values()), ({ reason }) => reason),
        ["Rename.", "Restore."]
      )
    })
  )

  it.effect("identifies incomplete records, digest mismatches and missing versions", () =>
    Effect.gen(function* () {
      const { journal, read, write } = yield* setup()
      const item = document("example")
      yield* journal.append({ before: [], after: [item], reason: Reason.make("Create.") })
      const text = yield* read
      const lineage = yield* journal.read
      const [id] = lineage.evolutions.keys()
      const failure = Effect.fnUntraced(function* (broken: string) {
        yield* write(broken)
        const error = yield* Effect.flip(journal.read)
        assert.instanceOf(error, TraitsJournal.JournalIntegrityError)
        return error
      })
      const incomplete = yield* failure(String.trim(text))
      assert.strictEqual(incomplete.reason._tag, "IncompleteEntry")
      assert.include(incomplete.message, "newline")
      const version = yield* failure(String.replace(text, "Explain.", "Different."))
      const changed = yield* Input.pin(document("example", "Different."))
      const file = yield* Input.pin(item)
      assert.deepEqual(
        version.reason,
        TraitsJournal.JournalIntegrityErrorReason.cases.TraitDigestMismatch.make({
          path: item.path,
          expected: file.digest,
          actual: changed.digest
        })
      )
      assert.include(version.message, item.path)
      const evolution = yield* failure(String.replace(text, "Create.", "Updated."))
      assert.strictEqual(evolution.reason._tag, "EvolutionDigestMismatch")
      if (evolution.reason._tag === "EvolutionDigestMismatch") {
        assert.strictEqual(evolution.reason.expected, id)
        assert.notStrictEqual(evolution.reason.actual, id)
        assert.include(evolution.message, evolution.reason.actual)
      }
      const missing = yield* failure(pipe(text, String.split("\n"), Array.drop(1), Array.join("\n")))
      assert.deepEqual(
        missing.reason,
        TraitsJournal.JournalIntegrityErrorReason.cases.MissingVersion.make({
          pin: file
        })
      )
      assert.include(missing.message, file.digest)
    })
  )

  it.effect("distinguishes a move between paths with identical content", () =>
    Effect.gen(function* () {
      const { journal } = yield* setup()
      const original = document("example")
      const moved = { ...original, path: "moved.trait.md" }
      yield* journal.append({ before: [original], after: [moved], reason: Reason.make("Move.") })
      const lineage = yield* journal.read
      const before = yield* Input.pin(original)
      const after = yield* Input.pin(moved)
      assert.deepEqual(TraitsJournal.children(lineage, before), [after])
      assert.deepEqual(TraitsJournal.parents(lineage, after), [before])
      assert.deepEqual(TraitsJournal.children(lineage, after), [])
    })
  )
})
