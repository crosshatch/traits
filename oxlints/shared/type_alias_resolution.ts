import { Array, Option, Predicate, Record } from "effect"
import type { ESTree } from "vite-plus/lint/plugins"

import { lexicalTypeParameterNames } from "./lexical_type_parameter_names.ts"

type VisitorKeys = Readonly<Record<string, readonly string[]>>
type DeclarationBlock = ESTree.Node

type TypeBinding = {
  readonly alias: ESTree.TSTypeAliasDeclaration | null
  readonly name: string
  readonly block: DeclarationBlock
}

type Substitution = {
  readonly substitutions: Substitutions
  readonly type: ESTree.TSType
}

type Substitutions = ReadonlyMap<string, Substitution>

export type TypeAliasEnvironment = {
  readonly aliases: readonly ESTree.TSTypeAliasDeclaration[]
  readonly bindingsByName: ReadonlyMap<string, readonly TypeBinding[]>
  readonly visitorKeys: VisitorKeys
}

export type ResolvedTypeMatcher = (type: ESTree.TSType, matches: (child: ESTree.TSType) => boolean) => boolean

const environmentsByProgram = new WeakMap<ESTree.Program, TypeAliasEnvironment>()

function isNode(value: unknown): value is ESTree.Node {
  return Predicate.hasProperty(value, "type") && Predicate.isString(value.type)
}

function enclosingBlock(node: ESTree.Node): DeclarationBlock {
  let current: ESTree.Node | null = node.parent
  while (current !== null) {
    if (
      current.type === "Program" ||
      current.type === "BlockStatement" ||
      current.type === "TSModuleBlock" ||
      current.type === "StaticBlock" ||
      current.type === "SwitchStatement"
    ) {
      return current
    }
    current = current.parent
  }
  return node
}

function declaredTypeBinding(node: ESTree.Node): {
  readonly alias: ESTree.TSTypeAliasDeclaration | null
  readonly name: string
} | null {
  if (node.type === "TSTypeAliasDeclaration") {
    return { alias: node, name: node.id.name }
  }
  if (
    node.type === "TSInterfaceDeclaration" ||
    node.type === "TSEnumDeclaration" ||
    node.type === "ClassDeclaration" ||
    node.type === "ClassExpression"
  ) {
    return node.id === null ? null : { alias: null, name: node.id.name }
  }
  if (
    node.type === "ImportSpecifier" ||
    node.type === "ImportDefaultSpecifier" ||
    node.type === "ImportNamespaceSpecifier"
  ) {
    return { alias: null, name: node.local.name }
  }
  return null
}

function collectTypeBindings({
  node,
  visitorKeys,
  bindingsByName,
  aliases
}: {
  readonly node: ESTree.Node
  readonly visitorKeys: VisitorKeys
  readonly bindingsByName: Map<string, TypeBinding[]>
  readonly aliases: ESTree.TSTypeAliasDeclaration[]
}): void {
  const declared = declaredTypeBinding(node)
  if (declared !== null) {
    const bindings = bindingsByName.get(declared.name) ?? []
    bindings.push({ ...declared, block: enclosingBlock(node) })
    bindingsByName.set(declared.name, bindings)
    if (declared.alias !== null) {
      aliases.push(declared.alias)
    }
  }

  const fields: Record.ReadonlyRecord<string, unknown> = { ...node }
  for (const key of visitorKeys[node.type] ?? []) {
    const value = Option.getOrUndefined(Record.get(fields, key))
    if (isNode(value)) {
      collectTypeBindings({ node: value, visitorKeys, bindingsByName, aliases })
      continue
    }
    if (!Array.isArray(value)) {
      continue
    }
    for (const child of value) {
      if (isNode(child)) {
        collectTypeBindings({ node: child, visitorKeys, bindingsByName, aliases })
      }
    }
  }
}

/** Collect every lexical type alias and competing type binding in a program. */
export function createTypeAliasEnvironment(program: ESTree.Program, visitorKeys: VisitorKeys): TypeAliasEnvironment {
  const cached = environmentsByProgram.get(program)
  if (cached !== undefined) {
    return cached
  }
  const bindingsByName = new Map<string, TypeBinding[]>()
  const aliases: ESTree.TSTypeAliasDeclaration[] = []
  collectTypeBindings({ node: program, visitorKeys, bindingsByName, aliases })
  const environment = { aliases, bindingsByName, visitorKeys }
  environmentsByProgram.set(program, environment)
  return environment
}

function ancestorDistance(ancestor: ESTree.Node, node: ESTree.Node): number | null {
  let current: ESTree.Node | null = node
  let distance = 0
  while (current !== null) {
    if (current === ancestor) {
      return distance
    }
    current = current.parent
    distance += 1
  }
  return null
}

function nearestTypeBindings({
  name,
  use,
  environment
}: {
  readonly name: string
  readonly use: ESTree.Node
  readonly environment: TypeAliasEnvironment
}): readonly TypeBinding[] {
  const candidates = environment.bindingsByName.get(name) ?? []
  let nearestDistance = Number.POSITIVE_INFINITY
  let nearest: TypeBinding[] = []
  for (const candidate of candidates) {
    const distance = ancestorDistance(candidate.block, use)
    if (distance === null || distance > nearestDistance) {
      continue
    }
    if (distance === nearestDistance) {
      nearest.push(candidate)
      continue
    }
    nearestDistance = distance
    nearest = [candidate]
  }
  return nearest
}

/** Resolve the nearest visible alias with this name, respecting lexical shadowing. */
export function visibleTypeAlias({
  name,
  use,
  environment
}: {
  readonly name: string
  readonly use: ESTree.Node
  readonly environment: TypeAliasEnvironment
}): ESTree.TSTypeAliasDeclaration | null {
  if (lexicalTypeParameterNames(use, environment.visitorKeys).has(name)) {
    return null
  }
  const bindings = nearestTypeBindings({ name, use, environment })
  return bindings.length === 1 ? (bindings[0]?.alias ?? null) : null
}

/** Return whether a local declaration shadows a built-in type at this use. */
export function hasVisibleTypeBinding({
  name,
  use,
  environment
}: {
  readonly name: string
  readonly use: ESTree.Node
  readonly environment: TypeAliasEnvironment
}): boolean {
  return (
    lexicalTypeParameterNames(use, environment.visitorKeys).has(name) ||
    Array.isReadonlyArrayNonEmpty(nearestTypeBindings({ name, use, environment }))
  )
}

function typeReferenceName(type: ESTree.TSTypeReference): string | null {
  return type.typeName.type === "Identifier" ? type.typeName.name : null
}

function aliasSubstitutions({
  alias,
  reference,
  base
}: {
  readonly alias: ESTree.TSTypeAliasDeclaration
  readonly reference: ESTree.TSTypeReference
  readonly base: Substitutions
}): Substitutions | null {
  const parameters = alias.typeParameters?.params ?? []
  const arguments_ = reference.typeArguments?.params ?? []
  const next = new Map(base)
  for (const [index, parameter] of parameters.entries()) {
    const explicitArgument = arguments_[index]
    const argument = explicitArgument ?? parameter.default
    if (argument === null || argument === undefined) {
      return null
    }
    const argumentSubstitutions = explicitArgument === undefined ? next : base
    next.set(parameter.name.name, {
      type: argument,
      substitutions: new Map(argumentSubstitutions)
    })
  }
  return next
}

/** Match a type after resolving visible aliases and substituting their type parameters. */
export function resolvedTypeMatches({
  type,
  environment,
  matcher
}: {
  readonly type: ESTree.TSType
  readonly environment: TypeAliasEnvironment
  readonly matcher: ResolvedTypeMatcher
}): boolean {
  const evaluate = ({
    current,
    substitutions,
    resolvingAliases
  }: {
    readonly current: ESTree.TSType
    readonly substitutions: Substitutions
    readonly resolvingAliases: ReadonlySet<ESTree.TSTypeAliasDeclaration>
  }): boolean => {
    if (current.type === "TSTypeReference") {
      const name = typeReferenceName(current)
      if (name !== null) {
        const substitution = substitutions.get(name)
        if (substitution !== undefined && (current.typeArguments?.params.length ?? 0) === 0) {
          return evaluate({ current: substitution.type, substitutions: substitution.substitutions, resolvingAliases })
        }
        const alias = visibleTypeAlias({ name, use: current, environment })
        if (alias !== null && !resolvingAliases.has(alias)) {
          const nextSubstitutions = aliasSubstitutions({ alias, reference: current, base: substitutions })
          if (nextSubstitutions !== null) {
            const nextResolving = new Set([...resolvingAliases, alias])
            return evaluate({
              current: alias.typeAnnotation,
              substitutions: nextSubstitutions,
              resolvingAliases: nextResolving
            })
          }
        }
      }
    }
    return matcher(current, (child) => evaluate({ current: child, substitutions, resolvingAliases }))
  }

  return evaluate({ current: type, substitutions: new Map(), resolvingAliases: new Set() })
}
