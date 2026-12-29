import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { preferNamespaceImportForLocalModules } from "./prefer_namespace_import_for_local_modules.ts"

RuleTester.describe = describe
RuleTester.it = it

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "prefer-namespace-import-for-local-modules",
  preferNamespaceImportForLocalModules,
  {
    valid: [
      'import * as Trait from "./Trait.ts"',
      'import { check, type CheckTrait } from "../Check/Check.ts"',
      'import { Profile, ProfileName } from "./Profile/Profile.ts"',
      'import { parse as read, serialize as write } from "./Trait.ts"',
      'import { Array, Effect, Option } from "effect"',
      'import { Enrichment, EnrichmentError, EnrichmentName } from "./index.ts"',
      'import { Enrichment, EnrichmentError, EnrichmentName } from "../Enrichment/index.ts"',
      'import { Enrichment, EnrichmentError, EnrichmentName } from ".."',
      'import { Input, InputRange, InputSource } from "../util/Input.ts"',
      'import { effectModule, isEffectCall, memberName } from "./shared/effect_modules.ts"',
      'import { allowance, dotenv, optional, Verbose } from "./Flags.ts"\nconst flags = { allowance, dotenv }',
      'import * as Flags from "./Flags.ts"\nconst flags = { limit: Flags.allowance, [name]: Flags.name }',
      'import * as Flags from "../util/Flags.ts"\nconst flags = { allowance: Flags.allowance }',
      'import * as Flags from "./index.ts"\nconst flags = { allowance: Flags.allowance }',
      {
        code: 'import { Change, ChangeWithAfter, ChangeWithBefore } from "./Change.ts"',
        filename: "packages/traits/util/Evolution.ts"
      }
    ],
    invalid: [
      {
        code: 'import * as Flags from "./Flags.ts"\nconst flags = { allowance: Flags.allowance, dotenv: Flags.dotenv }',
        errors: [
          { messageId: "named", data: { name: "allowance", namespace: "Flags" } },
          { messageId: "named", data: { name: "dotenv", namespace: "Flags" } }
        ]
      },
      {
        code: 'import { allowance, dotenv, optional } from "./Flags.ts"\nconst flags = { limit: allowance }',
        errors: [{ messageId: "namespace", data: { name: "Flags", count: 3 } }]
      },
      {
        code: 'import { parse, serialize, Trait } from "./Trait.ts"',
        errors: [{ messageId: "namespace", data: { name: "Trait", count: 3 } }]
      },
      {
        code: 'import type { Trait, TraitName, TraitPath } from "../Trait/Trait.ts"',
        errors: [{ messageId: "namespace", data: { name: "Trait", count: 3 } }]
      },
      {
        code: 'import { parse as parseTrait, serialize as serializeTrait } from "./Trait.ts"',
        errors: [{ messageId: "aliases", data: { name: "Trait" } }]
      },
      {
        code: 'import { Change, ChangeWithAfter, ChangeWithBefore } from "../Evolution/Change.ts"',
        filename: "packages/traits/util/Evolution.ts",
        errors: [{ messageId: "namespace", data: { name: "Change", count: 3 } }]
      }
    ]
  }
)
