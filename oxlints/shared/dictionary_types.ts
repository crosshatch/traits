import { Array } from "effect"
import type { ESTree } from "vite-plus/lint/plugins"

import {
  createTypeAliasEnvironment,
  hasVisibleTypeBinding,
  visibleTypeAlias,
  type TypeAliasEnvironment as LexicalTypeAliasEnvironment
} from "./type_alias_resolution.ts"

const BUILT_INS = new Set(["Record", "Readonly", "Partial", "Required", "Pick", "Omit", "PropertyKey", "NonNullable"])
const TRANSPARENT_WRAPPERS = new Set(["Readonly", "Partial", "Required", "NonNullable"])

type TypeAliasEnvironment = ReadonlyMap<string, ESTree.TSType>

type ResolvedType = {
  readonly type: ESTree.TSType
  readonly substitutions: TypeAliasEnvironment
}

export type UnsafeDictionary = {
  readonly kind: "unsafe-dictionary"
  readonly unsafeValue: "any" | "empty-object" | "object" | "union" | "unknown"
}

export type WideningTargetKind = "anonymous object" | "generic container" | "object" | "open dictionary" | "unknown"

export type WideningTarget = {
  readonly kind: WideningTargetKind
}

export type TypeEnvironment = {
  readonly interfaces: ReadonlyMap<string, readonly ESTree.TSInterfaceDeclaration[]>
  readonly typeAliases: LexicalTypeAliasEnvironment
}

function declaredStatement(statement: ESTree.Statement): ESTree.Node | null {
  return statement.type === "ExportNamedDeclaration" || statement.type === "ExportDefaultDeclaration"
    ? (statement.declaration ?? null)
    : statement
}

export function createTypeEnvironment(
  program: ESTree.Program,
  visitorKeys: Readonly<Record<string, readonly string[]>>
): TypeEnvironment {
  const interfaces = new Map<string, ESTree.TSInterfaceDeclaration[]>()

  for (const statement of program.body) {
    const declaration = declaredStatement(statement)
    if (declaration?.type !== "TSInterfaceDeclaration") {
      continue
    }
    const declarations = interfaces.get(declaration.id.name) ?? []
    declarations.push(declaration)
    interfaces.set(declaration.id.name, declarations)
  }

  return {
    interfaces,
    typeAliases: createTypeAliasEnvironment(program, visitorKeys)
  }
}

function typeReferenceName(type: ESTree.TSTypeReference): string | null {
  return type.typeName.type === "Identifier" ? type.typeName.name : null
}

function isBuiltIn({
  name,
  use,
  environment
}: {
  readonly name: string
  readonly use: ESTree.Node
  readonly environment: TypeEnvironment
}): boolean {
  return BUILT_INS.has(name) && !hasVisibleTypeBinding({ name, use, environment: environment.typeAliases })
}

function isUnappliedReferenceTo(type: ESTree.TSType, name: string): boolean {
  const unwrapped = unwrapTransparentType(type)
  return (
    unwrapped.type === "TSTypeReference" &&
    typeReferenceName(unwrapped) === name &&
    (unwrapped.typeArguments === null ||
      unwrapped.typeArguments === undefined ||
      Array.isReadonlyArrayEmpty(unwrapped.typeArguments.params))
  )
}

function unwrapTransparentType(type: ESTree.TSType): ESTree.TSType {
  let current = type
  while (
    current.type === "TSParenthesizedType" ||
    (current.type === "TSTypeOperator" && current.operator === "readonly")
  ) {
    current = current.typeAnnotation
  }
  return current
}

function isNeverType(type: ESTree.TSType): boolean {
  return unwrapTransparentType(type).type === "TSNeverKeyword"
}

function isEffectivelyEmptyMember(member: ESTree.TSSignature): boolean {
  return (
    member.type === "TSPropertySignature" &&
    member.optional &&
    member.typeAnnotation !== null &&
    member.typeAnnotation !== undefined &&
    isNeverType(member.typeAnnotation.typeAnnotation)
  )
}

function isEffectivelyEmptyTypeLiteral(type: ESTree.TSTypeLiteral): boolean {
  return Array.isReadonlyArrayEmpty(type.members) || Array.every(type.members, isEffectivelyEmptyMember)
}

function isEffectivelyEmptyInterface(declarations: readonly ESTree.TSInterfaceDeclaration[]): boolean {
  if (declarations.length !== 1) {
    return false
  }
  const [type] = declarations
  return (
    type !== undefined &&
    Array.isReadonlyArrayEmpty(type.extends) &&
    (Array.isReadonlyArrayEmpty(type.body.body) || Array.every(type.body.body, isEffectivelyEmptyMember))
  )
}

function resolvedSubstitutionArgument({
  type,
  base,
  resolving = new Set()
}: {
  readonly type: ESTree.TSType
  readonly base: TypeAliasEnvironment
  readonly resolving?: ReadonlySet<string>
}): ESTree.TSType {
  const unwrapped = unwrapTransparentType(type)
  if (unwrapped.type !== "TSTypeReference") {
    return type
  }
  const name = typeReferenceName(unwrapped)
  if (name === null || resolving.has(name)) {
    return type
  }
  const substitution = base.get(name)
  if (substitution === undefined) {
    return type
  }
  const nextResolving = new Set([...resolving, name])
  return resolvedSubstitutionArgument({ type: substitution, base, resolving: nextResolving })
}

function aliasSubstitution({
  alias,
  type,
  base
}: {
  readonly alias: ESTree.TSTypeAliasDeclaration
  readonly type: ESTree.TSTypeReference
  readonly base: TypeAliasEnvironment
}): TypeAliasEnvironment | null {
  const parameters = alias.typeParameters?.params ?? []
  const arguments_ = type.typeArguments?.params ?? []
  const next = new Map(base)
  for (const [index, parameter] of parameters.entries()) {
    const argument = arguments_[index] ?? parameter.default
    if (argument === null || argument === undefined) {
      return null
    }
    next.set(parameter.name.name, resolvedSubstitutionArgument({ type: argument, base: next }))
  }
  return next
}

function unsafeDirectValue({
  type,
  environment,
  substitutions,
  resolvingAliases
}: {
  readonly type: ESTree.TSType
  readonly environment: TypeEnvironment
  readonly substitutions: TypeAliasEnvironment
  readonly resolvingAliases: ReadonlySet<string>
}): UnsafeDictionary["unsafeValue"] | null {
  const unwrapped = unwrapTransparentType(type)
  if (unwrapped.type === "TSUnknownKeyword") {
    return "unknown"
  }
  if (unwrapped.type === "TSAnyKeyword") {
    return "any"
  }
  if (unwrapped.type === "TSObjectKeyword") {
    return "object"
  }
  if (unwrapped.type === "TSTypeLiteral" && isEffectivelyEmptyTypeLiteral(unwrapped)) {
    return "empty-object"
  }
  if (unwrapped.type === "TSUnionType") {
    return Array.some(
      unwrapped.types,
      (member) => unsafeDirectValue({ type: member, environment, substitutions, resolvingAliases }) !== null
    )
      ? "union"
      : null
  }
  if (unwrapped.type === "TSIntersectionType") {
    const unsafeMembers = Array.map(unwrapped.types, (member) =>
      unsafeDirectValue({ type: member, environment, substitutions, resolvingAliases })
    )
    if (unsafeMembers.includes("any")) {
      return "any"
    }
    return Array.isReadonlyArrayNonEmpty(unsafeMembers) && Array.every(unsafeMembers, (member) => member !== null)
      ? (unsafeMembers[0] ?? null)
      : null
  }
  if (unwrapped.type !== "TSTypeReference") {
    return null
  }
  const name = typeReferenceName(unwrapped)
  if (name === null) {
    return null
  }
  if (TRANSPARENT_WRAPPERS.has(name) && isBuiltIn({ name, use: unwrapped, environment })) {
    const wrapped = unwrapped.typeArguments?.params[0]
    return wrapped === undefined
      ? null
      : unsafeDirectValue({ type: wrapped, environment, substitutions, resolvingAliases })
  }
  const substitution = substitutions.get(name)
  if (substitution !== undefined) {
    return isUnappliedReferenceTo(substitution, name)
      ? null
      : unsafeDirectValue({ type: substitution, environment, substitutions, resolvingAliases })
  }
  const interfaceDeclarations = environment.interfaces.get(name)
  if (interfaceDeclarations !== undefined) {
    return isEffectivelyEmptyInterface(interfaceDeclarations) ? "empty-object" : null
  }
  const alias = visibleTypeAlias({ name, use: unwrapped, environment: environment.typeAliases })
  if (alias === null || resolvingAliases.has(name)) {
    return null
  }
  const nextSubstitutions = aliasSubstitution({ alias, type: unwrapped, base: substitutions })
  if (nextSubstitutions === null) {
    return null
  }
  const nextResolving = new Set([...resolvingAliases, name])
  return unsafeDirectValue({
    type: alias.typeAnnotation,
    environment,
    substitutions: nextSubstitutions,
    resolvingAliases: nextResolving
  })
}

function dictionaryValueTypes({
  type,
  environment,
  substitutions,
  resolvingAliases
}: {
  readonly type: ESTree.TSType
  readonly environment: TypeEnvironment
  readonly substitutions: TypeAliasEnvironment
  readonly resolvingAliases: ReadonlySet<string>
}): readonly ResolvedType[] {
  const unwrapped = unwrapTransparentType(type)

  if (unwrapped.type === "TSTypeLiteral") {
    return Array.flatMap(unwrapped.members, (member): readonly ResolvedType[] =>
      member.type === "TSIndexSignature" && member.typeAnnotation !== null
        ? [{ type: member.typeAnnotation.typeAnnotation, substitutions }]
        : []
    )
  }

  if (unwrapped.type === "TSMappedType") {
    return unwrapped.typeAnnotation === null ? [] : [{ type: unwrapped.typeAnnotation, substitutions }]
  }

  if (unwrapped.type !== "TSTypeReference") {
    return []
  }
  const name = typeReferenceName(unwrapped)
  if (name === null) {
    return []
  }

  const substitution = substitutions.get(name)
  if (substitution !== undefined) {
    return isUnappliedReferenceTo(substitution, name)
      ? []
      : dictionaryValueTypes({ type: substitution, environment, substitutions, resolvingAliases })
  }

  if (TRANSPARENT_WRAPPERS.has(name) && isBuiltIn({ name, use: unwrapped, environment })) {
    const wrapped = unwrapped.typeArguments?.params[0]
    return wrapped === undefined
      ? []
      : dictionaryValueTypes({ type: wrapped, environment, substitutions, resolvingAliases })
  }

  if (name === "Record" && isBuiltIn({ name, use: unwrapped, environment })) {
    const value = unwrapped.typeArguments?.params[1] ?? null
    return value === null ? [] : [{ type: value, substitutions }]
  }

  if ((name === "Pick" || name === "Omit") && isBuiltIn({ name, use: unwrapped, environment })) {
    const source = unwrapped.typeArguments?.params[0]
    return source === undefined
      ? []
      : dictionaryValueTypes({ type: source, environment, substitutions, resolvingAliases })
  }

  const alias = visibleTypeAlias({ name, use: unwrapped, environment: environment.typeAliases })
  if (alias === null || resolvingAliases.has(name)) {
    return []
  }
  const nextSubstitutions = aliasSubstitution({ alias, type: unwrapped, base: substitutions })
  if (nextSubstitutions === null) {
    return []
  }
  const nextResolving = new Set([...resolvingAliases, name])
  return dictionaryValueTypes({
    type: alias.typeAnnotation,
    environment,
    substitutions: nextSubstitutions,
    resolvingAliases: nextResolving
  })
}

export function classifyUnsafeDictionaryValue(
  valueType: ESTree.TSType,
  environment: TypeEnvironment
): UnsafeDictionary | null {
  const unsafeValue = unsafeDirectValue({
    type: valueType,
    environment,
    substitutions: new Map(),
    resolvingAliases: new Set()
  })
  return unsafeValue === null ? null : { kind: "unsafe-dictionary", unsafeValue }
}

export function classifyUnsafeDictionary(type: ESTree.TSType, environment: TypeEnvironment): UnsafeDictionary | null {
  for (const valueType of dictionaryValueTypes({
    type,
    environment,
    substitutions: new Map(),
    resolvingAliases: new Set()
  })) {
    const unsafeValue = unsafeDirectValue({
      type: valueType.type,
      environment,
      substitutions: valueType.substitutions,
      resolvingAliases: new Set()
    })
    if (unsafeValue !== null) {
      return { kind: "unsafe-dictionary", unsafeValue }
    }
  }
  return null
}

export function classifyWideningTarget(type: ESTree.TSType, environment: TypeEnvironment): WideningTarget | null {
  const unwrapped = unwrapTransparentType(type)
  if (unwrapped.type === "TSUnknownKeyword") {
    return { kind: "unknown" }
  }
  if (unwrapped.type === "TSObjectKeyword") {
    return { kind: "object" }
  }
  if (unwrapped.type === "TSTypeLiteral") {
    if (Array.some(unwrapped.members, (member) => member.type === "TSIndexSignature")) {
      return { kind: "open dictionary" }
    }
    return Array.isReadonlyArrayNonEmpty(unwrapped.members) ? { kind: "anonymous object" } : null
  }
  if (unwrapped.type === "TSMappedType") {
    return { kind: "open dictionary" }
  }
  if (unwrapped.type !== "TSTypeReference") {
    return null
  }
  const name = typeReferenceName(unwrapped)
  if (name === null) {
    return null
  }
  if (TRANSPARENT_WRAPPERS.has(name) && isBuiltIn({ name, use: unwrapped, environment })) {
    const wrapped = unwrapped.typeArguments?.params[0]
    return wrapped === undefined ? null : classifyWideningTarget(wrapped, environment)
  }
  if (name === "Record" && isBuiltIn({ name, use: unwrapped, environment })) {
    return hasBroadRecordKey({ type: unwrapped, environment, substitutions: new Map() })
      ? { kind: "open dictionary" }
      : null
  }
  const alias = visibleTypeAlias({ name, use: unwrapped, environment: environment.typeAliases })
  if (alias === null) {
    return null
  }
  if ((alias.typeParameters?.params.length ?? 0) > 0) {
    const substitutions = aliasSubstitution({ alias, type: unwrapped, base: new Map() })
    const resolved =
      substitutions === null
        ? null
        : classifyAliasBroadTarget({
            type: alias.typeAnnotation,
            environment,
            substitutions,
            resolvingAliases: new Set([name])
          })
    return resolved?.kind === "open dictionary" ? { kind: "generic container" } : null
  }
  const substitutions = aliasSubstitution({ alias, type: unwrapped, base: new Map() })
  if (substitutions === null) {
    return null
  }
  const resolved = classifyAliasBroadTarget({
    type: alias.typeAnnotation,
    environment,
    substitutions,
    resolvingAliases: new Set([name])
  })
  return resolved
}

function hasBroadRecordKey({
  type,
  environment,
  substitutions
}: {
  readonly type: ESTree.TSTypeReference
  readonly environment: TypeEnvironment
  readonly substitutions: TypeAliasEnvironment
}): boolean {
  const key = type.typeArguments?.params[0]
  return key === undefined || isBroadMappedKey({ type: key, environment, substitutions })
}

function isBroadMappedKey({
  type,
  environment,
  substitutions,
  visitedAliases = new Set()
}: {
  readonly type: ESTree.TSType
  readonly environment: TypeEnvironment
  readonly substitutions: TypeAliasEnvironment
  readonly visitedAliases?: ReadonlySet<string>
}): boolean {
  const unwrapped = unwrapTransparentType(type)
  if (
    unwrapped.type === "TSStringKeyword" ||
    unwrapped.type === "TSNumberKeyword" ||
    unwrapped.type === "TSSymbolKeyword"
  ) {
    return true
  }
  if (unwrapped.type === "TSUnionType") {
    return Array.some(unwrapped.types, (member) =>
      isBroadMappedKey({ type: member, environment, substitutions, visitedAliases })
    )
  }
  if (unwrapped.type !== "TSTypeReference") {
    return false
  }
  const name = typeReferenceName(unwrapped)
  if (name === null) {
    return false
  }
  const substitution = substitutions.get(name)
  if (substitution !== undefined && !isUnappliedReferenceTo(substitution, name)) {
    return isBroadMappedKey({ type: substitution, environment, substitutions, visitedAliases })
  }
  if (name === "PropertyKey" && isBuiltIn({ name, use: unwrapped, environment })) {
    return true
  }
  const alias = visibleTypeAlias({ name, use: unwrapped, environment: environment.typeAliases })
  if (alias === null || (alias.typeParameters?.params.length ?? 0) > 0 || visitedAliases.has(name)) {
    return false
  }
  const nextVisited = new Set([...visitedAliases, name])
  return isBroadMappedKey({ type: alias.typeAnnotation, environment, substitutions, visitedAliases: nextVisited })
}

function classifyAliasBroadTarget({
  type,
  environment,
  substitutions,
  resolvingAliases
}: {
  readonly type: ESTree.TSType
  readonly environment: TypeEnvironment
  readonly substitutions: TypeAliasEnvironment
  readonly resolvingAliases: ReadonlySet<string>
}): WideningTarget | null {
  const unwrapped = unwrapTransparentType(type)
  if (unwrapped.type === "TSUnknownKeyword") {
    return { kind: "unknown" }
  }
  if (unwrapped.type === "TSObjectKeyword") {
    return { kind: "object" }
  }
  if (unwrapped.type === "TSTypeLiteral") {
    return Array.some(unwrapped.members, (member) => member.type === "TSIndexSignature")
      ? { kind: "open dictionary" }
      : null
  }
  if (unwrapped.type === "TSMappedType") {
    return isBroadMappedKey({ type: unwrapped.constraint, environment, substitutions })
      ? { kind: "open dictionary" }
      : null
  }
  if (unwrapped.type !== "TSTypeReference") {
    return null
  }
  const name = typeReferenceName(unwrapped)
  if (name === null) {
    return null
  }
  const substitution = substitutions.get(name)
  if (substitution !== undefined) {
    return isUnappliedReferenceTo(substitution, name)
      ? null
      : classifyAliasBroadTarget({ type: substitution, environment, substitutions, resolvingAliases })
  }
  if (TRANSPARENT_WRAPPERS.has(name) && isBuiltIn({ name, use: unwrapped, environment })) {
    const wrapped = unwrapped.typeArguments?.params[0]
    return wrapped === undefined
      ? null
      : classifyAliasBroadTarget({ type: wrapped, environment, substitutions, resolvingAliases })
  }
  if (name === "Record" && isBuiltIn({ name, use: unwrapped, environment })) {
    return hasBroadRecordKey({ type: unwrapped, environment, substitutions }) ? { kind: "open dictionary" } : null
  }
  const alias = visibleTypeAlias({ name, use: unwrapped, environment: environment.typeAliases })
  if (alias === null || resolvingAliases.has(name)) {
    return null
  }
  const nextSubstitutions = aliasSubstitution({ alias, type: unwrapped, base: substitutions })
  if (nextSubstitutions === null) {
    return null
  }
  const nextResolving = new Set([...resolvingAliases, name])
  return classifyAliasBroadTarget({
    type: alias.typeAnnotation,
    environment,
    substitutions: nextSubstitutions,
    resolvingAliases: nextResolving
  })
}

export function isPopulatedObjectExpression(expression: ESTree.Expression): boolean {
  let current = expression
  while (
    current.type === "ParenthesizedExpression" ||
    current.type === "TSAsExpression" ||
    current.type === "TSTypeAssertion" ||
    current.type === "TSNonNullExpression"
  ) {
    current = current.expression
  }
  return current.type === "ObjectExpression" && Array.isReadonlyArrayNonEmpty(current.properties)
}

export function isKnownEvidenceExpression(expression: ESTree.Expression): boolean {
  let current = expression
  while (
    current.type === "ParenthesizedExpression" ||
    current.type === "TSAsExpression" ||
    current.type === "TSTypeAssertion" ||
    current.type === "TSNonNullExpression" ||
    current.type === "TSSatisfiesExpression"
  ) {
    current = current.expression
  }
  if (current.type === "ObjectExpression") {
    return true
  }
  return (
    current.type === "ArrayExpression" ||
    current.type === "ArrowFunctionExpression" ||
    current.type === "ClassExpression" ||
    current.type === "FunctionExpression" ||
    current.type === "NewExpression" ||
    current.type === "Literal" ||
    current.type === "TemplateLiteral" ||
    current.type === "UnaryExpression"
  )
}
