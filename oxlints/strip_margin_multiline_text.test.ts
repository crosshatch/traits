import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { stripMarginMultilineText } from "./strip_margin_multiline_text.ts"

RuleTester.describe = describe
RuleTester.it = it

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "strip-margin-multiline-text",
  stripMarginMultilineText,
  {
    valid: [
      "const text = `one line`",
      "const text = String.stripMargin(`|one line`)",
      "const text = String.stripMargin(`\n|Keep the text concise.\n|\n|  Preserve indentation.\n\n|Explain.\n`)",
      "export const text = String.stripMargin(`\n| Keep the text concise.\n`)",
      "const example = {\n  instructions: String.stripMargin(`\n  | text\n  `)\n}",
      "const run = () =>\n  generate({\n    prompt: {\n      task: String.stripMargin(`\n      |Assess the assertion.\n      |Use only that context.\n      `)\n    }\n  })",
      `const text = String.stripMargin(\`\n|Value: \${format(\n  value\n)}\n\`)`,
      "const query = sql`\n  select 1\n`",
      "const render = (url) => {\n  return String.stripMargin(`\n  |Open the preview.\n  `)\n}",
      "const render = (url) =>\n  String.stripMargin(`\n  |Open the preview.\n  `)",
      "const body = pipe(\n  url,\n  map((url) =>\n    String.stripMargin(`\n    |Open the preview.\n    `)\n  )\n)"
    ],
    invalid: [
      {
        code: "const instructions = `Keep the text concise.\nPreserve important details.`",
        errors: [{ messageId: "missing" }]
      },
      {
        code: "const instructions = String.stripMargin(`\n  | Keep the text concise.\n  `)",
        output: "const instructions = String.stripMargin(`\n| Keep the text concise.\n`)",
        errors: [{ messageId: "align" }]
      },
      {
        code: "const example = {\n  instructions: String.stripMargin(`\n    | text\n|   indented\n`)\n}",
        output: "const example = {\n  instructions: String.stripMargin(`\n  | text\n  |   indented\n  `)\n}",
        errors: [{ messageId: "align" }]
      },
      {
        code: "const render = (url) =>\n  String.stripMargin(`\n|Open the preview.\n`)",
        output: "const render = (url) =>\n  String.stripMargin(`\n  |Open the preview.\n  `)",
        errors: [{ messageId: "align" }]
      },
      {
        code: "const render = (url) => {\n  return String.stripMargin(`\n    |Open the preview.\n    `)\n}",
        output: "const render = (url) => {\n  return String.stripMargin(`\n  |Open the preview.\n  `)\n}",
        errors: [{ messageId: "align" }]
      },
      {
        code: "const instructions = String.stripMargin(`\n|Keep the text concise.\nPreserve important details.\n`)",
        errors: [{ messageId: "marker" }]
      },
      {
        code: "const prompt = verbose ? String.stripMargin(`\n|Explain each step.\n`) : short",
        errors: [{ messageId: "extract" }]
      },
      {
        code: "const prompt = String.trim(String.stripMargin(`\n|Explain each step.\n`))",
        errors: [{ messageId: "extract" }]
      }
    ]
  }
)
