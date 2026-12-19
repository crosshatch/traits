import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Array, Context, Effect, FileSystem, Layer, Path, pipe, Schema as S, String } from "effect"
import { Digest } from "effect/crypto"

import * as Trait from "../Trait/index.ts"
import * as ResolvedTrait from "../Trait/ResolvedTrait.ts"
import * as TraitsJournal from "../TraitsJournal/index.ts"
import * as JsonString from "../util/JsonString.ts"
import * as Mutex from "../util/Mutex.ts"
import * as TempRepo from "./TempRepo.ts"

const setup = Effect.fnUntraced(function* () {
  const root = yield* TempRepo.make({})
  const services = yield* Layer.build(
    TraitsJournal.layerFromFs.pipe(Layer.provide([TempRepo.layer(root), Mutex.layer(root)]))
  )
  const journal = Context.get(services, TraitsJournal.TraitsJournal)
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const file = path.join(root, TraitsJournal.filename)
  return { journal, read: fs.readFileString(file), write: (text: string) => fs.writeFileString(file, text) }
})

const resolve = Effect.fnUntraced(function* (name: string, purpose?: string) {
  const trait = yield* pipe({ name, purpose: purpose ?? "Explain." }, S.decodeEffect(Trait.Trait))
  return yield* ResolvedTrait.make(trait)
})

layer(Layer.mergeAll(NodeServices.layer, Digest.layerWebCrypto))("TraitsJournal", (it) => {
  it.effect("reads fresh lineage and serializes concurrent appends", () =>
    Effect.gen(function* () {
      const { journal } = yield* setup()
      const initial = yield* journal.read
      assert.strictEqual(initial.evolutions.size, 0)
      const names = ["first", "second"]
      yield* Effect.forEach(
        names,
        Effect.fnUntraced(function* (name) {
          const item = yield* resolve(name)
          yield* journal.append({ before: [], after: [item], reason: name })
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
      const original = yield* resolve("original")
      const left = yield* resolve("left")
      const right = yield* resolve("right")
      const combined = yield* resolve("combined")
      yield* journal.append({ before: [original], after: [left], reason: "Left" })
      const first = yield* read
      yield* write("")
      yield* journal.append({ before: [original], after: [right], reason: "Right" })
      const second = yield* read
      yield* write(`${second}${first}${second}`)
      yield* journal.append({ before: [right, left], after: [combined], reason: "Merge" })
      const forward = yield* journal.read
      const merged = yield* read
      const reversed = pipe(merged, String.trim, String.split("\n"), Array.reverse, Array.join("\n"))
      yield* write(`${reversed}\n`)
      const lineage = yield* journal.read
      const { versions, evolutions } = lineage
      assert.strictEqual(versions.size, 4)
      assert.strictEqual(evolutions.size, 3)
      const start = { name: original.trait.name, digest: original.digest }
      const end = { name: combined.trait.name, digest: combined.digest }
      const middle = [left.digest, right.digest]
      for (const order of [forward, lineage]) {
        assert.deepEqual(
          Array.map(TraitsJournal.parents(order, end), (pin) => pin.digest),
          middle
        )
        assert.deepEqual(
          Array.map(TraitsJournal.children(order, start), (pin) => pin.digest),
          middle
        )
      }
      assert.deepEqual(TraitsJournal.parents(lineage, start), [])
      assert.deepEqual(TraitsJournal.children(lineage, end), [])
      assert.deepEqual(TraitsJournal.parents(lineage, { ...end, name: start.name }), [])
    })
  )

  it.effect("orders competing versions of the same name by digest", () =>
    Effect.gen(function* () {
      const { journal } = yield* setup()
      const original = yield* resolve("original")
      const first = yield* resolve("example", "First.")
      const second = yield* resolve("example", "Second.")
      const expected = Array.sort([first.digest, second.digest], String.Order)
      for (const version of first.digest > second.digest ? [first, second] : [second, first]) {
        yield* journal.append({ before: [original], after: [version], reason: version.trait.purpose })
      }
      const lineage = yield* journal.read
      const pin = { name: original.trait.name, digest: original.digest }
      assert.deepEqual(
        Array.map(TraitsJournal.children(lineage, pin), (child) => child.digest),
        expected
      )
    })
  )

  it.effect("keeps both reasons when a reversion reuses a previous version", () =>
    Effect.gen(function* () {
      const { journal, read } = yield* setup()
      const original = yield* resolve("original")
      const renamed = yield* resolve("renamed")
      yield* journal.append({ before: [original], after: [renamed], reason: "Rename." })
      yield* journal.append({ before: [renamed], after: [original], reason: "Restore." })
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
      assert.strictEqual(versions.size, 2)
      assert.strictEqual(evolutions.size, 2)
      const pin = { name: original.trait.name, digest: original.digest }
      const other = { name: renamed.trait.name, digest: renamed.digest }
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
      const item = yield* resolve("example")
      yield* journal.append({ before: [], after: [item], reason: "Create." })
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
      const changed = yield* resolve("example", "Different.")
      assert.deepEqual(
        version.reason,
        TraitsJournal.JournalIntegrityErrorReason.cases.TraitDigestMismatch.make({
          name: item.trait.name,
          expected: item.digest,
          actual: changed.digest
        })
      )
      assert.include(version.message, item.trait.name)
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
          pin: { name: item.trait.name, digest: item.digest }
        })
      )
      assert.include(missing.message, item.digest)
    })
  )

  it.effect("rejects a mismatched version before appending", () =>
    Effect.gen(function* () {
      const { journal } = yield* setup()
      const item = yield* resolve("example")
      const other = yield* resolve("other")
      const error = yield* Effect.flip(
        journal.append({
          before: [],
          after: [{ ...item, digest: other.digest }],
          reason: "Create."
        })
      )
      assert.instanceOf(error, TraitsJournal.JournalIntegrityError)
      assert.deepEqual(
        error.reason,
        TraitsJournal.JournalIntegrityErrorReason.cases.TraitDigestMismatch.make({
          name: item.trait.name,
          expected: other.digest,
          actual: item.digest
        })
      )
      const lineage = yield* journal.read
      assert.strictEqual(lineage.versions.size, 0)
    })
  )
})
