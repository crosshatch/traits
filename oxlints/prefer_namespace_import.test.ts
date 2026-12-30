import Path from "node:path"

import * as Array from "effect/Array"
import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { preferNamespaceImport } from "./prefer_namespace_import.ts"

RuleTester.describe = describe
RuleTester.it = it

const options = [
  {
    packages: [
      "effect",
      // Nested Effect barrels are lowercase (`effect/http`, `effect/ui/html`); modules are PascalCase.
      { pattern: "^effect(?:/[a-z][-a-z0-9]*)+$" },
      { pattern: "^@effect/[^/]+$" }
    ],
    exceptions: ["effect/Function", { pattern: "^effect/Types$" }, { pattern: "^@effect/vitest(?:/|$)" }]
  }
]

// Barrels are resolved relative to the linted file, so it must sit next to an installed `effect`.
const filename = Path.join(import.meta.dirname, "fixture.ts")

const lines = (...source: readonly string[]): string => Array.join(source, "\n")

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "prefer-namespace-import",
  preferNamespaceImport,
  {
    valid: [
      { code: `import * as Effect from "effect/Effect";`, options },
      { code: `import type * as Effect from "effect/Effect";`, options },
      { code: `import * as HttpClient from "effect/http/HttpClient";`, options },
      { code: `import * as Html from "effect/ui/html/Html";`, options },
      { code: `import * as NodeRuntime from "@effect/platform-node/NodeRuntime";`, options },
      { code: `import { dual, flow, pipe } from "effect/Function";`, options },
      { code: `import type { LazyArg } from "effect/Function";`, options },
      { code: `import { Types } from "effect/Types";`, options },
      { code: `import { it } from "@effect/vitest";`, options },
      { code: `import { assert } from "@effect/vitest/utils";`, options },
      { code: `import "effect/Effect";`, options },
      { code: `import { readFile } from "node:fs/promises";`, options },
      { code: `import { Foo } from "effect-extra";`, options },
      { code: `import { Effect } from "effect";` }
    ],
    invalid: [
      // Barrel imports
      {
        code: `import { Effect, Layer } from "effect";`,
        filename,
        options,
        output: lines(`import * as Effect from "effect/Effect";`, `import * as Layer from "effect/Layer";`),
        errors: [
          { messageId: "barrelImport", data: { name: "Effect", barrel: "effect" } },
          { messageId: "barrelImport", data: { name: "Layer", barrel: "effect" } }
        ]
      },
      {
        code: `import { Effect as E, pipe, flow } from 'effect'`,
        filename,
        options,
        output: lines(`import * as E from 'effect/Effect'`, `import { pipe, flow } from 'effect/Function'`),
        errors: 3
      },
      {
        code: `import type { Effect } from "effect";`,
        filename,
        options,
        output: `import type * as Effect from "effect/Effect";`,
        errors: [{ messageId: "barrelImport", data: { name: "Effect", barrel: "effect" } }]
      },
      {
        code: `import { type Effect, Option } from "effect";`,
        filename,
        options,
        output: lines(`import type * as Effect from "effect/Effect";`, `import * as Option from "effect/Option";`),
        errors: 2
      },
      {
        code: `import { HttpClient } from "effect/http";`,
        filename,
        options,
        output: `import * as HttpClient from "effect/http/HttpClient";`,
        errors: [{ messageId: "barrelImport", data: { name: "HttpClient", barrel: "effect/http" } }]
      },
      {
        code: lines(`import { fromWeb } from "effect/http/HttpServerRequest";`, `fromWeb(request);`),
        options,
        output: lines(
          `import * as HttpServerRequest from "effect/http/HttpServerRequest";`,
          `HttpServerRequest.fromWeb(request);`
        ),
        errors: [
          {
            messageId: "namespaceImport",
            data: { source: "effect/http/HttpServerRequest", namespace: "HttpServerRequest" }
          }
        ]
      },
      {
        code: `import { Html } from "effect/ui/html";`,
        filename,
        options,
        output: `import * as Html from "effect/ui/html/Html";`,
        errors: [{ messageId: "barrelImport", data: { name: "Html", barrel: "effect/ui/html" } }]
      },
      {
        code: `import { NodeRuntime } from "@effect/platform-node";`,
        filename,
        options,
        output: `import * as NodeRuntime from "@effect/platform-node/NodeRuntime";`,
        errors: [
          {
            messageId: "barrelImport",
            data: { name: "NodeRuntime", barrel: "@effect/platform-node" }
          }
        ]
      },
      {
        code: `import { Effect, NotAnExport } from "effect";`,
        filename,
        options,
        output: null,
        errors: 2
      },
      {
        code: `import { Foo } from "not-installed";`,
        filename,
        options: [{ packages: ["not-installed"] }],
        output: null,
        errors: 1
      },

      // Named imports from modules
      {
        code: lines(
          `import { succeed, fail as f } from "effect/Effect";`,
          `const a = succeed(1);`,
          `const b = f("e");`,
          `const o = { succeed };`
        ),
        options,
        output: lines(
          `import * as Effect from "effect/Effect";`,
          `const a = Effect.succeed(1);`,
          `const b = Effect.fail("e");`,
          `const o = { succeed: Effect.succeed };`
        ),
        errors: [
          {
            messageId: "namespaceImport",
            data: { source: "effect/Effect", namespace: "Effect" }
          }
        ]
      },
      {
        code: lines(
          `import * as Eff from "effect/Effect";`,
          `import { succeed } from "effect/Effect";`,
          `Eff.void;`,
          `succeed(1);`
        ),
        options,
        output: lines(`import * as Eff from "effect/Effect";`, ``, `Eff.void;`, `Eff.succeed(1);`),
        errors: 1
      },
      {
        code: lines(
          `import type { Effect } from "effect/Effect";`,
          `type A = Effect<number>;`,
          `type B = typeof Effect;`
        ),
        options,
        output: lines(
          `import type * as Effect from "effect/Effect";`,
          `type A = Effect.Effect<number>;`,
          `type B = typeof Effect.Effect;`
        ),
        errors: 1
      },
      {
        code: lines(`import { runMain } from "@effect/platform-node/NodeRuntime";`, `runMain(program);`),
        options,
        output: lines(
          `import * as NodeRuntime from "@effect/platform-node/NodeRuntime";`,
          `NodeRuntime.runMain(program);`
        ),
        errors: [
          {
            messageId: "namespaceImport",
            data: { source: "@effect/platform-node/NodeRuntime", namespace: "NodeRuntime" }
          }
        ]
      },
      {
        code: lines(`import { succeed } from "effect/Effect";`, `const Effect = 1;`, `succeed(Effect);`),
        options,
        output: null,
        errors: 1
      },
      {
        code: lines(
          `import { succeed } from "effect/Effect";`,
          `function f(Effect: number) { return succeed(Effect); }`
        ),
        options,
        output: null,
        errors: 1
      },
      {
        code: lines(`import { succeed } from "effect/Effect";`, `export { succeed };`),
        options,
        output: null,
        errors: 1
      },
      {
        code: lines(`import { map } from "effect/Array";`, `Array.isArray(map);`),
        options,
        output: null,
        errors: 1
      },
      {
        code: `import Effect from "effect/Effect";`,
        options,
        output: null,
        errors: [{ messageId: "namespaceImport" }]
      },

      // Namespace imports of exceptions
      {
        code: lines(
          `import * as Function from "effect/Function";`,
          `const f = Function.pipe(1, Function.identity);`,
          `type L = Function.LazyArg<number>;`
        ),
        options,
        output: lines(
          `import { pipe, identity, type LazyArg } from "effect/Function";`,
          `const f = pipe(1, identity);`,
          `type L = LazyArg<number>;`
        ),
        errors: [{ messageId: "namedImport", data: { source: "effect/Function" } }]
      },
      {
        code: lines(`import * as Vitest from "@effect/vitest";`, `Vitest.it("name", () => {});`),
        options,
        output: lines(`import { it } from "@effect/vitest";`, `it("name", () => {});`),
        errors: [{ messageId: "namedImport", data: { source: "@effect/vitest" } }]
      },
      {
        code: lines(`import * as Function from "effect/Function";`, `console.log(Function);`),
        options,
        output: null,
        errors: 1
      },
      {
        code: lines(`import * as Fn from "effect/Function";`, `const pipe = 1;`, `Fn.pipe(pipe);`),
        options,
        output: null,
        errors: 1
      },
      {
        code: lines(
          `import * as Fn from "effect/Function";`,
          `function f(identity: number) { return Fn.identity(identity); }`
        ),
        options,
        output: null,
        errors: 1
      },
      {
        code: `import * as Function from "effect/Function";`,
        options,
        output: null,
        errors: 1
      }
    ]
  }
)
