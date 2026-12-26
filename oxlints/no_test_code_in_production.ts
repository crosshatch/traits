import { Array, pipe, Predicate, String } from "effect"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

const testDirectories: ReadonlySet<string> = new Set(["test", "tests", "__tests__"])
const testNamePatterns = Array.map(
  [
    "^layer(?:Test|Fake|Mock|Stub)",
    "(?:Test|Fake|Mock|Stub)Layer$",
    "^(?:Fake|Mock|Stub)[A-Z]",
    "[a-z0-9](?:Fake|Mock|Stub)$",
    "^(?:make|create)(?:Test|Fake|Mock|Stub)[A-Z]"
  ],
  (pattern) => new RegExp(pattern, "u")
)
const TEST_FILE = /\.(?:test|spec)\.[cm]?[jt]sx?$/u

function exportedName(node: ESTree.ModuleExportName): string {
  return node.type === "Literal" ? node.value : node.name
}

/** The names a local export declaration binds. */
function declaredNames(declaration: ESTree.Declaration): readonly ESTree.BindingIdentifier[] {
  if (declaration.type === "VariableDeclaration") {
    return Array.flatMap(declaration.declarations, (declarator) =>
      declarator.id.type === "Identifier" ? [declarator.id] : []
    )
  }
  if (
    (declaration.type === "FunctionDeclaration" ||
      declaration.type === "ClassDeclaration" ||
      declaration.type === "TSTypeAliasDeclaration" ||
      declaration.type === "TSInterfaceDeclaration" ||
      declaration.type === "TSEnumDeclaration") &&
    declaration.id !== null
  ) {
    return [declaration.id]
  }
  return []
}

const staticKeyName = (key: ESTree.Node): string | null =>
  key.type === "Identifier" || key.type === "PrivateIdentifier" ? key.name : null

export const noTestCodeInProduction = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow imports from test directories and test-named exports such as `layerTest` in production modules."
    },
    messages: {
      testImport:
        "Production source imports `{{source}}` from a test directory. Production modules never depend on test code: move what it needs into source, or move this module to test/.",
      testExport:
        "`{{name}}` is test code in production source. Move it to the package's test/ directory (shared helpers in test/support/) and build test layers there from the production class, e.g. `Service.layer.pipe(Layer.provide(Layer.succeed(Dep, Dep.of({ ... }))))`."
    },
    schema: []
  },
  create(context) {
    const segments = pipe(context.filename, String.replaceAll("\\", "/"), String.split("/"))
    if (TEST_FILE.test(context.filename) || Array.some(segments, (segment) => testDirectories.has(segment))) {
      return {}
    }

    const isTestName = (name: string) => Array.some(testNamePatterns, (pattern) => pattern.test(name))
    const reportName = (node: ESTree.Node, name: string) => {
      if (isTestName(name)) {
        context.report({ node, messageId: "testExport", data: { name } })
      }
    }
    const checkSource = (source: ESTree.Node | null) => {
      if (source?.type !== "Literal" || !Predicate.isString(source.value)) {
        return
      }
      const path = source.value
      if (!(pipe(path, String.startsWith("./")) || pipe(path, String.startsWith("../")))) {
        return
      }
      if (!Array.some(pipe(path, String.split("/")), (segment) => testDirectories.has(segment))) {
        return
      }
      context.report({ node: source, messageId: "testImport", data: { source: path } })
    }

    return {
      ImportDeclaration(node) {
        checkSource(node.source)
      },
      ImportExpression(node) {
        checkSource(node.source)
      },
      ExportAllDeclaration(node) {
        checkSource(node.source)
      },
      ExportNamedDeclaration(node) {
        checkSource(node.source)
        if (node.declaration !== null) {
          for (const identifier of declaredNames(node.declaration)) {
            reportName(identifier, identifier.name)
          }
        }
        for (const specifier of node.specifiers) {
          reportName(specifier, exportedName(specifier.exported))
        }
      },
      PropertyDefinition(node) {
        const name = node.static && !node.computed ? staticKeyName(node.key) : null
        if (name !== null) {
          reportName(node.key, name)
        }
      },
      MethodDefinition(node) {
        const name = node.static && !node.computed ? staticKeyName(node.key) : null
        if (name !== null) {
          reportName(node.key, name)
        }
      }
    }
  }
})
