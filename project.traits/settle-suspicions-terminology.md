---
name: settle-suspicions-terminology
path:
  - "**/*.{ts,tsx,js,mjs,md,mdx,astro,html,json,yml,yaml}"
content: "[Ss]uspicions?\\b|[Ff]indings?\\b"
subject: Prose and identifiers that refer to bringing suspicions to an end without saying which way, such as tool descriptions, prompts, CLI output, error messages, docs and site copy.
assertion: 'Ending a suspicion either way, by fixing the code or by dismissing the suspicion as a false positive, is called "settling" it: suspicions are settled, unsettled or still to be settled. Text that means either outcome does not use another verb such as "resolve", "address", "handle" or "clear". "Fix" and "dismiss" are kept wherever one specific outcome is meant, including where the two are being defined or told apart.'
purpose: One word for both outcomes keeps instructions short and stops readers and agents from taking "resolve" or "address" to mean only a code fix.
---

```diff
-Follow check's guidance to resolve new suspicions.
+Follow check's guidance to settle new suspicions.
```
