---
name: module-named-files-over-internal-index
revision: Allow a cohesive module to expose a namespace through a dedicated barrel while keeping its core definition easy to find.
path: "**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"
subject: Filenames of internal modules, directory entry modules, and barrels. Judge the checked file's own name and role independently of the modules it imports.
assertion: Name internal implementation files after the module or operation they define. Keep a directory's core module in a same-named file inside the directory, such as Report/Report.ts. An internal index.ts complies only when its directory has a same-named core module and the index.ts contains nothing but re-exports of that directory's modules; such a barrel is optional, and a directory of independent modules, such as util/, needs none. An index.ts the prelude reports as a package export also complies, as does the tables/index.ts barrel of database table definitions (see separate-table-definitions-with-barrel). Update imports when renaming.
purpose: Make the core definition easy to locate and give callers a single import path for related operations.
prelude: Report whether the nearest package.json has a package export pointing to this file. For an index.ts, also list its sibling modules and report whether one is named after the directory.
---

For example, `Report/Report.ts` defines the report schema and `Report/fromEvaluation.ts` builds a report. The barrel in `Report/index.ts` exposes both.

```ts
export * from "./Report.ts"
export * from "./fromEvaluation.ts"
```

Callers can then use the directory as a namespace.

```ts
import * as Report from "./Report/index.ts"

const report = Report.fromEvaluation(evaluation)
```

Within the directory, import siblings directly to avoid cycles through the barrel. A single-file module can keep its named file without adding a barrel.

Importing an index.ts does not make the importer a violation: `import * as Report from "../../Report/index.ts"` in Cli/commands/evaluate.ts complies, since evaluate.ts is named for its own operation.
