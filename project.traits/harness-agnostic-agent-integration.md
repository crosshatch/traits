---
name: harness-agnostic-agent-integration
path:
  - action.yml
  - action/**/*.ts
  - packages/traits/Agent/**/*.ts
  - packages/traits/TraitsConfig/**/*.ts
subject: Inputs, options, environment variables and code through which Traits or its GitHub Action launches or configures an agent, outside the preset table in TraitsConfig/AgentPresets.ts.
assertion: "Traits does not install a particular agent, set its model or permissions, or name its flags or configuration variables. An agent is described only by the `agent` setting: a preset, a preset with extra `args`, or a custom command. Anything specific to one agent, such as its model, reaches it through those arguments or through the agent's own configuration."
purpose: Keep Traits independent of any one agent and out of model configuration, so users can run and configure any agent without Traits tracking its flags.
---

```diff
 # action.yml
-  agent-model:
-    description: OpenRouter model ID for OpenCode.
+  agent:
+    description: A preset name or the JSON object traits.json accepts.
```
