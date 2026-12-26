// oxlint-disable-next-line effecttsgo/node-builtin-import -- The fake GitHub API is a real HTTP server.
import { createServer, type Server } from "node:http"
import { fileURLToPath } from "node:url"

import { NodeServices } from "@effect/platform-node"
import { assert, layer } from "@effect/vitest"
import { Effect, FileSystem, Path, Predicate, Stream, String } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"

const script = fileURLToPath(new URL("../findSnapshot.ts", import.meta.url))

const artifact = (run: {
  readonly id: number
  readonly created_at: string
  readonly fork?: boolean
  readonly expired?: boolean
}) => ({
  expired: run.expired ?? false,
  created_at: run.created_at,
  workflow_run: { id: run.id, repository_id: 1, head_repository_id: run.fork === true ? 2 : 1 }
})

/** Serves one page of artifacts and gives the address to reach it at. */
const serve = (status: number, artifacts: ReadonlyArray<unknown>) =>
  Effect.acquireRelease(
    Effect.callback<Server>((resume) => {
      const server = createServer((request, response) => {
        const url = new URL(request.url ?? "", "http://127.0.0.1")
        const matches =
          url.pathname === "/repos/owner/name/actions/artifacts" &&
          url.searchParams.get("name") === "traits-decisions-default" &&
          request.headers.authorization === "Bearer secret"
        response.writeHead(matches ? status : 404, { "content-type": "application/json" })
        // oxlint-disable-next-line effecttsgo/global-json -- The fake GitHub API responds from a Node request handler.
        response.end(JSON.stringify({ artifacts }))
      })
      server.listen(0, "127.0.0.1", () => resume(Effect.succeed(server)))
    }),
    (server) => Effect.sync(() => server.close())
  ).pipe(
    Effect.map((server) => {
      const address = server.address()
      return `http://127.0.0.1:${address !== null && !Predicate.isString(address) ? address.port : 0}`
    })
  )

/** Runs the script against the given artifacts, and gives what it reported and what it warned. */
const find = Effect.fnUntraced(function* (status: number, artifacts: ReadonlyArray<unknown>) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
  const directory = yield* fs.makeTempDirectoryScoped()
  const output = path.join(directory, "output")
  yield* fs.writeFileString(output, "")
  const api = yield* serve(status, artifacts)
  const handle = yield* spawner.spawn(
    ChildProcess.make(process.execPath, [script], {
      extendEnv: true,
      env: {
        GITHUB_API_URL: api,
        GITHUB_REPOSITORY: "owner/name",
        GITHUB_TOKEN: "secret",
        SNAPSHOT_NAME: "traits-decisions-default",
        GITHUB_OUTPUT: output
      }
    })
  )
  const [exitCode, stdout, stderr] = yield* Effect.all(
    [
      handle.exitCode,
      handle.stdout.pipe(Stream.decodeText, Stream.mkString),
      handle.stderr.pipe(Stream.decodeText, Stream.mkString)
    ],
    { concurrency: "unbounded" }
  )
  return { exitCode, warning: String.trim(`${stdout}${stderr}`), output: yield* fs.readFileString(output) }
}, Effect.scoped)

layer(NodeServices.layer)("the GitHub Action's snapshot lookup", (it) => {
  it.effect("reports the run of the newest snapshot the repository itself uploaded, wherever it is listed", () =>
    Effect.gen(function* () {
      const found = yield* find(200, [
        { expired: false, created_at: "2026-01-06T00:00:00Z", workflow_run: null },
        artifact({ id: 50, created_at: "2026-01-05T00:00:00Z", expired: true }),
        artifact({ id: 40, created_at: "2026-01-04T00:00:00Z", fork: true }),
        artifact({ id: 20, created_at: "2026-01-02T00:00:00Z" }),
        artifact({ id: 30, created_at: "2026-01-03T00:00:00Z" }),
        artifact({ id: 10, created_at: "2026-01-01T00:00:00Z" })
      ])
      assert.deepStrictEqual(found, { exitCode: 0, warning: "", output: "run-id=30\n" })
    })
  )

  it.effect("reports nothing when no snapshot can be trusted", () =>
    Effect.gen(function* () {
      const found = yield* find(200, [artifact({ id: 40, created_at: "2026-01-04T00:00:00Z", fork: true })])
      assert.deepStrictEqual(found, { exitCode: 0, warning: "", output: "" })
    })
  )

  it.effect("warns and lets the run continue when the lookup is refused", () =>
    Effect.gen(function* () {
      const found = yield* find(403, [])
      assert.strictEqual(found.exitCode, 0)
      assert.strictEqual(found.output, "")
      assert.match(found.warning, /^::warning::Could not look up saved decisions/u)
    })
  )
})
