import { Array, Effect, Schema as S, String } from "effect"
import { Digest as Crypto } from "effect/crypto"
import Package from "typescript/package.json" with { type: "json" }
import * as Ast from "typescript/unstable/ast"
import * as Ts from "typescript/unstable/async"

import type { SemanticRequest } from "../Retrieval/RequestResolver.ts"
import { RetrievalOutcome } from "../Retrieval/RetrievalObservation.ts"
import { Digest } from "../schema/index.ts"
import * as JsonString from "../util/JsonString.ts"
import * as Compiler from "./Compiler.ts"

/** An exact UTF-16 offset selects an identifier. A segment selects the calls whose callees it contains. */
const sites = (source: Ast.SourceFile, parameters: SemanticRequest["parameters"]) => {
  const nodes: Array<Ast.Identifier> = []
  if ("offset" in parameters) {
    if (parameters.offset >= source.text.length) return nodes
    const token = Ast.getTokenAtPosition(source, parameters.offset)
    if (Ast.isIdentifier(token) && token.getStart(source) <= parameters.offset && parameters.offset < token.end)
      nodes.push(token)
    return nodes
  }
  if (parameters.end > source.text.length) return nodes
  const visit = (node: Ast.Node): void => {
    if (node.end <= parameters.start || node.pos >= parameters.end) return
    if (Ast.isCallExpression(node)) {
      const callee = Ast.isPropertyAccessExpression(node.expression) ? node.expression.name : node.expression
      if (Ast.isIdentifier(callee) && callee.getStart(source) >= parameters.start && callee.end <= parameters.end)
        nodes.push(callee)
    }
    node.forEachChild(visit)
  }
  visit(source)
  return nodes
}

const callAt = (node: Ast.Identifier) => {
  const expression = Ast.isPropertyAccessExpression(node.parent) && node.parent.name === node ? node.parent : node
  return Ast.isCallExpression(expression.parent) && expression.parent.expression === expression
    ? expression.parent
    : undefined
}

const opaqueKinds = new Set<Ast.SyntaxKind>([
  Ast.SyntaxKind.AnyKeyword,
  Ast.SyntaxKind.UnknownKeyword,
  Ast.SyntaxKind.TypeReference,
  Ast.SyntaxKind.TypeQuery,
  Ast.SyntaxKind.ImportType
])

/** A displayed name alone can hide changes to a referenced type. Require a self-contained result. */
const opaque = (node: Ast.Node): boolean =>
  opaqueKinds.has(node.kind) || node.forEachChild((child) => (opaque(child) ? true : undefined)) === true

const fact = Effect.fnUntraced(function* (
  checker: Ts.Checker,
  node: Ast.Identifier,
  strategy: SemanticRequest["strategy"]
): Effect.fn.Return<S.Json | undefined, "Unresolved"> {
  const source = node.getSourceFile()
  const site = { name: node.text, offset: node.getStart(source) }
  const original = yield* Compiler.request(() => checker.getSymbolAtLocation(node))
  if (original === undefined) return
  // oxlint-disable-next-line eslint/no-bitwise -- SymbolFlags is a bit set.
  const aliased = (original.flags & Ts.SymbolFlags.Alias) !== 0
  const symbol = aliased ? yield* Compiler.request(() => checker.getAliasedSymbol(original)) : original
  if ((yield* Compiler.request(() => checker.isUnknownSymbol(symbol))) || symbol.declarations.length === 0) return
  const declarations: Array<S.Json> = []
  for (const handle of symbol.declarations) {
    if (!String.startsWith(handle.path, Compiler.root) || handle.kind === Ast.SyntaxKind.SourceFile) return
    const declaration = yield* Compiler.request(() => handle.resolve())
    if (declaration === undefined) return
    const file = declaration.getSourceFile()
    let statement = declaration
    while (!Ast.isSourceFile(statement.parent)) statement = statement.parent
    const path = String.slice(file.fileName, Compiler.root.length)
    declarations.push({
      path,
      name: symbol.name,
      ...(strategy === "declaration" && {
        text: String.slice(file.text, statement.getStart(file, true), statement.end)
      })
    })
  }
  if (strategy === "declaration") return { ...site, declarations }
  const call = callAt(node)
  const type = yield* Compiler.request(() => checker.getTypeAtLocation(call ?? node))
  if (type === undefined || type.isErrorType()) return
  const rendered = yield* Compiler.request(() =>
    checker.typeToTypeNode(type, call ?? node, Ts.NodeBuilderFlags.NoTruncation)
  )
  if (rendered === undefined || opaque(rendered)) return
  const text = yield* Compiler.request(() => checker.typeToString(type, call ?? node, Ts.NodeBuilderFlags.NoTruncation))
  if (text.length === 0 || /\.\.\.\s*\d+ more|\/workspace\//u.test(text)) return
  return { ...site, declarations, ...(call === undefined ? { type: text } : { returnType: text }) }
})

const analyze = Effect.fnUntraced(function* (snapshot: Ts.Snapshot, query: SemanticRequest, limit: number) {
  const path = Compiler.root + query.scope.path
  const project = yield* Compiler.request(() => snapshot.getDefaultProjectForFile(path))
  if (project === undefined) return
  const { program, checker } = project
  const source = yield* Compiler.request(() => program.getSourceFile(path))
  if (source === undefined) return
  const nodes = sites(source, query.parameters)
  if (nodes.length === 0) return
  if (nodes.length > limit) return "Truncated" as const
  const diagnostics = yield* Compiler.request(() =>
    Promise.all([
      program.getConfigFileParsingDiagnostics(),
      program.getSyntacticDiagnostics(path),
      program.getSemanticDiagnostics(path)
    ])
  )
  if (Array.some(Array.flatten(diagnostics), (item) => item.category === Ts.DiagnosticCategory.Error)) return
  const facts: Array<S.Json> = []
  for (const node of nodes) {
    const result = yield* fact(checker, node, query.strategy)
    if (result === undefined) return
    facts.push(result)
  }
  return { facts, options: project.compilerOptions }
})

export const resolve = Effect.fn("Typescript.resolve")(function* (api: Ts.API, query: SemanticRequest, limit: number) {
  const path = Compiler.root + query.scope.path
  const result = yield* Effect.acquireUseRelease(
    Compiler.request(() => api.updateSnapshot({ openFiles: [path] })),
    (snapshot) => analyze(snapshot, query, limit),
    (snapshot) => Effect.ignore(Compiler.request(() => snapshot.dispose()))
  )
  if (result === undefined) return RetrievalOutcome.cases.Unresolved.make({})
  if (result === "Truncated") return RetrievalOutcome.cases.Truncated.make({})
  const config = yield* Digest.fromJson(S.Unknown)(result.options).pipe(Effect.provide(Crypto.layerWebCrypto))
  const evidence = yield* JsonString.encodeCompact(S.Json)({ compiler: Package.version, config, facts: result.facts })
  const question = query.strategy === "declaration" ? "symbol-declarations" : "use-site-types"
  return yield* S.decodeEffect(RetrievalOutcome.cases.Complete)({ _tag: "Complete", question, evidence })
})
