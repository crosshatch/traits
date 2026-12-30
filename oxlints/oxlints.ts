import { definePlugin } from "vite-plus/lint/plugins"

import { noAssertionlessTest } from "./no_assertionless_test.ts"
import { noBlanketCatchDefault } from "./no_blanket_catch_default.ts"
import { noBoundJsonStringTranscoder } from "./no_bound_json_string_transcoder.ts"
import { noCauseInHttpResponse } from "./no_cause_in_http_response.ts"
import { noChainedTypeAssertions } from "./no_chained_type_assertions.ts"
import { noConstructorAroundPipe } from "./no_constructor_around_pipe.ts"
import { noCrossPackageDeepImport } from "./no_cross_package_deep_import.ts"
import { noDefinitionsInIndex } from "./no_definitions_in_index.ts"
import { noEagerAcquire } from "./no_eager_acquire.ts"
import { noEffectDoNotation } from "./no_effect_do_notation.ts"
import { noEffectIgnoreThenAs } from "./no_effect_ignore_then_as.ts"
import { noEffectRun } from "./no_effect_run.ts"
import { noErrorMessageField } from "./no_error_message_field.ts"
import { noErrorNameField } from "./no_error_name_field.ts"
import { noForbiddenTermInSymbolNames } from "./no_forbidden_term_in_symbol_names.ts"
import { noGetOrThrow } from "./no_get_or_throw.ts"
import { noGlobalData } from "./no_global_data.ts"
import { noInlineSchemaType } from "./no_inline_schema_type.ts"
import { noInstanceof } from "./no_instanceof.ts"
import { noInvisibleUnicode } from "./no_invisible_unicode.ts"
import { noLengthComparison } from "./no_length_comparison.ts"
import { noLiveLayerAlias } from "./no_live_layer_alias.ts"
import { noLocaleCompare } from "./no_locale_compare.ts"
import { noLooseSatisfiesRecord } from "./no_loose_satisfies_record.ts"
import { noManagedRuntimeInEffect } from "./no_managed_runtime_in_effect.ts"
import { noManualEffectErrorTag } from "./no_manual_effect_error_tag.ts"
import { noManualTaggedType } from "./no_manual_tagged_type.ts"
import { noMessageChains } from "./no_message_chains.ts"
import { noMutableModuleState } from "./no_mutable_module_state.ts"
import { noMutableServiceState } from "./no_mutable_service_state.ts"
import { noNestedEffectGen } from "./no_nested_effect_gen.ts"
import { noNodeSqliteImport } from "./no_node_sqlite_import.ts"
import { noObjectParameters } from "./no_object_parameters.ts"
import { noOpaqueInstanceFields } from "./no_opaque_instance_fields.ts"
import { noOrDieInServiceConstruction } from "./no_ordie_in_service_construction.ts"
import { noOwnBarrelImport } from "./no_own_barrel_import.ts"
import { noPackageSelfImport } from "./no_package_self_import.ts"
import { noPerCallCacheConstruction } from "./no_per_call_cache_construction.ts"
import { noPlaceholderImplementation } from "./no_placeholder_implementation.ts"
import { noPointFreeLog } from "./no_point_free_log.ts"
import { noPromiseChainsInTests } from "./no_promise_chains_in_tests.ts"
import { noReduceAccumulatorCopy } from "./no_reduce_accumulator_copy.ts"
import { noReflectApply } from "./no_reflect_apply.ts"
import { noReflectGet } from "./no_reflect_get.ts"
import { noReturnTypeOfFunction } from "./no_return_type_of_function.ts"
import { noRunCollectOnUnboundedStream } from "./no_run_collect_on_unbounded_stream.ts"
import { noRuntimeTypeof } from "./no_runtime_typeof.ts"
import { noSchemaGuardConstant } from "./no_schema_guard_constant.ts"
import { noSequentialEffectAll } from "./no_sequential_effect_all.ts"
import { noSingleUseLocalBindings } from "./no_single_use_local_bindings.ts"
import { noSingleUseModuleBindings } from "./no_single_use_module_bindings.ts"
import { noSingleYieldEffectFn } from "./no_single_yield_effect_fn.ts"
import { noStaticEffectServiceForwarders } from "./no_static_effect_service_forwarders.ts"
import { noStoredTextCoder } from "./no_stored_text_coder.ts"
import { noTautologicalAssertion } from "./no_tautological_assertion.ts"
import { noTestCodeInProduction } from "./no_test_code_in_production.ts"
import { noTestLifecycleHooks } from "./no_test_lifecycle_hooks.ts"
import { noTestRunnerDetection } from "./no_test_runner_detection.ts"
import { noThrowStatement } from "./no_throw_statement.ts"
import { noTimeoutDieInTests } from "./no_timeout_die_in_tests.ts"
import { noTryCatch } from "./no_try_catch.ts"
import { noTypeofMemberIndex } from "./no_typeof_member_index.ts"
import { noUnboundedRetry } from "./no_unbounded_retry.ts"
import { noUnionOfPickedCases } from "./no_union_of_picked_cases.ts"
import { noUnknownParameters } from "./no_unknown_parameters.ts"
import { noUnknownTypeAliases } from "./no_unknown_type_aliases.ts"
import { noUnqualifiedSchemaName } from "./no_unqualified_schema_name.ts"
import { noUnsafeDictionaryType } from "./no_unsafe_dictionary_type.ts"
import { noWidenThenAssert } from "./no_widen_then_assert.ts"
import { oneTablePerFile } from "./one_table_per_file.ts"
import { pipeSchemaFieldModifiers } from "./pipe_schema_field_modifiers.ts"
import { preferBetweenLength } from "./prefer_between_length.ts"
import { preferDedicatedSchemas } from "./prefer_dedicated_schemas.ts"
import { preferDurationConstructors } from "./prefer_duration_constructors.ts"
import { preferEffectMatch } from "./prefer_effect_match.ts"
import { preferExtractTag } from "./prefer_extract_tag.ts"
import { preferNamespaceImport } from "./prefer_namespace_import.ts"
import { preferNamespaceImportForLocalModules } from "./prefer_namespace_import_for_local_modules.ts"
import { preferPluralTagHandlers } from "./prefer_plural_tag_handlers.ts"
import { preferProvideLayerArray } from "./prefer_provide_layer_array.ts"
import { preferRedactedConfig } from "./prefer_redacted_config.ts"
import { preferReturnSatisfies } from "./prefer_return_satisfies.ts"
import { preferSchemaOptionalKey } from "./prefer_schema_optional_key.ts"
import { preferSchemaTaggedUnion } from "./prefer_schema_tagged_union.ts"
import { preferTaggedErrorHandling } from "./prefer_tagged_error_handling.ts"
import { requireCauseWhenNarrowing } from "./require_cause_when_narrowing.ts"
import { requireEffectAllExplicitConcurrency } from "./require_effect_all_explicit_concurrency.ts"
import { requireErrorClassSuffix } from "./require_error_class_suffix.ts"
import { requireFilterMetadata } from "./require_filter_metadata.ts"
import { requireNamedEffectFn } from "./require_named_effect_fn.ts"
import { requireOperationSpan } from "./require_operation_span.ts"
import { requireReadonlyTypeMembers } from "./require_readonly_type_members.ts"
import { requireSameNamedTableType } from "./require_same_named_table_type.ts"
import { requireSchemaTypeDocs } from "./require_schema_type_docs.ts"
import { requireServiceMemberDocs } from "./require_service_member_docs.ts"
import { requireTaggedEnumFactory } from "./require_tagged_enum_factory.ts"
import { restrictDisableComments } from "./restrict_disable_comments.ts"
import { schemaAsS } from "./schema_as_s.ts"
import { stripMarginMultilineText } from "./strip_margin_multiline_text.ts"

export default definePlugin({
  meta: { name: "custom" },
  rules: {
    "no-assertionless-test": noAssertionlessTest,
    "no-blanket-catch-default": noBlanketCatchDefault,
    "no-bound-json-string-transcoder": noBoundJsonStringTranscoder,
    "no-cause-in-http-response": noCauseInHttpResponse,
    "no-chained-type-assertions": noChainedTypeAssertions,
    "no-constructor-around-pipe": noConstructorAroundPipe,
    "no-cross-package-deep-import": noCrossPackageDeepImport,
    "no-definitions-in-index": noDefinitionsInIndex,
    "no-eager-acquire": noEagerAcquire,
    "no-effect-do-notation": noEffectDoNotation,
    "no-effect-ignore-then-as": noEffectIgnoreThenAs,
    "no-effect-run": noEffectRun,
    "no-error-message-field": noErrorMessageField,
    "no-error-name-field": noErrorNameField,
    "no-forbidden-term-in-symbol-names": noForbiddenTermInSymbolNames,
    "no-get-or-throw": noGetOrThrow,
    "no-global-data": noGlobalData,
    "no-inline-schema-type": noInlineSchemaType,
    "no-instanceof": noInstanceof,
    "no-invisible-unicode": noInvisibleUnicode,
    "no-length-comparison": noLengthComparison,
    "no-live-layer-alias": noLiveLayerAlias,
    "no-locale-compare": noLocaleCompare,
    "no-loose-satisfies-record": noLooseSatisfiesRecord,
    "no-managed-runtime-in-effect": noManagedRuntimeInEffect,
    "no-manual-effect-error-tag": noManualEffectErrorTag,
    "no-manual-tagged-type": noManualTaggedType,
    "no-message-chains": noMessageChains,
    "no-mutable-module-state": noMutableModuleState,
    "no-mutable-service-state": noMutableServiceState,
    "no-nested-effect-gen": noNestedEffectGen,
    "no-node-sqlite-import": noNodeSqliteImport,
    "no-object-parameters": noObjectParameters,
    "no-opaque-instance-fields": noOpaqueInstanceFields,
    "no-ordie-in-service-construction": noOrDieInServiceConstruction,
    "no-own-barrel-import": noOwnBarrelImport,
    "no-package-self-import": noPackageSelfImport,
    "no-per-call-cache-construction": noPerCallCacheConstruction,
    "no-placeholder-implementation": noPlaceholderImplementation,
    "no-point-free-log": noPointFreeLog,
    "no-promise-chains-in-tests": noPromiseChainsInTests,
    "no-reduce-accumulator-copy": noReduceAccumulatorCopy,
    "no-reflect-apply": noReflectApply,
    "no-reflect-get": noReflectGet,
    "no-return-type-of-function": noReturnTypeOfFunction,
    "no-run-collect-on-unbounded-stream": noRunCollectOnUnboundedStream,
    "no-runtime-typeof": noRuntimeTypeof,
    "no-schema-guard-constant": noSchemaGuardConstant,
    "no-sequential-effect-all": noSequentialEffectAll,
    "no-single-yield-effect-fn": noSingleYieldEffectFn,
    "no-single-use-local-bindings": noSingleUseLocalBindings,
    "no-single-use-module-bindings": noSingleUseModuleBindings,
    "no-static-effect-service-forwarders": noStaticEffectServiceForwarders,
    "no-stored-text-coder": noStoredTextCoder,
    "no-tautological-assertion": noTautologicalAssertion,
    "no-test-code-in-production": noTestCodeInProduction,
    "no-test-lifecycle-hooks": noTestLifecycleHooks,
    "no-test-runner-detection": noTestRunnerDetection,
    "no-throw-statement": noThrowStatement,
    "no-timeout-die-in-tests": noTimeoutDieInTests,
    "no-try-catch": noTryCatch,
    "no-typeof-member-index": noTypeofMemberIndex,
    "no-unbounded-retry": noUnboundedRetry,
    "no-union-of-picked-cases": noUnionOfPickedCases,
    "no-unknown-parameters": noUnknownParameters,
    "no-unknown-type-aliases": noUnknownTypeAliases,
    "no-unqualified-schema-name": noUnqualifiedSchemaName,
    "no-unsafe-dictionary-type": noUnsafeDictionaryType,
    "no-widen-then-assert": noWidenThenAssert,
    "one-table-per-file": oneTablePerFile,
    "pipe-schema-field-modifiers": pipeSchemaFieldModifiers,
    "prefer-between-length": preferBetweenLength,
    "prefer-dedicated-schemas": preferDedicatedSchemas,
    "prefer-duration-constructors": preferDurationConstructors,
    "prefer-effect-match": preferEffectMatch,
    "prefer-extract-tag": preferExtractTag,
    "prefer-namespace-import": preferNamespaceImport,
    "prefer-namespace-import-for-local-modules": preferNamespaceImportForLocalModules,
    "prefer-plural-tag-handlers": preferPluralTagHandlers,
    "prefer-provide-layer-array": preferProvideLayerArray,
    "prefer-redacted-config": preferRedactedConfig,
    "prefer-return-satisfies": preferReturnSatisfies,
    "prefer-schema-optional-key": preferSchemaOptionalKey,
    "prefer-schema-tagged-union": preferSchemaTaggedUnion,
    "prefer-tagged-error-handling": preferTaggedErrorHandling,
    "require-cause-when-narrowing": requireCauseWhenNarrowing,
    "require-effect-all-explicit-concurrency": requireEffectAllExplicitConcurrency,
    "require-same-named-table-type": requireSameNamedTableType,
    "require-error-class-suffix": requireErrorClassSuffix,
    "require-filter-metadata": requireFilterMetadata,
    "require-named-effect-fn": requireNamedEffectFn,
    "require-operation-span": requireOperationSpan,
    "require-readonly-type-members": requireReadonlyTypeMembers,
    "require-schema-type-docs": requireSchemaTypeDocs,
    "require-service-member-docs": requireServiceMemberDocs,
    "require-tagged-enum-factory": requireTaggedEnumFactory,
    "restrict-disable-comments": restrictDisableComments,
    "schema-as-s": schemaAsS,
    "strip-margin-multiline-text": stripMarginMultilineText
  }
})
