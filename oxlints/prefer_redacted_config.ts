import * as Array from "effect/Array"
import * as Match from "effect/Match"
import * as Predicate from "effect/Predicate"
import { defineRule, type ESTree } from "vite-plus/lint/plugins"

import {
  collectEffectModuleNames,
  type EffectModuleNames,
  moduleCallName,
  moduleMemberName
} from "./shared/effect_modules.ts"

const secretKey =
  /api[_-]?key|auth[_-]?token|token|secret|password|passwd|private[_-]?key|client[_-]?secret|database[_-]?url|db[_-]?url|connection[_-]?string|dsn/iu

const stringLoaders: ReadonlySet<string> = new Set(["NonEmptyString", "String"])

const literalString = (node: ESTree.Node | undefined): string | undefined =>
  node?.type === "Literal" && Predicate.isString(node.value) ? node.value : undefined

type Field = ESTree.ObjectProperty | ESTree.ObjectMethodProperty

const keyName = (property: Field): string | undefined =>
  property.computed
    ? undefined
    : Match.value(property.key).pipe(
        Match.when({ type: "Identifier" }, (key) => key.name),
        Match.orElse((key) => literalString(key))
      )

const isSecretStringField = (property: Field, names: EffectModuleNames): boolean => {
  const key = keyName(property)
  const schema = moduleMemberName({ node: property.value, names, module: "Schema" })
  return key !== undefined && secretKey.test(key) && schema !== null && stringLoaders.has(schema)
}

function secretSchemaFields(call: ESTree.CallExpression, names: EffectModuleNames): readonly Field[] {
  const struct = call.arguments[0]
  if (struct?.type !== "CallExpression" || moduleCallName({ node: struct, names, module: "Schema" }) !== "Struct") {
    return []
  }
  const fields = struct.arguments[0]
  if (fields?.type !== "ObjectExpression") {
    return []
  }
  return Array.filter(
    fields.properties,
    (property): property is Field => property.type === "Property" && isSecretStringField(property, names)
  )
}

/** Require secret-looking configuration to be loaded redacted. */
export const preferRedactedConfig = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Require Config.Redacted or Schema.Redacted for configuration whose key looks like a secret, such as an API key, token or password."
    },
    messages: {
      plainSecret:
        '`{{key}}` looks like a secret, but `Config.{{loader}}` loads it as plain text that logs and `toString` reveal. Load it with `Config.Redacted("{{key}}")`, or `Config.schema(S.Redacted(S.NonEmptyString), "{{key}}")` to keep the non-empty check.',
      plainSecretField:
        "Field `{{key}}` looks like a secret. Wrap its schema in `S.Redacted(...)` so the loaded value stays out of logs and `toString`."
    }
  },
  create(context) {
    const names = collectEffectModuleNames(context.sourceCode.ast)
    return {
      CallExpression(node) {
        const loader = moduleCallName({ node, names, module: "Config" })
        if (loader === null) {
          return
        }
        const key = literalString(node.arguments[0])
        if (stringLoaders.has(loader) && key !== undefined && secretKey.test(key)) {
          context.report({ node, messageId: "plainSecret", data: { key, loader } })
          return
        }
        if (loader === "schema") {
          for (const field of secretSchemaFields(node, names)) {
            context.report({ node: field, messageId: "plainSecretField", data: { key: keyName(field) ?? "" } })
          }
        }
      }
    }
  }
})
