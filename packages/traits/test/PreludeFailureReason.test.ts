import { assert, describe, it } from "@effect/vitest"
import * as Cause from "effect/Cause"
import * as Effect from "effect/Effect"
import { pipe } from "effect/Function"
import * as PlatformError from "effect/PlatformError"
import * as S from "effect/Schema"

import { AgentError, AgentErrorReason } from "../Agent/index.ts"
import { IncompleteAssessmentReason as Incomplete, PreludeFailureReason } from "../Assessment/index.ts"

describe("prelude failure reports", () => {
  it.effect("reports platform tags and exit codes without exposing private process details", () =>
    Effect.gen(function* () {
      const cause = PlatformError.systemError({
        _tag: "NotFound",
        module: "ChildProcessSpawner",
        method: "spawn",
        pathOrDescriptor: "/private/path",
        description: "private description"
      })
      for (const [reason, expected, message] of [
        [
          AgentErrorReason.cases.ProcessFailed.make({ command: "private command", cause }),
          { _tag: "ProcessFailed", platformError: "NotFound" },
          "Agent process failed (NotFound)."
        ],
        [
          AgentErrorReason.cases.NonZeroExit.make({ exitCode: 7, diagnostics: "private diagnostics" }),
          { _tag: "NonZeroExit", exitCode: 7 },
          "Agent exited with code 7."
        ]
      ] as const) {
        const result = Incomplete.IncompleteAssessmentReason.cases.PreludeFailed.make({
          reason: PreludeFailureReason.fromError(AgentError.make({ reason }))
        })
        const encoded = yield* pipe(result, S.encodeEffect(Incomplete.IncompleteAssessmentReason))
        assert.deepEqual(encoded, {
          _tag: "PreludeFailed",
          reason: expected
        })
        assert.strictEqual(Incomplete.render(result), `The agent could not complete the trait prelude. ${message}`)
      }
    })
  )

  it.effect("renders reports with platform tags from other Effect versions", () =>
    Effect.gen(function* () {
      const reason = yield* pipe(
        { _tag: "ProcessFailed", platformError: "FuturePlatformTag" },
        S.decodeEffect(PreludeFailureReason.PreludeFailureReason)
      )
      assert.strictEqual(PreludeFailureReason.render(reason), "Agent process failed (FuturePlatformTag).")
    })
  )

  it("reports a timeout without exposing the original message", () => {
    const reason = PreludeFailureReason.fromError(new Cause.TimeoutError("private message"))
    assert.deepEqual(reason, PreludeFailureReason.PreludeFailureReason.cases.Timeout.make({}))
    assert.strictEqual(PreludeFailureReason.render(reason), "Agent timed out.")
  })

  it("reports a missing agent", () => {
    const preludeReason = PreludeFailureReason.fromError(
      AgentError.make({ reason: AgentErrorReason.cases.NotConfigured.make({}) })
    )
    assert.deepEqual(preludeReason, PreludeFailureReason.PreludeFailureReason.cases.NotConfigured.make({}))
    assert.include(PreludeFailureReason.render(preludeReason), "No agent is configured")
  })
})
