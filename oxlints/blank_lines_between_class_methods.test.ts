import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { blankLinesBetweenClassMethods } from "./blank_lines_between_class_methods.ts"

RuleTester.describe = describe
RuleTester.it = it

const error = { messageId: "missingBlankLine" }

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "blank-lines-between-class-methods",
  blankLinesBetweenClassMethods,
  {
    valid: [
      "class A {\n  get a() {\n    return 1\n  }\n\n  b() {}\n}",
      "class A {\n  a() {}\n\n  // Explains b.\n  b() {}\n}",
      "class A {\n  a() {}\n  // Explains b.\n\n  b() {}\n}",
      "class A {\n  readonly a = 1\n  readonly b = 2\n  c() {}\n}",
      "class A {\n  a(value: string): void\n  a(value: number): void\n  a(value: unknown) {}\n}",
      "abstract class A {\n  abstract a(): void\n  abstract b(): void\n}"
    ],
    invalid: [
      {
        code: "class A {\n  get a() {\n    return 1\n  }\n  get b() {\n    return 2\n  }\n}",
        output: "class A {\n  get a() {\n    return 1\n  }\n\n  get b() {\n    return 2\n  }\n}",
        errors: [error]
      },
      {
        code: "class A {\n  constructor() {}\n  static a() {}\n  set b(value: number) {}\n}",
        output: "class A {\n  constructor() {}\n\n  static a() {}\n\n  set b(value: number) {}\n}",
        errors: [error, error]
      },
      {
        code: "class A {\n  a() {}\n  // Explains b.\n  b() {}\n}",
        output: "class A {\n  a() {}\n\n  // Explains b.\n  b() {}\n}",
        errors: [error]
      }
    ]
  }
)
