import * as Array from "effect/Array"
import { pipe } from "effect/Function"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as String from "effect/String"
import {
  type Context,
  defineRule,
  type ESTree,
  type Fix,
  type Fixer,
  type Scope,
  type Variable
} from "vite-plus/lint/plugins"

import { resolveBarrelExports } from "./shared/barrel_exports.ts"

/** A module specifier, or a regular expression that matches one. */
export type SpecifierMatcher = string | { readonly pattern: string; readonly flags?: string }

export interface PreferNamespaceImportOptions {
  /**
   * Barrels whose modules are imported as namespaces. A string matches itself and every path under it. A pattern is
   * tested against each path prefix of the import source, so `^effect/[a-z][-a-z0-9]*$` finds the barrel `effect/http`
   * in `effect/http/HttpClient`. The longest match wins.
   */
  readonly packages?: readonly SpecifierMatcher[]
  /** Modules imported by name instead. Strings and patterns are both tested against the whole import source. */
  readonly exceptions?: readonly SpecifierMatcher[]
}

interface Edit {
  readonly start: number
  readonly end: number
  readonly text: string
}

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/u

const matcherSchema = {
  anyOf: [
    { type: "string", minLength: 1 },
    {
      type: "object",
      properties: {
        pattern: { type: "string", minLength: 1 },
        flags: { type: "string" }
      },
      required: ["pattern"],
      additionalProperties: false
    }
  ]
} as const

/** Compile a matcher, without the global flag, which would make each test depend on the last. */
const compileMatcher = (matcher: SpecifierMatcher): string | RegExp =>
  Predicate.isString(matcher)
    ? matcher
    : new RegExp(matcher.pattern, pipe(matcher.flags ?? "", String.replaceAll("g", "")))

const isException = (source: string, exceptions: readonly (string | RegExp)[]) =>
  Array.some(exceptions, (exception) => (Predicate.isString(exception) ? source === exception : exception.test(source)))

/** Path prefixes of `source`, shortest first: `a/b/c` gives `a`, `a/b` and `a/b/c`. */
const pathPrefixes = (source: string) => {
  const segments = pipe(source, String.split("/"))
  return Array.map(segments, (_, index) => pipe(segments, Array.take(index + 1), Array.join("/")))
}

/** The longest path prefix of `source` that names a configured barrel, or null. */
const findBarrel = (source: string, packages: readonly (string | RegExp)[]) =>
  pipe(
    pathPrefixes(source),
    Array.findLast((prefix) =>
      Array.some(packages, (barrel) => (Predicate.isString(barrel) ? prefix === barrel : barrel.test(prefix)))
    ),
    Option.getOrNull
  )

const importedName = ({ imported }: ESTree.ImportSpecifier) =>
  imported.type === "Identifier" ? imported.name : imported.value

/**
 * Whether `binding.name` can be bound at module level without clashing with, or being shadowed by, another declaration visible
 * from `binding.scope`. The `binding.removed` variables are about to be deleted.
 */
const isNameFree = (binding: {
  readonly name: string
  readonly removed: ReadonlySet<Variable>
  readonly scope: Scope
}) => {
  let current: Scope | null = binding.scope
  while (current !== null && current.type !== "global") {
    const variable = current.set.get(binding.name)
    if (variable !== undefined && !binding.removed.has(variable)) {
      return false
    }
    current = current.upper
  }
  return true
}

/** Whether the file uses a global `name` that a new module-level binding would capture. */
const isGlobalNameUsed = (context: Context, name: string) => {
  const { globalScope } = context.sourceCode.scopeManager
  return (
    globalScope !== null &&
    (Array.some(globalScope.through, (reference) => reference.identifier.name === name) ||
      Array.isReadonlyArrayNonEmpty(globalScope.set.get(name)?.references ?? []))
  )
}

/** Write an import of `clause` in the quote and semicolon style of the declaration it replaces. */
const importStatement = (
  context: Context,
  {
    clause,
    node,
    source
  }: { readonly clause: string; readonly node: ESTree.ImportDeclaration; readonly source: string }
) => {
  const text = context.sourceCode.getText(node)
  const quote = pipe(node.source.raw ?? "", String.startsWith("'")) ? "'" : '"'
  return `import ${clause} from ${quote}${source}${quote}${pipe(text, String.endsWith(";")) ? ";" : ""}`
}

/** Another declaration's namespace import of the module `node` imports, or null. */
const findNamespaceImport = (node: ESTree.ImportDeclaration) => {
  if (node.parent.type !== "Program") {
    return null
  }
  for (const statement of node.parent.body) {
    if (statement === node || statement.type !== "ImportDeclaration" || statement.source.value !== node.source.value) {
      continue
    }
    for (const specifier of statement.specifiers) {
      if (specifier.type === "ImportNamespaceSpecifier") {
        return { declaration: statement, specifier }
      }
    }
  }
  return null
}

/**
 * Split `import { Effect, pipe } from "effect"` into `import * as Effect from "effect/Effect"` and
 * `import { pipe } from "effect/Function"`, following the barrel's own re-exports.
 */
const fixBarrelImport = (
  context: Context,
  { barrel, node }: { readonly barrel: string; readonly node: ESTree.ImportDeclaration }
): readonly Edit[] | null => {
  const exports = resolveBarrelExports(barrel, context.filename)
  if (exports === null) {
    return null
  }
  const typeOnly = node.importKind === "type"
  const statements: string[] = []
  const namedBySource = new Map<string, string[]>()
  for (const specifier of node.specifiers) {
    const target = specifier.type === "ImportSpecifier" ? exports.get(importedName(specifier)) : undefined
    if (specifier.type !== "ImportSpecifier" || target === undefined) {
      return null
    }
    const local = specifier.local.name
    const typeSpecifier = specifier.importKind === "type"
    if (target.kind === "namespace") {
      statements.push(
        importStatement(context, {
          clause: `${typeOnly || typeSpecifier ? "type " : ""}* as ${local}`,
          node,
          source: target.source
        })
      )
      continue
    }
    const binding = target.name === local ? local : `${target.name} as ${local}`
    const named = namedBySource.get(target.source) ?? []
    named.push(!typeOnly && typeSpecifier ? `type ${binding}` : binding)
    namedBySource.set(target.source, named)
  }
  for (const [source, named] of namedBySource) {
    statements.push(
      importStatement(context, { clause: `${typeOnly ? "type " : ""}{ ${Array.join(named, ", ")} }`, node, source })
    )
  }
  return [{ start: node.start, end: node.end, text: Array.join(statements, "\n") }]
}

/**
 * Turn `import { succeed } from "effect/Effect"` into `import * as Effect from "effect/Effect"` and qualify each use of
 * `succeed`, reusing a namespace import of the module that the file already has.
 */
const fixNamedToNamespace = (
  context: Context,
  { defaultNamespace, node }: { readonly defaultNamespace: string; readonly node: ESTree.ImportDeclaration }
): readonly Edit[] | null => {
  const { sourceCode } = context
  const typeOnly =
    node.importKind === "type" ||
    Array.every(node.specifiers, (specifier) => specifier.type === "ImportSpecifier" && specifier.importKind === "type")
  const existing = findNamespaceImport(node)
  if (existing?.declaration.importKind === "type" && !typeOnly) {
    return null
  }
  const namespace = existing?.specifier.local.name ?? defaultNamespace
  const removed = new Set([
    ...sourceCode.getDeclaredVariables(node),
    ...(existing === null ? [] : sourceCode.getDeclaredVariables(existing.specifier))
  ])
  if (
    !IDENTIFIER.test(namespace) ||
    !isNameFree({ name: namespace, removed, scope: sourceCode.getScope(node) }) ||
    (existing === null && isGlobalNameUsed(context, namespace))
  ) {
    return null
  }

  const edits: Edit[] = []
  for (const specifier of node.specifiers) {
    if (specifier.type !== "ImportSpecifier" || !IDENTIFIER.test(importedName(specifier))) {
      return null
    }
    const member = `${namespace}.${importedName(specifier)}`
    for (const { from, identifier } of Array.flatMap(
      sourceCode.getDeclaredVariables(specifier),
      (variable) => variable.references
    )) {
      const { parent } = identifier
      if (parent.type === "ExportSpecifier" || !isNameFree({ name: namespace, removed, scope: from })) {
        return null
      }
      edits.push(
        parent.type === "Property" && parent.shorthand
          ? { start: parent.start, end: parent.end, text: `${identifier.name}: ${member}` }
          : { start: identifier.start, end: identifier.end, text: member }
      )
    }
  }
  const clause = `${typeOnly ? "type " : ""}* as ${namespace}`
  edits.push({
    start: node.start,
    end: node.end,
    text: existing === null ? importStatement(context, { clause, node, source: node.source.value }) : ""
  })
  return edits
}

/** The member that `identifier`, a use of a namespace, reads from it, or null when the namespace is used whole. */
const namespaceMember = (identifier: ESTree.Node) => {
  const { parent } = identifier
  if (
    parent?.type === "MemberExpression" &&
    parent.object === identifier &&
    !parent.computed &&
    !parent.optional &&
    parent.property.type === "Identifier"
  ) {
    return { isValue: true, name: parent.property.name, node: parent }
  }
  return parent?.type === "TSQualifiedName" && parent.left === identifier
    ? { isValue: false, name: parent.right.name, node: parent }
    : null
}

/**
 * Turn `import * as Function from "effect/Function"` into `import { pipe } from "effect/Function"` and unqualify each
 * use of `Function.pipe`.
 */
const fixNamespaceToNamed = (context: Context, node: ESTree.ImportDeclaration): readonly Edit[] | null => {
  if (node.specifiers.length !== 1) {
    return null
  }
  const { sourceCode } = context
  const removed = new Set(sourceCode.getDeclaredVariables(node))
  const isValueByMember = new Map<string, boolean>()
  const edits: Edit[] = []
  for (const { from, identifier } of Array.flatMap([...removed], (variable) => variable.references)) {
    const member = namespaceMember(identifier)
    if (member === null || !isNameFree({ name: member.name, removed, scope: from })) {
      return null
    }
    isValueByMember.set(member.name, (isValueByMember.get(member.name) ?? false) || member.isValue)
    edits.push({ start: member.node.start, end: member.node.end, text: member.name })
  }
  const scope = sourceCode.getScope(node)
  const members = [...isValueByMember]
  if (
    Array.isReadonlyArrayEmpty(members) ||
    Array.some(members, ([name]) => !isNameFree({ name, removed, scope }) || isGlobalNameUsed(context, name))
  ) {
    return null
  }
  const typeOnly = node.importKind === "type"
  const named = Array.map(members, ([name, isValue]) => (typeOnly || isValue ? name : `type ${name}`))
  edits.push({
    start: node.start,
    end: node.end,
    text: importStatement(context, {
      clause: `${typeOnly ? "type " : ""}{ ${Array.join(named, ", ")} }`,
      node,
      source: node.source.value
    })
  })
  return edits
}

/** Import attributes are never rewritten, because the module they apply to would change. */
const toFix = (node: ESTree.ImportDeclaration, edits: () => readonly Edit[] | null) => {
  const fix = Array.isReadonlyArrayEmpty(node.attributes) ? edits() : null
  return (fixer: Fixer): Fix[] | null =>
    fix === null ? null : Array.map(fix, (edit) => fixer.replaceTextRange([edit.start, edit.end], edit.text))
}

export const preferNamespaceImport = defineRule({
  meta: {
    type: "suggestion",
    fixable: "code",
    docs: {
      description:
        "Require a namespace import of the individual module instead of named imports from a configured barrel, and named imports from the modules configured as exceptions."
    },
    messages: {
      barrelImport: "Import `{{name}}` from its `{{barrel}}/*` module instead of the `{{barrel}}` barrel.",
      namespaceImport: 'Import `{{source}}` as a namespace: `import * as {{namespace}} from "{{source}}"`.',
      namedImport: "Import the members of `{{source}}` by name instead of importing it as a namespace."
    },
    schema: [
      {
        type: "object",
        properties: {
          packages: { type: "array", items: matcherSchema, uniqueItems: true },
          exceptions: { type: "array", items: matcherSchema, uniqueItems: true }
        },
        additionalProperties: false
      }
    ]
  },
  createOnce(context) {
    let packages: readonly (string | RegExp)[] = []
    let exceptions: readonly (string | RegExp)[] = []

    return {
      before() {
        const options = (context.options[0] ?? {}) as PreferNamespaceImportOptions
        packages = Array.map(options.packages ?? [], compileMatcher)
        exceptions = Array.map(options.exceptions ?? [], compileMatcher)
      },
      ImportDeclaration(node) {
        const source = node.source.value
        if (isException(source, exceptions)) {
          for (const specifier of node.specifiers) {
            if (specifier.type === "ImportNamespaceSpecifier") {
              context.report({
                node: specifier,
                messageId: "namedImport",
                data: { source },
                fix: toFix(node, () => fixNamespaceToNamed(context, node))
              })
            }
          }
          return
        }

        const barrel = findBarrel(source, packages)
        const named = Array.filter(node.specifiers, (specifier) => specifier.type !== "ImportNamespaceSpecifier")
        if (barrel === null || Array.isReadonlyArrayEmpty(named)) {
          return
        }
        if (source === barrel) {
          const fix = toFix(node, () => fixBarrelImport(context, { barrel, node }))
          for (const specifier of named) {
            context.report({
              node: specifier,
              messageId: "barrelImport",
              data: { name: specifier.type === "ImportSpecifier" ? importedName(specifier) : "default", barrel },
              fix
            })
          }
          return
        }
        const namespace = pipe(source, String.split("/"), Array.lastNonEmpty)
        context.report({
          node,
          messageId: "namespaceImport",
          data: { source, namespace },
          fix: toFix(node, () => fixNamedToNamespace(context, { defaultNamespace: namespace, node }))
        })
      }
    }
  }
})
