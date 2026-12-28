---
name: alphabetical-unordered-configuration
path: "**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs,json,jsonc,yaml,yml,toml}"
subject: Configuration lists and fields whose ordering has no semantic significance. Members of domain types and schemas (literal or union members, struct fields, enum cases) are not configuration.
assertion: Order such lists and fields alphabetically. Preserve intentional dependency, execution, precedence and user-facing order, key order that a formatter enforces, and any order another trait prescribes, such as packages first in pnpm-workspace.yaml (see workspace-packages-first). Alphabetical means the order of the entries as written, compared character by character, including leading punctuation such as ./ and @. A list already in that order complies.
purpose: Make unordered configuration easy to scan and reduce incidental diff churn without changing execution semantics.
---

```diff
-projects: ["packages/core/vite.config.ts", "lints/vite.config.ts"]
+projects: ["lints/vite.config.ts", "packages/core/vite.config.ts"]
```

Not violations:

- `["./packages/@scope/a", "./packages/b", "./site"]`: `@` sorts before letters.
- package.json keys in the order the formatter enforces, such as `name`, `version`, `license`.
- A `files` list with its included patterns in order followed by its excluded (`!`) patterns in order, since an exclusion must follow what it excludes.
- GitHub workflow keys in their conventional reading order, such as `name`, `on`, `permissions`, `jobs`, or `name`, `id`, `uses`, `with`, `env`, `run` in a step. Steps run in the order listed. The unordered parts, such as the events under `on`, a `types` list and the inputs under `with`, are alphabetical.
- `S.Literals(["Pass", "Fail", "Inconclusive"])`: it defines a domain type, not configuration.
