import * as Os from "node:os"

import * as Array from "effect/Array"
import { flow, pipe } from "effect/Function"
import * as Option from "effect/Option"
import * as Record from "effect/Record"
import * as String from "effect/String"

import PackageJson from "../package.json" with { type: "json" }

/** The packages whose frames are kept, so that none of a project's own files are named. */
const packages = new Set([
  "traits",
  "effect",
  "@effect/platform-node-shared",
  ...Record.keys(PackageJson.dependencies),
  ...Record.keys(PackageJson.peerDependencies)
])

/** Node.js lists every system error code but the ones for a failed DNS lookup. */
const systemCodes = new Set([...Record.keys(Os.constants.errno), "ENOTFOUND", "EAI_AGAIN"])

/** The type of an error, with its code when it has a known one, as in `Error [ENOENT]`. The first line is the error itself. Node.js writes its own codes in the brackets, on a line that can follow the type. */
const errorType = (line: string, index: number) =>
  pipe(
    line,
    String.match(index === 0 ? /^[^\s:]+/u : /^ *(?:\[cause\]: [^\s:]+|[A-Za-z]+ \[ERR_[A-Z0-9_]+\](?=:))/u),
    Option.map(([type]) =>
      pipe(
        line,
        String.split(/\W+/u),
        Array.findFirst((word) => systemCodes.has(word)),
        Option.match({ onNone: () => type, onSome: (code) => `${type} [${code}]` })
      )
    )
  )

/** A frame in one of the packages or in Node.js, without the directory the package is installed in. */
const frame = flow(
  String.match(
    /^(?<at> +at (?:[^/\\]+ \()?)(?:.*[/\\]node_modules[/\\])?(?<source>(?:@[^/\\]+[/\\])?[^/\\]+)(?<position>.*:\d+:\d+\)?)/u
  ),
  Option.flatMap((match) => Option.fromUndefinedOr(match.groups)),
  Option.filter((groups) => String.startsWith("node:")(groups.source!) || packages.has(groups.source!)),
  Option.map((groups) => `${groups.at}${groups.source}${groups.position}`)
)

/** A stack trace without what its errors said, since a message can quote anything: a path, a file or the output of a command. */
export const redact = flow(
  // Traits' own files are named the same whether it is installed or run from source, where it is in no node_modules.
  String.replaceAll(new URL("../", import.meta.url).href, "/node_modules/traits/"),
  String.split("\n"),
  Array.map((line, index) => Option.orElse(frame(line), () => errorType(line, index))),
  Array.getSomes,
  Array.join("\n")
)
