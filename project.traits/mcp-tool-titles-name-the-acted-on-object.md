---
name: mcp-tool-titles-name-the-acted-on-object
path: packages/traits/Mcp/**/*.ts
content: Tool\.Title
subject: Tool.Title annotations on MCP tools.
assertion: The noun in each tool title names the thing the call acts on or produces, using the term users see in docs, CLI output and other tool titles, such as Traits, Findings, Assessments or Feedback. It does not use an internal implementation term like a table, module or schema name, a vague placeholder like Data or Items, or a noun for something the call does not act on. Prepositions are fine when the verb needs one, as in "Reflect on Feedback". The verb-plus-object Title Case form is enforced by a test, so this trait only covers whether the noun is the right one.
purpose: Users glance at tool titles in permission prompts and transcripts. A title that names the user-facing object of the call tells them what the tool changes or returns, and keeps the titles consistent with the project's vocabulary.
---

```diff
-  .annotate(Tool.Title, "Inspect Rows")
+  .annotate(Tool.Title, "Inspect Assessments")
```
