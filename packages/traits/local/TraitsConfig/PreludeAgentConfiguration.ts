import { Effect, Schema as S } from "effect"

/** The agent that carries out traits' preludes: a command run from the workspace root, given the task's instructions on its standard input, whose output is what the prelude found. A command that prints a result as claude -p --output-format json does has what it found and what it cost read from it, and a result that reports an error leaves the trait not assessed; one that reports no cost leaves a run with a budget unable to keep it. What the agent can reach, such as which tools and systems, is up to the command, so give it only what reading needs; docs/preludes.md has arguments that do so. */
export type PreludeAgentConfiguration = typeof PreludeAgentConfiguration.Type
export const PreludeAgentConfiguration = S.Struct({
  /** The program to run, such as claude or a script of the workspace's own. */
  command: S.NonEmptyString.annotateKey({
    description: "The program to run, such as claude or a script of the workspace's own."
  }),
  /** The arguments to run it with, such as those that limit which tools the agent may use; none when omitted. The task's instructions are given on standard input, not as an argument. */
  args: S.Array(S.String)
    .annotateKey({
      description:
        "The arguments to run it with, such as those that limit which tools the agent may use; none when omitted. The task's instructions are given on standard input, not as an argument."
    })
    .pipe(S.withDecodingDefaultKey(Effect.succeed([]))),
  /** The most seconds one task may take before it is stopped, with every process it started, and its trait left not assessed. */
  timeoutSeconds: S.Int.check(S.isGreaterThan(0))
    .annotateKey({
      description:
        "The most seconds one task may take before it is stopped, with every process it started, and its trait left not assessed."
    })
    .pipe(S.withDecodingDefaultKey(Effect.succeed(600)))
}).annotate({
  description:
    "The agent that carries out traits' preludes: a command run from the workspace root, given the task's instructions on its standard input, whose output is what the prelude found. A command that prints a result as claude -p --output-format json does has what it found and what it cost read from it, and a result that reports an error leaves the trait not assessed; one that reports no cost leaves a run with a budget unable to keep it. What the agent can reach, such as which tools and systems, is up to the command, so give it only what reading needs; docs/preludes.md has arguments that do so."
})
