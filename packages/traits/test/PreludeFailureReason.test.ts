import { assert, describe, it } from "@effect/vitest"
import { Cause, Effect, pipe, PlatformError, Schema as S } from "effect"

import { AgentError, AgentErrorReason } from "../Agent/AgentError.ts"
import * as Incomplete from "../Assessment/IncompleteAssessmentReason.ts"
import * as PreludeFailureReason from "../Assessment/PreludeFailureReason.ts"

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
        const preludeReason = PreludeFailureReason.fromError(AgentError.make({ reason }))
        const result = Incomplete.IncompleteAssessmentReason.cases.PreludeFailed.make({ reason: preludeReason })
        const encoded = yield* S.encodeEffect(Incomplete.IncompleteAssessmentReason)(result)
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

  it("preserves the missing agent permission", () => {
    const reason = AgentErrorReason.cases.NotConfigured.make({ permission: "read" })
    const preludeReason = PreludeFailureReason.fromError(AgentError.make({ reason }))
    assert.deepEqual(
      preludeReason,
      PreludeFailureReason.PreludeFailureReason.cases.NotConfigured.make({ permission: "read" })
    )
    assert.include(PreludeFailureReason.render(preludeReason), "read access")
  })
})
