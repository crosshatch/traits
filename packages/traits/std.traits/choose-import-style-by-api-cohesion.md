---
name: choose-import-style-by-api-cohesion
path: "**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"
content: from ["'][^."']
subject: "Imports from external dependencies: packages and their subpaths, not relative project paths."
assertion: Use a namespace import when several members of an external package form one cohesive module API and qualification clarifies their origin, such as Yaml.parse, Yaml.stringify and Yaml.YAMLParseError. Renaming two or more members of one package with aliases that embed the package name, such as parse as parseToml and stringify as stringifyToml, is a violation. Otherwise keep named imports, including independent exports from an umbrella package such as effect. A short alias of a namespace export from an umbrella package, such as Schema as S from effect, is a named import to keep. Member count alone never justifies a namespace.
purpose: Clarify API ownership without adding namespace noise to unrelated exports.
---

```diff
-import { parse as parseYaml, stringify as stringifyYaml } from "yaml"
+import * as Yaml from "yaml"
 import { Array, Effect, Option, pipe, Schema as S } from "effect"
```
