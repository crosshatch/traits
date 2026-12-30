import * as Predicate from "effect/Predicate"
import * as S from "effect/Schema"

import { AgentPresetName, agentPresets } from "./AgentPresets.ts"
import { CustomAgent } from "./CustomAgent.ts"
import { PresetAgent } from "./PresetAgent.ts"

/** The agent setting: a preset name, a preset with extra arguments, or a custom command. */
export type AgentConfig = typeof AgentConfig.Type
export const AgentConfig = S.Union([AgentPresetName, PresetAgent, CustomAgent])

/** The preset a setting names, if any. */
export const presetOf = (agent: AgentConfig): AgentPresetName | undefined => {
  if (Predicate.isString(agent)) {
    return agent
  }
  return "preset" in agent ? agent.preset : undefined
}

/** The command a setting runs: the custom one, or a preset's own with any extra arguments ahead of the ones it has to end with. */
export const resolveAgent = (agent: AgentConfig): CustomAgent => {
  if (!Predicate.isString(agent) && "command" in agent) {
    return agent
  }
  const { preset, args, timeout } = Predicate.isString(agent) ? { preset: agent, args: [] } : agent
  const { command, leading, trailing } = agentPresets[preset]
  return {
    command,
    args: [...leading, ...args, ...trailing],
    ...(timeout && { timeout })
  }
}
