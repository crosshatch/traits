import * as Context from "effect/Context"

/** What the current command is about to use the agent for, each as the subject of a sentence, which the check holds the configured agent to. */
export class Needs extends Context.Reference<ReadonlyArray<string>>("traits/Preflight/Needs", {
  defaultValue: () => []
}) {}
