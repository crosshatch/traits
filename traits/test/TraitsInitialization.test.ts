import { fileURLToPath } from "node:url"

import { NodeServices } from "@effect/platform-node"
import { expect, it } from "@effect/vitest"
import { Effect, FileSystem, Path, pipe, Queue, Schema as S, Stream, String } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"

import { CheckTraits } from "../toolkit/CheckTraits.ts"
import { DeriveTrait } from "../toolkit/DeriveTrait.ts"

const effectUrl = new URL("../../node_modules/effect/dist/index.js", import.meta.url).href
const server = fileURLToPath(new URL("../main.ts", import.meta.url))

const connect = Effect.fn("test.McpConnect")(function* (cwd: string, env: Record<string, string> = {}) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
  const requests = yield* Queue.unbounded<string>()
  const responses = yield* Queue.unbounded<string>()
  const child = yield* spawner.spawn(
    ChildProcess.make(process.execPath, [server], {
      cwd,
      env,
      extendEnv: true,
      stdin: Stream.fromQueue(requests).pipe(Stream.encodeText),
      stderr: "inherit"
    })
  )
  yield* child.stdout.pipe(
    Stream.decodeText(),
    Stream.splitLines,
    Stream.runForEach((line) => Queue.offer(responses, line)),
    Effect.forkScoped
  )
  const request = Effect.fn("test.McpRequest")(function* (id: number, method: string, params: unknown = {}) {
    yield* Queue.offer(requests, `${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`)
    while (true) {
      const line = yield* Queue.take(responses).pipe(
        Effect.raceFirst(
          child.exitCode.pipe(Effect.flatMap((code) => Effect.die(`MCP server exited before replying (${code})`)))
        )
      )
      const response = yield* pipe(
        line,
        S.decodeEffect(
          S.fromJsonString(
            S.Struct({
              id: S.Int.pipe(S.optional),
              result: S.Unknown.pipe(S.optional)
            })
          )
        )
      )
      if (response.id === id) return response.result
    }
  })
  const notify = (method: string) => Queue.offer(requests, `${JSON.stringify({ jsonrpc: "2.0", method })}\n`)
  return { request, notify }
})

for (const fixture of [
  { name: "unreadable environment", source: "export default {}", diagnostic: ".env" },
  {
    name: "throwing module",
    source: 'throw new Error("example module failure")',
    diagnostic: "example module failure"
  },
  { name: "invalid config", source: "export default {}", diagnostic: "layerDecisionModel" },
  {
    name: "missing credentials",
    source: `import { Config, Layer } from ${JSON.stringify(effectUrl)};
      export default { layerDecisionModel: Layer.effectDiscard(Config.Redacted("TRAITS_TEST_MISSING_KEY")), layerLanguageModel: Layer.empty }`,
    diagnostic: "TRAITS_TEST_MISSING_KEY"
  },
  {
    name: "provider defect",
    source: `import { Effect, Layer } from ${JSON.stringify(effectUrl)};
      export default { layerDecisionModel: Layer.effectDiscard(Effect.die("example provider defect")), layerLanguageModel: Layer.empty }`,
    diagnostic: "example provider defect"
  },
  {
    name: "arbitrary provider failure",
    source: `import { Effect, Layer } from ${JSON.stringify(effectUrl)};
      export default { layerDecisionModel: Layer.effectDiscard(Effect.fail({ _tag: "CustomFailure", message: "example custom failure" })), layerLanguageModel: Layer.empty }`,
    diagnostic: "example custom failure"
  },
  {
    name: "outdated stored trait",
    source: `import { Layer } from ${JSON.stringify(effectUrl)};
      export default { layerDecisionModel: Layer.empty, layerLanguageModel: Layer.empty }`,
    trait: "---\nname: outdated-trait\n---\nKeep this rule.\n",
    diagnostic: "Recovery requires developer consent"
  }
]) {
  it.effect(
    `keeps MCP connected with ${fixture.name}`,
    Effect.fn("test.TraitsInitialization")(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
      const directory = yield* fs.exists("/tmp/opencode")
      const cwd = yield* fs.makeTempDirectoryScoped({
        directory: directory ? "/tmp/opencode" : undefined,
        prefix: "traits-mcp-"
      })
      yield* spawner.exitCode(ChildProcess.make("git", ["init", "--quiet"], { cwd }))
      yield* fs.writeFileString(path.join(cwd, "traits.ts"), fixture.source)
      const projectRoot = yield* spawner
        .string(ChildProcess.make("git", ["rev-parse", "--show-toplevel"], { cwd }))
        .pipe(Effect.map(String.trim), Effect.flatMap(fs.realPath))
      const traitPath = path.join(projectRoot, ".agents", "traits", "outdated-trait.md")
      if ("trait" in fixture) {
        yield* fs.makeDirectory(path.dirname(traitPath), { recursive: true })
        yield* fs.writeFileString(traitPath, fixture.trait)
      }
      if (fixture.name === "unreadable environment") yield* fs.makeDirectory(path.join(cwd, ".env"))
      const staleSkill = path.join(projectRoot, ".claude", "skills", "traits", "SKILL.md")
      yield* fs.makeDirectory(path.dirname(staleSkill), { recursive: true })
      yield* fs.writeFileString(staleSkill, "---\nname: traits\n---\nOutdated guidance.\n")
      const { request, notify } = yield* connect(cwd)
      const initialized = yield* request(1, "initialize", {
        protocolVersion: "2025-11-25",
        capabilities: {},
        clientInfo: { name: "test", version: "1" }
      })
      expect(initialized).toMatchObject({
        serverInfo: { name: "traits" },
        instructions: expect.stringContaining(`Stale Traits skill: ${staleSkill} differs`)
      })
      if ("trait" in fixture) {
        expect(initialized).toMatchObject({
          instructions: expect.stringMatching(
            /^Stale Traits skill: [\s\S]*\nUnreadable stored traits: [\s\S]*TraitParseError: Unable to parse 1 of 1/
          )
        })
        expect(initialized).toMatchObject({ instructions: expect.stringContaining(traitPath) })
      } else {
        expect(initialized).toMatchObject({ instructions: expect.not.stringContaining("Unreadable stored traits") })
      }
      yield* notify("notifications/initialized")
      const listed = yield* request(2, "tools/list")
      expect(listed).toMatchObject({
        tools: expect.arrayContaining([
          expect.objectContaining({ name: "check_traits", description: CheckTraits.description }),
          expect.objectContaining({ name: "derive_trait", description: DeriveTrait.description })
        ])
      })
      for (const index of [3, 4]) {
        const tool =
          index === 3
            ? { name: "check_traits", arguments: { include: [], userMessages: [] } }
            : {
                name: "derive_trait",
                arguments: {
                  proposedTrait: {
                    name: "example",
                    subject: "An artifact.",
                    assertion: "Example assertion.",
                    purpose: "Preserve consistency."
                  }
                }
              }
        const result = yield* request(index, "tools/call", tool)
        expect(result).toMatchObject({
          isError: true,
          content: [{ type: "text", text: expect.stringContaining(fixture.diagnostic) }]
        })
        if ("trait" in fixture) {
          // The tool text is a JSON document, so Windows path separators appear escaped.
          expect(result).toMatchObject({
            content: [{ text: expect.stringContaining(pipe(JSON.stringify(traitPath), String.slice(1, -1))) }]
          })
          expect(JSON.stringify(result)).toContain("TraitParseError")
          expect(JSON.stringify(result)).toContain("Ask the developer:")
          expect(JSON.stringify(result)).toContain("original arguments")
          expect(JSON.stringify(result)).toContain("Synchronization after file repairs is automatic")
          expect(JSON.stringify(result)).toContain("Check for version skew before migrating")
        } else {
          expect(JSON.stringify(result)).toContain("restart the Traits MCP server")
          if (tool.name === "derive_trait") {
            expect(JSON.stringify(result)).toContain("retry the same trait derivation with the identical arguments")
            expect(JSON.stringify(result)).toContain("No trait was saved")
          }
        }
      }
      if ("trait" in fixture) {
        const unchanged = yield* fs.readFileString(traitPath)
        expect(unchanged).toBe(fixture.trait)
        yield* fs.writeFileString(
          traitPath,
          "---\nname: outdated-trait\nsubject: An artifact.\nassertion: Keep this rule.\npurpose: Preserve consistency.\n---\n"
        )
        const recovered = yield* request(6, "tools/call", {
          name: "check_traits",
          arguments: { include: [], userMessages: [] }
        })
        expect(recovered).toMatchObject({ isError: false })
      }
      const ping = yield* request(5, "ping")
      expect(ping).toEqual({})
    }, Effect.provide(NodeServices.layer)),
    { timeout: 20000 }
  )
}

for (const fixture of [
  {
    name: "installed Traits skills",
    target: [".claude", "skills", "traits", "SKILL.md"],
    // A directory where SKILL.md belongs exists but cannot be read as a file.
    break: (fs: FileSystem.FileSystem, _path: Path.Path, target: string) =>
      fs.makeDirectory(target, { recursive: true }),
    other: "stored traits"
  },
  {
    name: "stored traits",
    target: [".agents", "traits", "dangling.md"],
    // A dangling link is listed as a trait file but cannot be inspected.
    break: (fs: FileSystem.FileSystem, path: Path.Path, target: string) =>
      Effect.gen(function* () {
        yield* fs.makeDirectory(path.dirname(target), { recursive: true })
        yield* fs.symlink(path.join(path.dirname(target), "missing.md"), target)
      }),
    other: "installed Traits skills"
  }
]) {
  it.effect(
    `keeps MCP connected when unable to check ${fixture.name}`,
    Effect.fn("test.TraitsInitialization.failedCheck")(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
      const directory = yield* fs.exists("/tmp/opencode")
      const cwd = yield* fs.makeTempDirectoryScoped({
        directory: directory ? "/tmp/opencode" : undefined,
        prefix: "traits-mcp-"
      })
      yield* spawner.exitCode(ChildProcess.make("git", ["init", "--quiet"], { cwd }))
      yield* fs.writeFileString(
        path.join(cwd, "traits.ts"),
        `import { Layer } from ${JSON.stringify(effectUrl)};
        export default { layerDecisionModel: Layer.empty, layerLanguageModel: Layer.empty }`
      )
      const projectRoot = yield* spawner
        .string(ChildProcess.make("git", ["rev-parse", "--show-toplevel"], { cwd }))
        .pipe(Effect.map(String.trim), Effect.flatMap(fs.realPath))
      const target = path.join(projectRoot, ...fixture.target)
      yield* fixture.break(fs, path, target)
      const { request, notify } = yield* connect(cwd)
      const initialized = yield* request(1, "initialize", {
        protocolVersion: "2025-11-25",
        capabilities: {},
        clientInfo: { name: "test", version: "1" }
      })
      expect(initialized).toMatchObject({
        serverInfo: { name: "traits" },
        instructions: expect.stringMatching(`^Failed startup check: the Traits server could not check ${fixture.name},`)
      })
      expect(initialized).toMatchObject({ instructions: expect.stringContaining(target) })
      expect(initialized).toMatchObject({
        instructions: expect.not.stringContaining(`could not check ${fixture.other}`)
      })
      yield* notify("notifications/initialized")
      const listed = yield* request(2, "tools/list")
      expect(listed).toMatchObject({
        tools: expect.arrayContaining([
          expect.objectContaining({ name: "check_traits" }),
          expect.objectContaining({ name: "derive_trait" })
        ])
      })
      const ping = yield* request(3, "ping")
      expect(ping).toEqual({})
    }, Effect.provide(NodeServices.layer)),
    { timeout: 20000 }
  )
}

it.effect(
  "keeps MCP connected outside a Git repository",
  Effect.fn("test.TraitsInitialization.outsideGit")(function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const directory = yield* fs.exists("/tmp/opencode")
    const cwd = yield* fs.makeTempDirectoryScoped({
      directory: directory ? "/tmp/opencode" : undefined,
      prefix: "traits-mcp-"
    })
    const root = yield* fs.realPath(cwd)
    // The ceiling keeps Git from discovering a repository that happens to contain the temporary directory.
    const { request, notify } = yield* connect(cwd, { GIT_CEILING_DIRECTORIES: path.dirname(root) })
    const initialized = yield* request(1, "initialize", {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: "test", version: "1" }
    })
    expect(initialized).toMatchObject({
      serverInfo: { name: "traits" },
      instructions: expect.stringMatching(
        /^Traits unavailable: [\s\S]*show the user this diagnostic[\s\S]*ask the user to restart/
      )
    })
    yield* notify("notifications/initialized")
    const result = yield* request(2, "tools/call", {
      name: "check_traits",
      arguments: { include: [], userMessages: [] }
    })
    expect(result).toMatchObject({ isError: true })
    expect(JSON.stringify(result)).toContain("ask the user to restart the Traits MCP server")
    const ping = yield* request(3, "ping")
    expect(ping).toEqual({})
  }, Effect.provide(NodeServices.layer)),
  { timeout: 20000 }
)
