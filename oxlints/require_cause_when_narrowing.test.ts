import * as String from "effect/String"
import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { requireCauseWhenNarrowing } from "./require_cause_when_narrowing.ts"

RuleTester.describe = describe
RuleTester.it = it

const imports = String.stripMargin(`
|import * as Effect from "effect/Effect";
|`)
const missingCause = (operator: string, error: string) => ({ messageId: "missingCause", data: { operator, error } })

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "require-cause-when-narrowing",
  requireCauseWhenNarrowing,
  {
    valid: [
      {
        code: String.stripMargin(`${imports}
        |const a = decode(text).pipe(Effect.mapError((cause) => BadRequest.make({ reason: "Invalid JSON", cause })));
        |const b = decode(text).pipe(Effect.mapError((error) => new BadRequest({ reason: error.message })));
		|const c = decode(text).pipe(Effect.mapError(() => BadRequest.make({ reason: "Invalid JSON", ...details })));`)
      },
      // Capture before narrowing.
      {
        code: String.stripMargin(`${imports}
        |const a = decode(text).pipe(Effect.tapError(Effect.logError), Effect.mapError(() => BadRequest.make({ reason: "Invalid JSON" })));
        |const b = Effect.fn("decode")(function* () {}, Effect.tapCause(Effect.logError), Effect.catch(() => Effect.fail(new Failed())));
		|const c = Effect.mapError(Effect.tapErrorCause(decode(text), Effect.logError), () => new Failed());`)
      },
      // Specific expected tags are handled on purpose.
      {
        code: String.stripMargin(`${imports}
        |const a = load.pipe(Effect.catchTag("NotFound", () => Effect.fail(new Missing())));
		|const b = load.pipe(Effect.catchTags({ NotFound: () => Effect.fail(new Missing()) }));`)
      },
      // Recovering with a value, or constructing inside a nested function, is not narrowing.
      {
        code: String.stripMargin(`${imports}
        |const a = load.pipe(Effect.orElse(() => Effect.succeed(new Fallback())));
        |const b = load.pipe(Effect.catch(() => Effect.sync(() => new Fallback())));
		|const c = load.pipe(Effect.catch(() => Effect.succeed(Option.make(1))));`)
      },
      // Not Effect's Effect.
      {
        code: String.stripMargin(`
        |import * as Effect from "other-library";
		|const a = load.pipe(Effect.mapError(() => new Failed()));`)
      }
    ],
    invalid: [
      {
        code: String.stripMargin(`${imports}
			|const a = decode(text).pipe(Effect.mapError(() => BadRequest.make({ reason: "Invalid JSON" })));`),
        errors: [missingCause("Effect.mapError", "BadRequest")]
      },
      {
        code: String.stripMargin(`${imports}
			|const a = Effect.mapError(decode(text), (_error) => new McpDialFailed({ message: "bad frame" }));`),
        errors: [missingCause("Effect.mapError", "McpDialFailed")]
      },
      {
        code: String.stripMargin(`${imports}
        |const a = read.pipe(Effect.catch(() => AuthUnavailable.make({ error: "unavailable" })));
        |const b = read.pipe(Effect.catchAll(() => Effect.fail(new Unavailable())));
        |const c = read.pipe(Effect.orElse(() => Effect.gen(function* () {
        |return yield* new Unavailable({ reason: "down" });
        |})));
			|const d = read.pipe(Effect.catchCause(() => { return Effect.fail(Errors.Unavailable.make()); }));`),
        errors: [
          missingCause("Effect.catch", "AuthUnavailable"),
          missingCause("Effect.catchAll", "Unavailable"),
          missingCause("Effect.orElse", "Unavailable"),
          missingCause("Effect.catchCause", "Errors.Unavailable")
        ]
      },
      {
        code: String.stripMargin(`${imports}
        |const a = read.pipe(Effect.tapError(Effect.logError)).pipe(Effect.map(f), Effect.mapError(() => new Failed()));
			|const b = read.pipe(Effect.mapError(() => new Failed()), Effect.tapError(Effect.logError));`),
        errors: [missingCause("Effect.mapError", "Failed")]
      }
    ]
  }
)
