import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { preferRedactedConfig } from "./prefer_redacted_config.ts"

RuleTester.describe = describe
RuleTester.it = it

const imports = 'import { Config, Schema as S } from "effect";'

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "prefer-redacted-config",
  preferRedactedConfig,
  {
    valid: [
      `${imports} Config.String("PATH");`,
      `${imports} Config.Redacted("OPENAI_API_KEY");`,
      `${imports} Config.schema(S.Redacted(S.NonEmptyString), "AUTH_TOKEN");`,
      `${imports} Config.schema(S.Struct({ host: S.String, password: S.Redacted(S.String) }), "DB");`,
      'Config.String("API_KEY");'
    ],
    invalid: [
      {
        code: `${imports} Config.String("OPENAI_API_KEY");`,
        errors: [{ messageId: "plainSecret", data: { key: "OPENAI_API_KEY", loader: "String" } }]
      },
      {
        code: `${imports} Config.NonEmptyString("GITHUB_TOKEN");`,
        errors: [{ messageId: "plainSecret", data: { key: "GITHUB_TOKEN", loader: "NonEmptyString" } }]
      },
      {
        code: `${imports} Config.schema(S.Struct({ host: S.String, password: S.String }), "DB");`,
        errors: [{ messageId: "plainSecretField", data: { key: "password" } }]
      }
    ]
  }
)
