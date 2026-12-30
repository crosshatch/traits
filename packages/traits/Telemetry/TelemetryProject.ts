import * as Effect from "effect/Effect"
import { flow } from "effect/Function"
import * as ChildProcess from "effect/process/ChildProcess"
import * as S from "effect/Schema"
import * as String from "effect/String"

import { Digest } from "../schema/index.ts"
import * as ProcessUtil from "../util/ProcessUtil.ts"

/** The repository an origin URL names, the same whether it was cloned over SSH or HTTPS: its host and path in lower case, without a scheme, a user or a trailing .git. */
export const repository = flow(
  String.trim,
  String.toLowerCase,
  String.replace(/^[a-z+]+:\/\//u, ""),
  String.replace(/^[^@/]+@/u, ""),
  String.replace(":", "/"),
  String.replace(/\/+$/u, ""),
  String.replace(/\.git$/u, "")
)

/** A digest of the repository that the working directory's origin remote names, which fails when Git reports none within a second. Never the URL. */
export const id = ChildProcess.make("git", ["config", "--get", "remote.origin.url"]).pipe(
  ProcessUtil.run,
  ProcessUtil.checked,
  Effect.map(repository),
  Effect.filterOrFail(String.isNonEmpty),
  Effect.flatMap(Digest.fromJson(S.String)),
  Effect.timeout("1 second")
)
