import { Effect, Option, Schema as S, Scope, String } from "effect"
import { parse } from "oxc-parser"

import { Checks, GlobPatterns, Line, Offset, OffsetRange, WorkspacePath } from "../schema/index.ts"
import * as JsonString from "../util/JsonString.ts"
import { RetrievalOutcome } from "./RetrievalObservation.ts"
import type { RetrievalRequest } from "./RetrievalRequest.ts"

const file = S.Struct({ path: WorkspacePath })
const moduleRequest = S.Struct({
  strategy: S.Literals(["imports", "exports"]),
  scope: file,
  parameters: S.Record(S.String, S.Never)
})
const excerpt = S.Struct({
  strategy: S.Literal("excerpt"),
  scope: file,
  parameters: S.Struct({ start: Line, end: Line }).check(S.makeFilter(({ start, end }) => start <= end))
})
const search = S.Struct({
  strategy: S.Literal("search"),
  scope: S.Struct({ include: GlobPatterns.GlobPatterns }),
  parameters: S.Struct({ literal: S.String.check(Checks.isNonBlankPattern, S.isPattern(/^[^\r\n]+$/u)) })
})

export type SemanticRequest = typeof SemanticRequest.Type
export const SemanticRequest = S.Struct({
  strategy: S.Literals(["declaration", "type"]),
  scope: file,
  parameters: S.Union([S.Struct({ offset: Offset }), OffsetRange.OffsetRange])
})

export type StrategyRequest = typeof StrategyRequest.Type
export const StrategyRequest = S.Union([moduleRequest, excerpt, search, SemanticRequest])
const decode = S.decodeUnknownOption(StrategyRequest, { onExcessProperty: "error" })
const unresolved = RetrievalOutcome.cases.Unresolved.make({})
const unsupported = RetrievalOutcome.cases.Unsupported.make({})
const encode = JsonString.encodeCompact(S.Json)

const complete = Effect.fnUntraced(function* (question: string, value: S.Json) {
  const evidence = yield* encode(value)
  return yield* S.decodeEffect(RetrievalOutcome.cases.Complete)({ _tag: "Complete", question, evidence })
})

/** Direct top-level syntax only. A star export does not establish which names its target exports. */
const declarations = Effect.fnUntraced(function* (
  path: WorkspacePath,
  content: string,
  strategy: "imports" | "exports"
) {
  if (!/\.[cm]?[jt]sx?$/iu.test(path)) return unsupported
  const parsed = yield* Effect.tryPromise({
    try: () => parse(String.toLowerCase(path), content, { sourceType: "unambiguous" }),
    catch: () => unresolved
  }).pipe(Effect.option)
  if (Option.isNone(parsed) || parsed.value.errors.length > 0) return unresolved
  const statements: Array<string> = []
  for (const node of parsed.value.program.body) {
    const imported = node.type === "ImportDeclaration" || node.type === "TSImportEqualsDeclaration"
    const exported =
      node.type === "ExportAllDeclaration" ||
      node.type === "ExportDefaultDeclaration" ||
      node.type === "ExportNamedDeclaration" ||
      node.type === "TSExportAssignment" ||
      node.type === "TSNamespaceExportDeclaration"
    if (strategy === "imports" ? imported : exported) statements.push(String.slice(content, node.start, node.end))
  }
  return yield* complete(strategy === "imports" ? "import-declarations" : "export-declarations", statements)
})

/** The host supplies every eligible path. Undefined marks an unreadable file, which precludes an exhaustive search. */
export const make = Effect.fn("Retrieval.RequestResolver.make")(function* (
  files: ReadonlyMap<WorkspacePath, string | undefined>,
  maxMatches: number
) {
  const scope = yield* Effect.scope
  const compiler = yield* Effect.cached(
    Effect.gen(function* () {
      const Compiler = yield* Effect.promise(() => import("../Typescript/Compiler.ts"))
      const { resolve } = yield* Effect.promise(() => import("../Typescript/resolve.ts"))
      const api = yield* Compiler.make(files)
      return { resolve, api }
    }).pipe(Scope.provide(scope))
  )
  return Effect.fn("Retrieval.RequestResolver.resolve")(function* (request: RetrievalRequest) {
    const decoded = decode(request)
    if (Option.isNone(decoded)) return unsupported
    const query = decoded.value
    if (query.strategy === "search") {
      const includes = GlobPatterns.matcher(query.scope.include)
      const hits: Array<S.Json> = []
      for (const [path, content] of files) {
        if (!includes(path)) continue
        if (content === undefined) return unresolved
        if (!String.includes(content, query.parameters.literal)) continue
        for (const [index, text] of String.split(content, /\r\n?|\n/u).entries()) {
          if (!String.includes(text, query.parameters.literal)) continue
          if (hits.length >= maxMatches) return RetrievalOutcome.cases.Truncated.make({})
          hits.push({ path, line: index + 1, text })
        }
      }
      return yield* complete("literal-occurrences", hits)
    }
    const { path } = query.scope
    const content = files.get(path)
    if (content === undefined) return unresolved
    if (query.strategy === "excerpt") {
      const { start, end } = query.parameters
      const lines = String.split(content, /\r\n?|\n/u)
      if (end > lines.length) return unresolved
      return yield* complete("line-excerpt", lines.slice(start - 1, end))
    }
    if (query.strategy === "declaration" || query.strategy === "type") {
      if (!/\.(?:[cm]?ts|tsx)$/iu.test(path)) return unsupported
      return yield* compiler.pipe(
        Effect.flatMap(({ api, resolve }) => resolve(api, query, maxMatches)),
        Effect.catchIf(
          (error) => error === "Unresolved",
          () => Effect.succeed(unresolved)
        )
      )
    }
    return yield* declarations(path, content, query.strategy)
  })
})
