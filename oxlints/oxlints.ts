import { definePlugin } from "vite-plus/lint/plugins"

import { noChainedTypeAssertions } from "./no_chained_type_assertions.ts"
import { noForbiddenTermInSymbolNames } from "./no_forbidden_term_in_symbol_names.ts"
import { noGlobalData } from "./no_global_data.ts"
import { noInstanceof } from "./no_instanceof.ts"
import { noManualEffectErrorTag } from "./no_manual_effect_error_tag.ts"
import { noManualTaggedType } from "./no_manual_tagged_type.ts"
import { noMessageChains } from "./no_message_chains.ts"
import { noMutableModuleState } from "./no_mutable_module_state.ts"
import { noObjectParameters } from "./no_object_parameters.ts"
import { noOrDieInServiceConstruction } from "./no_ordie_in_service_construction.ts"
import { noPackageSelfImport } from "./no_package_self_import.ts"
import { noReduceAccumulatorCopy } from "./no_reduce_accumulator_copy.ts"
import { noReflectApply } from "./no_reflect_apply.ts"
import { noReflectGet } from "./no_reflect_get.ts"
import { noRuntimeTypeof } from "./no_runtime_typeof.ts"
import { noStaticEffectServiceForwarders } from "./no_static_effect_service_forwarders.ts"
import { noTestCodeInProduction } from "./no_test_code_in_production.ts"
import { noUnboundedRetry } from "./no_unbounded_retry.ts"
import { noUnknownParameters } from "./no_unknown_parameters.ts"
import { noUnknownTypeAliases } from "./no_unknown_type_aliases.ts"
import { noUnsafeDictionaryType } from "./no_unsafe_dictionary_type.ts"
import { noWidenThenAssert } from "./no_widen_then_assert.ts"
import { preferEffectMatch } from "./prefer_effect_match.ts"
import { preferTaggedErrorHandling } from "./prefer_tagged_error_handling.ts"
import { requireCauseWhenNarrowing } from "./require_cause_when_narrowing.ts"
import { requireEffectAllExplicitConcurrency } from "./require_effect_all_explicit_concurrency.ts"
import { requireOperationSpan } from "./require_operation_span.ts"
import { requireReadonlyTypeMembers } from "./require_readonly_type_members.ts"
import { restrictDisableComments } from "./restrict_disable_comments.ts"
import { schemaAsS } from "./schema_as_s.ts"
import { stripMarginMultilineText } from "./strip_margin_multiline_text.ts"
import { throwInEffectGen } from "./throw_in_effect_gen.ts"

export default definePlugin({
  meta: { name: "custom" },
  rules: {
    "no-chained-type-assertions": noChainedTypeAssertions,
    "no-forbidden-term-in-symbol-names": noForbiddenTermInSymbolNames,
    "no-global-data": noGlobalData,
    "no-instanceof": noInstanceof,
    "no-manual-effect-error-tag": noManualEffectErrorTag,
    "no-manual-tagged-type": noManualTaggedType,
    "no-message-chains": noMessageChains,
    "no-mutable-module-state": noMutableModuleState,
    "no-object-parameters": noObjectParameters,
    "no-ordie-in-service-construction": noOrDieInServiceConstruction,
    "no-package-self-import": noPackageSelfImport,
    "no-reduce-accumulator-copy": noReduceAccumulatorCopy,
    "no-reflect-apply": noReflectApply,
    "no-reflect-get": noReflectGet,
    "no-runtime-typeof": noRuntimeTypeof,
    "no-static-effect-service-forwarders": noStaticEffectServiceForwarders,
    "no-test-code-in-production": noTestCodeInProduction,
    "no-unbounded-retry": noUnboundedRetry,
    "no-unknown-parameters": noUnknownParameters,
    "no-unknown-type-aliases": noUnknownTypeAliases,
    "no-unsafe-dictionary-type": noUnsafeDictionaryType,
    "no-widen-then-assert": noWidenThenAssert,
    "prefer-effect-match": preferEffectMatch,
    "prefer-tagged-error-handling": preferTaggedErrorHandling,
    "require-cause-when-narrowing": requireCauseWhenNarrowing,
    "require-effect-all-explicit-concurrency": requireEffectAllExplicitConcurrency,
    "require-operation-span": requireOperationSpan,
    "require-readonly-type-members": requireReadonlyTypeMembers,
    "restrict-disable-comments": restrictDisableComments,
    "schema-as-s": schemaAsS,
    "strip-margin-multiline-text": stripMarginMultilineText,
    "throw-in-effect-gen": throwInEffectGen
  }
})
