import { Effect, Schema as S } from "effect"

/** What a model charges, in US dollars a million tokens. */
export type ModelPrice = typeof ModelPrice.Type
export const ModelPrice = S.Struct({
  /** For each million tokens read that were not cached. */
  input: S.Finite.check(S.isGreaterThanOrEqualTo(0)).annotateKey({
    description: "For each million tokens read that were not cached."
  }),
  /** For each million tokens written, with those spent reasoning. */
  output: S.Finite.check(S.isGreaterThanOrEqualTo(0)).annotateKey({
    description: "For each million tokens written, with those spent reasoning."
  }),
  /** For each million tokens read from the cache; the input price when omitted. */
  cacheRead: S.Finite.check(S.isGreaterThanOrEqualTo(0))
    .annotateKey({ description: "For each million tokens read from the cache; the input price when omitted." })
    .pipe(S.optionalKey),
  /** For each million tokens written to the cache; the input price when omitted. */
  cacheWrite: S.Finite.check(S.isGreaterThanOrEqualTo(0))
    .annotateKey({ description: "For each million tokens written to the cache; the input price when omitted." })
    .pipe(S.optionalKey)
}).annotate({ description: "What a model charges, in US dollars a million tokens." })

/** The agent that carries out traits' preludes: a command run from the workspace root, given the task's instructions on its standard input, whose output is what the prelude found. A command that prints a result as claude -p --output-format json does has what it found and what it cost read from it, and a result that reports an error leaves the trait not assessed; one that reports no cost leaves a run with a budget unable to keep it. What the agent can reach, such as which tools and systems, is up to the command, so give it only what reading needs; docs/preludes.md has arguments that do so. */
export type PreludeAgentConfiguration = typeof PreludeAgentConfiguration.Type
export const PreludeAgentConfiguration = S.Struct({
  /** How the agent is run and its reply read: command gives the task on standard input and reads what the command prints, as text or as the result claude -p --output-format json prints; codex runs codex exec, adding --json, --output-last-message, and - to the arguments, and reads what was found from the last message and the tokens used from its turn.completed event. command when omitted. */
  kind: S.Literals(["command", "codex"])
    .annotateKey({
      description:
        "How the agent is run and its reply read: command gives the task on standard input and reads what the command prints, as text or as the result claude -p --output-format json prints; codex runs codex exec, adding --json, --output-last-message, and - to the arguments, and reads what was found from the last message and the tokens used from its turn.completed event. command when omitted."
    })
    .pipe(S.withDecodingDefaultKey(Effect.succeed("command"))),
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
    .pipe(S.withDecodingDefaultKey(Effect.succeed(600))),
  /** The model the agent uses, as LiteLLM's price table names it, such as gpt-5.5, by whose price the tokens a task used are priced when the agent reports no cost of its own; when omitted, such tasks are unpriced. Name the model the arguments choose, since the agent does not say which it used. */
  model: S.NonEmptyString.annotateKey({
    description:
      "The model the agent uses, as LiteLLM's price table names it, such as gpt-5.5, by whose price the tokens a task used are priced when the agent reports no cost of its own; when omitted, such tasks are unpriced. Name the model the arguments choose, since the agent does not say which it used."
  }).pipe(S.optionalKey),
  /** Prices to use instead of LiteLLM's, by the model they are for, such as for a model it does not list or a negotiated rate; a task of a model priced here is always priced from its tokens, even when the agent reports a cost. None when omitted. */
  prices: S.Record(S.NonEmptyString, ModelPrice)
    .annotateKey({
      description:
        "Prices to use instead of LiteLLM's, by the model they are for, such as for a model it does not list or a negotiated rate; a task of a model priced here is always priced from its tokens, even when the agent reports a cost. None when omitted."
    })
    .pipe(S.withDecodingDefaultKey(Effect.succeed({}))),
  /** What one task is expected to cost, in US dollars, for --dry to estimate what prelude tasks cost; they are not priced when omitted. */
  estimatedCostPerTask: S.Finite.check(S.isGreaterThanOrEqualTo(0))
    .annotateKey({
      description:
        "What one task is expected to cost, in US dollars, for --dry to estimate what prelude tasks cost; they are not priced when omitted."
    })
    .pipe(S.optionalKey)
}).annotate({
  description:
    "The agent that carries out traits' preludes: a command run from the workspace root, given the task's instructions on its standard input, whose output is what the prelude found. A command that prints a result as claude -p --output-format json does has what it found and what it cost read from it, and a result that reports an error leaves the trait not assessed; one that reports no cost leaves a run with a budget unable to keep it. What the agent can reach, such as which tools and systems, is up to the command, so give it only what reading needs; docs/preludes.md has arguments that do so."
})
