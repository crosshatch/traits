---
name: declare-repository-secrets-in-alchemy
content:
  - gh secret set
  - GitHub\.Secrets\(
  - \bsecrets\.[A-Z][A-Z0-9_]*
subject: Creating or changing a GitHub Actions secret of this repository.
assertion: The secret is declared in the `GitHub.Secrets` resource of the root `alchemy.run.ts` and applied by running alchemy. It is not set by hand with `gh secret set` or the GitHub settings UI.
purpose: One script records which repository secrets exist, and running alchemy applies them.
---

```diff
-gh secret set OPENROUTER_API_KEY
+const openRouterApiKey = yield* Config.Redacted("OPENROUTER_API_KEY")
+yield* GitHub.Secrets({ ...repository, secrets: { OPENROUTER_API_KEY: openRouterApiKey } })
```
