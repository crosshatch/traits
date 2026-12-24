---
name: distinct-names-not-transposed-words
path: "**/*.{ts,tsx}"
subject: Exported types, schemas or values used together, such as members of one union, where one name is the other's words in a different order.
assertion: Rename one so that it says what sets its definition apart, for example by adding the distinguishing word.
purpose: Names that only swap word order do not show how the definitions differ, and it is easy to import the wrong one.
---

```diff
-export const AgentConfig = S.Union([AgentPreset, PresetAgent, CustomAgent])
+export const AgentConfig = S.Union([AgentPresetName, PresetAgent, CustomAgent])
```
