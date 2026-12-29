---
name: check-and-eval-terminology
path:
  - "**/*.{ts,tsx,js,mjs,md,mdx,astro,html,json,yml,yaml}"
content: \b[Ee]valuat(?:e|es|ed|ing|ion|ions)\b|\b(?:File|Trait)?Evaluation\b
subject: Identifiers, module and file names, MCP tool names, test names, CLI output, docs and other prose that refer to assessing files against traits or to running labelled cases.
assertion: 'Assessing files against traits is called "check": the command and MCP tool are check, the module is Check, and the result types are CheckResult, FileResult and TraitResult. Running labelled cases is called "eval". Names and prose for these two actions do not use "evaluate" or "evaluation". Unrelated meanings of "evaluate", such as evaluating an expression or argument evaluation order, are fine. A release note or migration note may name the old command or tool where it states the rename, so that users can find it in their scripts.'
purpose: One vocabulary keeps the two actions distinct, so readers and agents do not confuse checking files with running evals.
---

```diff
-export interface FileEvaluation { ... }
+export interface FileResult { ... }
```
