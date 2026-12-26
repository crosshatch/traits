import { definePlugin } from "vite-plus/lint/plugins"

import { noChainedTypeAssertions } from "./no_chained_type_assertions.ts"
import { noPackageSelfImport } from "./no_package_self_import.ts"
import { requireEffectAllExplicitConcurrency } from "./require_effect_all_explicit_concurrency.ts"
import { requireReadonlyTypeMembers } from "./require_readonly_type_members.ts"
import { schemaAsS } from "./schema_as_s.ts"
import { stripMarginMultilineText } from "./strip_margin_multiline_text.ts"

export default definePlugin({
  meta: { name: "custom" },
  rules: {
    "no-chained-type-assertions": noChainedTypeAssertions,
    "no-package-self-import": noPackageSelfImport,
    "require-effect-all-explicit-concurrency": requireEffectAllExplicitConcurrency,
    "require-readonly-type-members": requireReadonlyTypeMembers,
    "schema-as-s": schemaAsS,
    "strip-margin-multiline-text": stripMarginMultilineText
  }
})
