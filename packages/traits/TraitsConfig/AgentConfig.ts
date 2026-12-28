import { Predicate, Schema as S } from "effect"

import { AgentPresetName, agentPresets } from "./AgentPresets.ts"
import { CustomAgent } from "./CustomAgent.ts"
import { PresetAgent } from "./PresetAgent.ts"

/** Whether an agent run may only read the project or also edit it. */
export type AgentPermission = typeof AgentPermission.Type
export const AgentPermission = S.Literals(["read", "edit"])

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

/** The command a setting runs: a preset's own, with any extra arguments after its shared ones, or the custom one. */
export const resolveAgent = (agent: AgentConfig): CustomAgent => {
  if (Predicate.isString(agent)) {
    return agentPresets[agent]
  }
  if ("command" in agent) {
    return agent
  }
  const preset = agentPresets[agent.preset]
  return {
    ...preset,
    args: [...preset.args, ...agent.args],
    ...(agent.timeout && { timeout: agent.timeout })
  }
}
