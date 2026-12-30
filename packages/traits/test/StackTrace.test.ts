import { assert, describe, it } from "@effect/vitest"
import * as Array from "effect/Array"

import { StackTrace } from "../Telemetry/index.ts"

describe("stack trace redaction", () => {
  it("keeps the types, codes and frames of Traits, its dependencies and Node.js, and nothing an error said", () => {
    assert.strictEqual(
      StackTrace.redact(
        Array.join(
          [
            "InputResolutionError: The file private/file.ts could not be resolved.",
            "",
            "secret: [quoted from: a private file",
            "    at Input.read (definition) (file:///home/private/.npm/_npx/1/node_modules/traits/dist/Input/InputResolver.js:38:28)",
            "    at file:///home/private/node_modules/.pnpm/effect@4.2.2/node_modules/effect/dist/internal/effect.js:872:19",
            "    at Array.map (<anonymous>)",
            "    at run (/home/private (old)/node_modules/yaml/dist/compose/composer.js:70:34)",
            "    at run (C:\\Users\\private\\node_modules\\yaml\\dist\\index.js:1:2)",
            "    at lint (/home/private/node_modules/private-plugin/index.js:1:1)",
            "    at lint (/home/private/src/private.ts:1:1)",
            "    at lint (C:\\private\\src\\private.ts:1:1) {",
            "  [cause]: Error: ENOENT: no such file or directory, open '/home/private/file.ts'",
            "      at async open (node:internal/fs/promises:639:25) {",
            "    [cause]: TypeError: private",
            "    TypeError [ERR_INVALID_ARG_TYPE]: private",
            "        at node:fs:441:20",
            "  }",
            "}"
          ],
          "\n"
        )
      ),
      Array.join(
        [
          "InputResolutionError",
          "    at Input.read (definition) (traits/dist/Input/InputResolver.js:38:28)",
          "    at effect/dist/internal/effect.js:872:19",
          "    at run (yaml/dist/compose/composer.js:70:34)",
          "    at run (yaml\\dist\\index.js:1:2)",
          "  [cause]: Error [ENOENT]",
          "      at async open (node:internal/fs/promises:639:25)",
          "    [cause]: TypeError",
          "    TypeError [ERR_INVALID_ARG_TYPE]",
          "        at node:fs:441:20"
        ],
        "\n"
      )
    )
  })
})
