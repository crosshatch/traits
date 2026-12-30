---
name: minimal-next-steps-in-tool-replies
path: packages/traits/Mcp/**/*.ts
subject: Next-step text that an MCP tool reply returns to the agent, such as a next or instructions field.
assertion: A reply gives a step only for a result the agent must act on for the traits flow to stay correct, such as settling newly reported suspicions and checking again, or retrying after a stale ID. No step is given for a result that is informational or usually present, such as uncertain matches, or for an outcome whose name already says what to do. Each step is one or two short sentences, scoped to what this reply newly reports so that it does not send the agent after findings unrelated to its task, and it does not restate how to read the result or guidance the tool description or server instructions already give.
purpose: Text in a tool reply is the most salient thing in the agent's context, so a step the agent did not need can pull it away from the user's task or from the correct step it would have taken anyway.
---

```diff
 const next = [
   ...(Report.hasSuspicions(full) ? [nextSteps.suspicions] : []),
-  ...(uncertain === undefined ? [] : [nextSteps.uncertain]),
   ...(Report.hasIncomplete(full) ? [nextSteps.incomplete] : [])
 ]
```

```diff
-"NotDismissible: the finding cannot be dismissed. Do not submit it again."
```
