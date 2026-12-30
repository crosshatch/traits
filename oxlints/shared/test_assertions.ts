import * as Array from "effect/Array"
import * as Match from "effect/Match"
import * as Predicate from "effect/Predicate"
import type { ESTree } from "vite-plus/lint/plugins"

const assertionSources: ReadonlySet<string> = new Set([
  "@effect/vitest",
  "assert",
  "assert/strict",
  "chai",
  "node:assert",
  "node:assert/strict",
  "vite-plus/test",
  "vitest"
])

const staticIdentifiers: ReadonlySet<string> = new Set(["Infinity", "NaN", "undefined"])

const assertionExports: ReadonlySet<string> = new Set(["assert", "expect", "strict"])

/** Local names bound to `assert` and `expect` by the file's imports, plus the conventional globals. */
export function assertionNames(program: ESTree.Program): ReadonlySet<string> {
  const names = new Set(["assert", "expect"])
  for (const statement of program.body) {
    if (statement.type !== "ImportDeclaration" || !assertionSources.has(statement.source.value)) {
      continue
    }
    for (const specifier of statement.specifiers) {
      if (specifier.type !== "ImportSpecifier") {
        names.add(specifier.local.name)
      } else if (
        specifier.imported.type === "Identifier"
          ? assertionExports.has(specifier.imported.name)
          : assertionExports.has(specifier.imported.value)
      ) {
        names.add(specifier.local.name)
      }
    }
  }
  return names
}

/** The identifier at the root of a member or call chain such as `expect(x).not.toBe` or `assert.deepStrictEqual`. */
export function chainRoot(node: ESTree.Node): ESTree.Node {
  let current = node
  while (current.type === "MemberExpression" || current.type === "CallExpression") {
    current = current.type === "MemberExpression" ? current.object : current.callee
  }
  return current
}

const on = Match.discriminator("type")

/** Whether an expression evaluates to the same constant whatever the code under test does. */
export function isStatic(node: ESTree.Node | null): boolean {
  if (node === null) {
    return false
  }
  return Match.value(node).pipe(
    on("Literal", (literal) => !("regex" in literal && Predicate.isNotNullish(literal.regex))),
    on("TemplateLiteral", (template) => Array.isReadonlyArrayEmpty(template.expressions)),
    on("Identifier", (identifier) => staticIdentifiers.has(identifier.name)),
    on("UnaryExpression", (unary) => unary.operator !== "delete" && isStatic(unary.argument)),
    on("BinaryExpression", "LogicalExpression", (binary) => isStatic(binary.left) && isStatic(binary.right)),
    on("ArrayExpression", (array) =>
      Array.every(
        array.elements,
        (element) => element !== null && element.type !== "SpreadElement" && isStatic(element)
      )
    ),
    on("ObjectExpression", (object) =>
      Array.every(
        object.properties,
        (property) => property.type === "Property" && !property.computed && isStatic(property.value)
      )
    ),
    on("TSAsExpression", "TSNonNullExpression", "TSSatisfiesExpression", (wrapper) => isStatic(wrapper.expression)),
    Match.orElse(() => false)
  )
}
