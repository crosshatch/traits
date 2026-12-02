import { NodeServices } from "@effect/platform-node"
import { describe, expect, it, layer } from "@effect/vitest"
import { Array, Effect, FileSystem, Option, Path, pipe, Record, Ref, String } from "effect"
import { Command } from "effect/cli"
import { Digest } from "effect/crypto"

import { scope } from "../Cli/commands/scope.ts"
import { LocalTraitCollections, LocalTraitSelections, LocalWorkspaceTraitCollection } from "../local/index.ts"
import { TraitAnchor } from "../Trait/TraitAnchors.ts"
import { TraitMatchPattern } from "../Trait/TraitMatch.ts"
import { TraitSignal } from "../Trait/TraitSignals.ts"
import * as TraitRun from "../TraitRun/TraitRun.ts"
import * as TraitScope from "../TraitScope/TraitScope.ts"
import { configText, git, localPaths } from "./_localWorkspace.ts"
import { trait } from "./_memoryWorkspace.ts"

const retries = trait({ name: "bounded-retries", subject: "Retried operations.", assertion: "Retries are bounded." })
const styles = trait({ name: "scoped-styles", subject: "Style rules.", assertion: "Styles are scoped." })
const naming = trait({ name: "clear-names", subject: "Names.", assertion: "Names say what they hold." })

/** Project files held in memory. */
const filesOf = (files: Readonly<Record<string, string>>): TraitRun.Files => ({
  root: new URL("file:///workspace/"),
  paths: Effect.succeed(Record.keys(files)),
  read: (path) =>
    Effect.succeed(
      pipe(
        Option.fromNullishOr(files[path]),
        Option.map((text) => ({ uri: new URL(path, "file:///workspace/"), text }))
      )
    )
})

const project = filesOf({
  "src/a.ts": "retry(op)",
  "src/b.ts": "const b = 1",
  "styles/app.css": ".button { color: red }",
  "README.md": "# Project"
})

describe("scope", () => {
  it.effect("asks the agent about a few traits at a time, showing it how the project is laid out", () =>
    Effect.gen(function* () {
      const asked = yield* Ref.make<ReadonlyArray<string>>([])
      yield* TraitScope.propose({
        traits: [retries, styles, naming],
        files: project,
        ask: (instructions) => Effect.as(Ref.update(asked, Array.append(instructions)), `{"traits":[]}`),
        batchSize: 2,
        concurrency: 1
      })
      const given = yield* Ref.get(asked)
      // Two requests for match patterns and anchors, and two more for signals, since none of the traits got anchors.
      expect(Array.map(given, String.startsWith("You are proposing signals"))).toEqual([false, false, true, true])
      expect(given[0]).toContain("src/ 2")
      expect(given[0]).toContain(".ts 2")
      expect(given[0]).toContain('"name": "scoped-styles"')
      expect(given[1]).toContain('"name": "clear-names"')
    })
  )

  it.effect("keeps what holds up, and turns away what would keep a trait from ever being checked", () =>
    Effect.gen(function* () {
      const reply = {
        traits: [
          { name: "bounded-retries", match: ["src/**/*.ts"], anchors: ["retry("], reason: "Retries are in code." },
          { name: "scoped-styles", match: "**/*.scss", anchors: ["  "] },
          { name: "clear-names", match: null, anchors: ["neverWritten"] }
        ]
      }
      const proposals = yield* TraitScope.propose({
        traits: [retries, styles, naming],
        files: project,
        ask: () => Effect.succeed(`Here it is:\n${JSON.stringify(reply)}\nDone.`),
        batchSize: 10,
        concurrency: 1
      })
      expect(proposals).toEqual([
        {
          name: "bounded-retries",
          match: ["src/**/*.ts"],
          anchors: ["retry("],
          reason: "Retries are in code.",
          problems: [],
          files: { matched: 2, of: 4 }
        },
        {
          name: "scoped-styles",
          problems: [
            'The proposed match "**/*.scss" lets through no project file.',
            'The proposed anchors ["  "] is not valid.'
          ],
          files: { matched: 4, of: 4 }
        },
        {
          name: "clear-names",
          problems: ['No project file contains any of the proposed anchors ["neverWritten"].'],
          files: { matched: 4, of: 4 }
        }
      ])
    })
  )

  it.effect("leaves the fields a trait has as they are, and the traits of a failed request unscoped", () =>
    Effect.gen(function* () {
      const matched = trait({ ...retries, match: "src/**" })
      const proposals = yield* TraitScope.propose({
        traits: [matched, styles],
        files: project,
        ask: (instructions) =>
          pipe(instructions, String.includes("scoped-styles"))
            ? Effect.fail(TraitScope.ScopeAgentError.make({ reason: "It timed out." }))
            : Effect.succeed(
                JSON.stringify({ traits: [{ name: "bounded-retries", match: ["**/*.md"], anchors: ["retry("] }] })
              ),
        batchSize: 1,
        concurrency: 2
      })
      expect(proposals).toEqual([
        { name: "bounded-retries", anchors: ["retry("], problems: [], files: { matched: 2, of: 4 } },
        {
          name: "scoped-styles",
          problems: ["The agent could not propose a scope: It timed out."],
          files: { matched: 4, of: 4 }
        }
      ])
    })
  )

  it.effect(
    "asks for signals for the traits left with no anchors, and keeps those that a file's path or text contains",
    () =>
      Effect.gen(function* () {
        const asked = yield* Ref.make<ReadonlyArray<string>>([])
        const proposals = yield* TraitScope.propose({
          traits: [retries, styles, naming],
          files: project,
          ask: (instructions) =>
            Effect.as(
              Ref.update(asked, Array.append(instructions)),
              JSON.stringify({
                traits: String.startsWith("You are proposing signals")(instructions)
                  ? [
                      { name: "scoped-styles", signals: ["STYLES", "button"], reason: "Style words." },
                      { name: "clear-names", signals: ["nowhere"] }
                    ]
                  : [{ name: "bounded-retries", anchors: ["retry("] }]
              })
            ),
          batchSize: 10,
          concurrency: 1
        })
        const given = yield* Ref.get(asked)
        expect(given[1]).toContain('"name": "scoped-styles"')
        expect(given[1]).not.toContain('"name": "bounded-retries"')
        expect(proposals).toEqual([
          { name: "bounded-retries", anchors: ["retry("], problems: [], files: { matched: 4, of: 4 } },
          {
            name: "scoped-styles",
            signals: ["STYLES", "button"],
            reason: "Style words.",
            problems: ["The agent proposed nothing for it."],
            files: { matched: 4, of: 4 }
          },
          {
            name: "clear-names",
            problems: [
              "The agent proposed nothing for it.",
              'No project file contains any of the proposed signals ["nowhere"].'
            ],
            files: { matched: 4, of: 4 }
          }
        ])
      })
  )

  it.effect("turns away match patterns that leave out more than two in five of the files its anchors find", () =>
    Effect.gen(function* () {
      const files = filesOf({
        "src/a.ts": "retry(op)",
        "src/b.ts": "retry(op)",
        "lib/c.ts": "retry(op)",
        "lib/d.ts": "const d = 1"
      })
      const proposeMatch = (match: string) =>
        TraitScope.propose({
          traits: [retries],
          files,
          ask: () =>
            Effect.succeed(JSON.stringify({ traits: [{ name: "bounded-retries", match, anchors: "retry(" }] })),
          batchSize: 10,
          concurrency: 1
        })
      const [kept] = yield* proposeMatch("src/**")
      const [dropped] = yield* proposeMatch("src/a.ts")
      expect(kept).toEqual({
        name: "bounded-retries",
        match: "src/**",
        anchors: "retry(",
        problems: [],
        files: { matched: 2, of: 4 }
      })
      expect(dropped).toEqual({
        name: "bounded-retries",
        anchors: "retry(",
        problems: [
          'The proposed match "src/a.ts" lets through only 1 of the 3 files that contain its anchors or signals.'
        ],
        files: { matched: 4, of: 4 }
      })
    })
  )

  it("adds what was proposed only in the fields a trait lacks", () => {
    const matched = trait({ ...retries, match: "src/**" })
    const applied = TraitScope.applyTo(matched, {
      name: matched.name,
      match: TraitMatchPattern.make("**/*.md"),
      anchors: TraitAnchor.make("retry("),
      problems: [],
      files: { matched: 2, of: 4 }
    })
    expect(applied).toEqual({ ...matched, anchors: "retry(" })
  })

  it("narrows only traits with an assertion that lack match patterns, or both anchors and signals", () => {
    expect(
      Array.map(
        [
          retries,
          trait({ name: "guidance", subject: "Anything." }),
          { ...retries, match: TraitMatchPattern.make("**") },
          { ...retries, match: TraitMatchPattern.make("**"), anchors: TraitAnchor.make("retry(") },
          { ...retries, match: TraitMatchPattern.make("**"), signals: TraitSignal.make("retr") }
        ],
        TraitScope.isUnscoped
      )
    ).toEqual([true, false, true, false, false])
  })
})

// An agent that proposes the same scope for every trait it is asked about, with some text around its JSON, as agents print.
const fakeAgent = `
const instructions = process.argv.at(-1)
const start = instructions.indexOf("Traits, as JSON:\\n") + "Traits, as JSON:\\n".length
const traits = JSON.parse(instructions.slice(start, instructions.indexOf("\\n\\nReply with only")))
const proposed = traits.map(({ name }) => ({ name, match: ["src/**/*.ts"], anchors: ["retry("], reason: "Only code retries." }))
console.log("Looked around.\\n" + JSON.stringify({ traits: proposed }))
`

layer(NodeServices.layer)((it) => {
  it.effect("proposes a scope with the configured agent, and writes it into the trait files only when asked", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const root = yield* fs.makeTempDirectoryScoped()
      const agentDirectory = yield* fs.makeTempDirectoryScoped()
      const traits = path.join(root, "traits")
      yield* fs.makeDirectory(path.join(root, "src"))
      yield* fs.makeDirectory(traits)
      yield* fs.writeFileString(path.join(root, "src", "a.ts"), "retry(op)\n")
      yield* fs.writeFileString(path.join(root, "README.md"), "# Project\n")
      yield* fs.writeFileString(path.join(agentDirectory, "agent.mjs"), fakeAgent)
      yield* fs.writeFileString(
        path.join(traits, "config.json"),
        JSON.stringify({
          ...JSON.parse(configText({ selections: { default: ["bounded-retries"] } })),
          prelude: { command: process.execPath, args: [path.join(agentDirectory, "agent.mjs")] }
        })
      )
      const file = path.join(traits, "bounded-retries.md")
      const original =
        "---\nname: bounded-retries\nsubject: Retried operations.\nassertion: Retries are bounded.\npurpose: Why.\n---\n"
      yield* fs.writeFileString(file, original)
      yield* git(root, "init", "-q")

      const run = (args: ReadonlyArray<string>) =>
        Command.runWith(scope, { version: "1.0.0" })(args).pipe(
          Effect.provide([
            LocalWorkspaceTraitCollection.layer,
            LocalTraitCollections.layer,
            LocalTraitSelections.layer
          ]),
          Effect.provide([localPaths(traits), Digest.layerWebCrypto])
        )

      yield* run([])
      const unchanged = yield* fs.readFileString(file)
      expect(unchanged).toBe(original)

      yield* run(["--write"])
      const written = yield* fs.readFileString(file)
      expect(written).toContain("match:\n  - src/**/*.ts\nanchors:\n  - retry(\n")
    }).pipe(Effect.scoped)
  )
})
