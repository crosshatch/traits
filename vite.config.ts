import { presets, recommended } from "@effect/tsgo/oxlint-presets"
import * as Array from "effect/Array"
import * as Record from "effect/Record"
import reylo from "reylo/vite"
import { defineConfig } from "vite-plus"

import custom from "./oxlints/oxlints.ts"

const ignorePatterns = ["**/.worktrees/**", "repos/**", ".agents/**"]

export default defineConfig({
  fmt: {
    ignorePatterns: [...ignorePatterns, "**/*.trait", "packages/traits/CHANGELOG.md"],
    overrides: [
      {
        files: ["**/*.md"],
        options: { printWidth: 80 }
      }
    ],
    printWidth: 120,
    proseWrap: "always",
    semi: false,
    sortImports: {},
    sortPackageJson: {},
    sortTailwindcss: { functions: ["cn"] },
    trailingComma: "none"
  },
  staged: { "*": () => "vp check" },
  lint: {
    categories: {
      correctness: "error",
      pedantic: "error",
      perf: "error",
      restriction: "error",
      style: "error",
      suspicious: "error"
    },
    extends: [recommended],
    ignorePatterns,
    jsPlugins: [
      { name: "custom", specifier: "./oxlints/oxlints.ts" },
      { name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }
    ],
    options: { reportUnusedDisableDirectives: "error", typeAware: true, typeCheck: true },
    overrides: [
      {
        files: ["apps/traits.sh/src/docs/*Vite.ts"],
        rules: { "effecttsgo/async-function": "off", "effecttsgo/node-builtin-import": "off" }
      },
      { files: ["oxlints/**"], rules: { "effecttsgo/node-builtin-import": "off" } },
      {
        files: ["**/test/**", "**/*.test.ts"],
        rules: {
          "custom/no-get-or-throw": "off",
          "custom/no-message-chains": "off",
          "custom/require-named-effect-fn": "off"
        }
      },
      { files: ["packages/traits/test/workers/StartupProbe.ts"], rules: { "max-params": "off" } },
      {
        files: ["packages/traits/Local/LocalDatabase.ts", "packages/traits/vite.config.ts"],
        rules: { "custom/no-effect-run": "off" }
      }
    ],
    plugins: ["effecttsgo", "eslint", "import", "oxc", "promise", "typescript", "unicorn", "vitest"],
    rules: {
      ...Record.fromEntries(
        Array.map(
          [
            "arrow-body-style",
            "capitalized-comments",
            "complexity",
            "default-case",
            "effecttsgo/api-stability-leak",
            "eslint/array-callback-return",
            "eslint/class-methods-use-this",
            "eslint/new-cap",
            "eslint/no-redeclare",
            "eslint/no-use-before-define",
            "eslint/one-var",
            "eslint/prefer-rest-params",
            "func-names",
            "func-style",
            "id-length",
            "import/consistent-type-specifier-style",
            "import/exports-last",
            "import/group-exports",
            "import/max-dependencies",
            "import/namespace",
            "import/no-anonymous-default-export",
            "import/no-default-export",
            "import/no-empty-named-blocks",
            "import/no-named-export",
            "import/no-namespace",
            "import/no-nodejs-modules",
            "import/no-relative-parent-imports",
            "import/no-unassigned-import",
            "import/prefer-default-export",
            "import/unambiguous",
            "init-declarations",
            "max-classes-per-file",
            "max-depth",
            "max-lines",
            "max-lines-per-function",
            "max-statements",
            "no-console",
            "no-continue",
            "no-else-return",
            "no-empty",
            "no-empty-function",
            "no-implicit-coercion",
            "no-inline-comments",
            "no-magic-numbers",
            "no-negated-condition",
            "no-param-reassign",
            "no-plusplus",
            "no-shadow",
            "no-ternary",
            "no-throw-literal",
            "no-undef",
            "no-undefined",
            "no-underscore-dangle",
            "no-use-before-define",
            "no-useless-return",
            "no-void",
            "no-warning-comments",
            "oxc/no-async-await",
            "oxc/no-barrel-file",
            "oxc/no-map-spread",
            "oxc/no-optional-chaining",
            "oxc/no-rest-spread-properties",
            "prefer-const",
            "prefer-destructuring",
            "promise/catch-or-return",
            "promise/prefer-await-to-callbacks",
            "promise/prefer-await-to-then",
            "radix",
            "require-await",
            "require-yield",
            "sort-imports",
            "sort-keys",
            "symbol-description",
            "typescript/array-type",
            "typescript/ban-ts-comment",
            "typescript/ban-types",
            "typescript/consistent-indexed-object-style",
            "typescript/consistent-return",
            "typescript/consistent-type-definitions",
            "typescript/explicit-function-return-type",
            "typescript/explicit-member-accessibility",
            "typescript/explicit-module-boundary-types",
            "typescript/method-signature-style",
            "typescript/no-confusing-void-expression",
            "typescript/no-duplicate-type-constituents",
            "typescript/no-dynamic-delete",
            "typescript/no-empty-interface",
            "typescript/no-empty-object-type",
            "typescript/no-explicit-any",
            "typescript/no-floating-promises",
            "typescript/no-invalid-void-type",
            "typescript/no-misused-spread",
            "typescript/no-non-null-assertion",
            "typescript/no-unnecessary-type-parameters",
            "typescript/no-unsafe-type-assertion",
            "typescript/no-use-before-define",
            "typescript/only-throw-error",
            "typescript/prefer-readonly-parameter-types",
            "typescript/promise-function-async",
            "typescript/strict-void-return",
            "unicorn/consistent-function-scoping",
            "unicorn/custom-error-definition",
            "unicorn/explicit-length-check",
            "unicorn/filename-case",
            "unicorn/max-nested-calls",
            "unicorn/new-for-builtins",
            "unicorn/no-array-callback-reference",
            "unicorn/no-array-for-each",
            "unicorn/no-array-method-this-argument",
            "unicorn/no-array-reduce",
            "unicorn/no-array-sort",
            "unicorn/no-negated-condition",
            "unicorn/no-nested-ternary",
            "unicorn/no-null",
            "unicorn/no-object-as-default-parameter",
            "unicorn/no-typeof-undefined",
            "unicorn/no-useless-undefined",
            "unicorn/number-literal-case",
            "unicorn/numeric-separators-style",
            "unicorn/prefer-array-flat",
            "unicorn/prefer-dom-node-append",
            "unicorn/prefer-dom-node-remove",
            "unicorn/prefer-global-this",
            "unicorn/prefer-number-coercion",
            "unicorn/prefer-number-properties",
            "unicorn/prefer-optional-catch-binding",
            "unicorn/prefer-query-selector",
            "unicorn/prefer-set-has",
            "unicorn/prefer-spread",
            "unicorn/prefer-string-raw",
            "unicorn/prefer-string-replace-all",
            "unicorn/prefer-top-level-await",
            "unicorn/require-module-specifiers",
            "unicorn/switch-case-braces",
            "unicorn/throw-new-error",
            "vitest/no-importing-vitest-globals",
            "vitest/no-standalone-expect",
            "vitest/prefer-expect-assertions",
            "vitest/prefer-importing-vitest-globals",
            "vitest/prefer-strict-boolean-matchers",
            "vitest/require-hook",
            "vitest/require-test-timeout",
            "vitest/valid-title"
          ],
          (name) => [name, "off"] as const
        )
      ),
      "import/extensions": ["error", "always", { ignorePackages: true }],
      "import/no-cycle": ["error", { ignoreTypes: true }],
      "import/no-duplicates": ["error", { preferInline: true }],
      "max-params": ["error", { max: 2 }],
      "typescript/no-namespace": ["error", { allowDeclarations: true }],
      "unicorn/catch-error-name": ["error", { name: "cause" }],
      ...Record.mapEntries(
        {
          ...presets.antipattern.rules,
          ...presets.correctness.rules,
          ...presets.effectNative.rules,
          ...presets.style.rules
        },
        (_, name) => [name, "error"] as const
      ),
      "effecttsgo/experimental-api-usage": "off",
      "effecttsgo/missing-pipeable-signature": "off",
      // `custom/prefer-namespace-import` replaces it, with exceptions for modules that suit named imports.
      "effecttsgo/prefer-namespace-import": "off",
      "effecttsgo/strict-effect-provide": "off",
      "effecttsgo/unstable-api-usage": "off",
      "typescript/consistent-type-imports": ["error", { fixStyle: "inline-type-imports", prefer: "type-imports" }],
      "typescript/no-import-type-side-effects": "error",
      "typescript/strict-boolean-expressions": [
        "error",
        {
          allowAny: false,
          allowNullableBoolean: true,
          allowNullableNumber: false,
          allowNullableObject: true,
          allowNullableString: false,
          allowNumber: false,
          allowString: false
        }
      ],
      ...Record.mapEntries(custom.rules, (_, name) => [`custom/${name}`, "error"] as const),
      "custom/prefer-namespace-import": [
        "error",
        {
          packages: [
            "effect",
            // Nested Effect barrels are lowercase (`effect/http`, `effect/ui/html`); modules are PascalCase.
            { pattern: "^effect(?:/[a-z][-a-z0-9]*)+$" },
            { pattern: "^@effect/[^/]+$" }
          ],
          exceptions: ["effect/Function", "effect/Types", "effect/ui/kit", { pattern: "^@effect/(vitest|tsgo)(?:/|$)" }]
        }
      ],
      "vite-plus/prefer-vite-plus-imports": "error"
    }
  },
  test: {
    projects: [
      "oxlints/vite.config.ts",
      "packages/@traits/opencode/vite.config.ts",
      (env) => ({
        plugins: [reylo()],
        test: {
          alias: { vitest: import.meta.resolve("vite-plus/test") },
          include: [env.mode === "package" ? "packages/traits/**/*.package.ts" : "packages/traits/**/*.test.ts"],
          name: "traits",
          testTimeout: 30_000,
          server: { deps: { inline: ["@effect/vitest"] } }
        }
      })
    ]
  }
})
