import * as Effect from "effect/Effect"
import * as S from "effect/Schema"

import { AgentPresetName } from "./AgentPresets.ts"
import { timeout } from "./CommonFields.ts"

/** An agent preset with extra arguments or a timeout. */
export type PresetAgent = typeof PresetAgent.Type
export const PresetAgent = S.Struct({
  /** The preset to run. */
  preset: AgentPresetName.annotateKey({ description: "The preset to run." }),
  /** Arguments added after the preset's first arguments and before the ones it has to end with, such as the harness's model flag. */
  args: S.Array(S.String)
    .annotateKey({
      description:
        "Arguments added after the preset's first arguments and before the ones it has to end with, such as the harness's model flag."
    })
    .pipe(S.withDecodingDefaultKey(Effect.succeed([]))),
  /** Maximum duration of one agent invocation, e.g. "10 minutes". No timeout applies when omitted. */
  timeout
}).annotate({ description: "A preset with extra arguments or a timeout." })
