import { definePlugin } from "vite-plus/lint/plugins"

import { noChainedTypeAssertions } from "./no_chained_type_assertions.ts"
import { noForbiddenTermInSymbolNames } from "./no_forbidden_term_in_symbol_names.ts"
import { noInstanceof } from "./no_instanceof.ts"
import { noObjectParameters } from "./no_object_parameters.ts"
import { noPackageSelfImport } from "./no_package_self_import.ts"
import { noReduceAccumulatorCopy } from "./no_reduce_accumulator_copy.ts"
import { noReflectApply } from "./no_reflect_apply.ts"
import { noReflectGet } from "./no_reflect_get.ts"
import { noRuntimeTypeof } from "./no_runtime_typeof.ts"
import { noUnknownParameters } from "./no_unknown_parameters.ts"
import { noUnknownTypeAliases } from "./no_unknown_type_aliases.ts"
import { noUnsafeDictionaryType } from "./no_unsafe_dictionary_type.ts"
import { noWidenThenAssert } from "./no_widen_then_assert.ts"
import { requireEffectAllExplicitConcurrency } from "./require_effect_all_explicit_concurrency.ts"
import { requireReadonlyTypeMembers } from "./require_readonly_type_members.ts"
import { restrictDisableComments } from "./restrict_disable_comments.ts"
import { schemaAsS } from "./schema_as_s.ts"
import { stripMarginMultilineText } from "./strip_margin_multiline_text.ts"

export default definePlugin({
  meta: { name: "custom" },
  rules: {
    "no-chained-type-assertions": noChainedTypeAssertions,
    "no-instanceof": noInstanceof,
    "no-object-parameters": noObjectParameters,
    "no-package-self-import": noPackageSelfImport,
    "no-reduce-accumulator-copy": noReduceAccumulatorCopy,
    "no-reflect-apply": noReflectApply,
    "no-reflect-get": noReflectGet,
    "no-runtime-typeof": noRuntimeTypeof,
    "no-forbidden-term-in-symbol-names": noForbiddenTermInSymbolNames,
    "no-unknown-parameters": noUnknownParameters,
    "no-unknown-type-aliases": noUnknownTypeAliases,
    "no-unsafe-dictionary-type": noUnsafeDictionaryType,
    "no-widen-then-assert": noWidenThenAssert,
    "require-effect-all-explicit-concurrency": requireEffectAllExplicitConcurrency,
    "require-readonly-type-members": requireReadonlyTypeMembers,
    "restrict-disable-comments": restrictDisableComments,
    "schema-as-s": schemaAsS,
    "strip-margin-multiline-text": stripMarginMultilineText
  }
})
