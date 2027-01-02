import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import { pipe } from "effect/Function"
import * as Path from "effect/Path"
import * as ChildProcess from "effect/process/ChildProcess"
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner"
import * as S from "effect/Schema"
import * as String from "effect/String"

import * as Github from "../Github/index.ts"
import * as ProcessUtil from "../util/ProcessUtil.ts"
import * as FakeGithub from "./FakeGithub.ts"
import * as TempRepo from "./TempRepo.ts"

export const git = (directory: string, args: ReadonlyArray<string>) =>
  ChildProcess.make("git", ["-C", directory, "-c", "user.name=t", "-c", "user.email=t@example.com", ...args]).pipe(
    ProcessUtil.run,
    ProcessUtil.checked,
    Effect.map(String.trim)
  )

export const definition = (name: string) =>
  `---\nname: ${name}\nsubject: Functions.\nassertion: Functions are named.\npurpose: Names help readers.\n---\n`

export const repository = "acme/shared"

const pullRequests = `https://github.test/${repository}/pull/`

/**
 * A bare repository holding traits/shared.trait on main, standing in for one on GitHub, and a process spawner whose gh
 * answers for it: it opens pull requests against the repository and merges them by squashing. The state says who the
 * user is to the repository and whether merging works.
 */
export const make = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
  const remote = yield* fs.makeTempDirectoryScoped().pipe(Effect.flatMap(fs.realPath))
  const scratch = yield* fs.makeTempDirectoryScoped().pipe(Effect.flatMap(fs.realPath))
  yield* git(remote, ["init", "--quiet", "--bare", "--initial-branch=main"])
  yield* git(scratch, ["clone", "--quiet", remote, "."])
  yield* git(scratch, ["checkout", "--quiet", "-b", "main"])
  const state = {
    administrator: true,
    mergeable: true,
    pullRequests: new Map<string, Github.PullRequest>()
  }
  /** Commits a trait to main as someone else would. */
  const upstream = Effect.fnUntraced(function* (name: string) {
    yield* git(scratch, ["pull", "--quiet", "origin", "main"]).pipe(Effect.ignore)
    yield* TempRepo.write({ root: scratch, file: `traits/${name}.trait`, content: definition(name) })
    yield* git(scratch, ["add", "."])
    yield* git(scratch, ["commit", "--quiet", "-m", name])
    yield* git(scratch, ["push", "--quiet", "origin", "main"])
  })
  yield* upstream("shared")
  /** Clones the repository into a directory of a project and stages it there as a submodule. */
  const attach = Effect.fnUntraced(function* (root: string, submodule: string) {
    const directory = path.join(root, submodule)
    yield* git(root, ["clone", "--quiet", remote, submodule])
    yield* git(directory, ["config", "user.name", "t"])
    yield* git(directory, ["config", "user.email", "t@example.com"])
    yield* git(root, ["add", submodule])
    return directory
  })
  const flag = (args: ReadonlyArray<string>, name: string) => args[args.indexOf(name) + 1] ?? ""
  const answer = Effect.fnUntraced(function* (args: ReadonlyArray<string>) {
    const [group, action] = args
    if (group === "repo") {
      return yield* pipe(
        {
          nameWithOwner: repository,
          viewerPermission: state.administrator ? "ADMIN" : "WRITE",
          defaultBranchRef: { name: "main" }
        },
        S.encodeEffect(S.fromJsonString(Github.RepositoryView))
      )
    }
    if (action === "list") {
      const found = state.pullRequests.get(flag(args, "--head"))
      return yield* pipe(
        found === undefined ? [] : [found],
        S.encodeEffect(Github.PullRequest.pipe(S.Array, S.fromJsonString))
      )
    }
    if (action === "create") {
      const head = flag(args, "--head")
      state.pullRequests.set(head, { url: `${pullRequests}${head}`, state: "OPEN" })
      return `${pullRequests}${head}\n`
    }
    if (!state.mergeable) {
      return undefined
    }
    const url = args[2] ?? ""
    const head = pipe(url, String.slice(pullRequests.length))
    yield* git(scratch, ["fetch", "--quiet", "origin"])
    yield* git(scratch, ["reset", "--quiet", "--hard", "origin/main"])
    yield* git(scratch, ["merge", "--quiet", "--squash", `origin/${head}`])
    yield* git(scratch, ["commit", "--quiet", "-m", "merged"])
    yield* git(scratch, ["push", "--quiet", "origin", "main", `:${head}`])
    state.pullRequests.set(head, { url, state: "MERGED" })
    return ""
  })
  return {
    remote,
    state,
    upstream,
    attach,
    layer: FakeGithub.layer({ spawner, answer })
  }
})
