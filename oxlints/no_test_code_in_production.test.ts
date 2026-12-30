import * as String from "effect/String"
import { RuleTester } from "vite-plus/lint/plugins-dev"
import { describe, it } from "vite-plus/test"

import { noTestCodeInProduction } from "./no_test_code_in_production.ts"

RuleTester.describe = describe
RuleTester.it = it

const source = "/repo/packages/widgets/Widgets/Widgets.ts"
const testExport = (name: string) => ({ messageId: "testExport", data: { name } })
const testExports = String.stripMargin(`
|export const layerTest = Widgets.layer;
|export function makeFakeWidgets() {}
|export class FakeClock {}
|export const WidgetsTestLayer = live;
|const recorder = {};
|export { recorder as WidgetsStub };
|`)

new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } }).run(
  "no-test-code-in-production",
  noTestCodeInProduction,
  {
    valid: [
      { filename: source, code: `export const layer = Widgets.layer;\nexport const hitTest = (x: number) => x > 0;` },
      {
        filename: source,
        code: `export const TestConnection = () => null;\nexport class Widgets { static readonly layer = live; }`
      },
      { filename: source, code: `import { widget } from "./latest/widget.ts";\nimport { helper } from "test-utils";` },
      {
        filename: "/repo/packages/widgets/test/support/layers.ts",
        code: `export const layerTest = Widgets.layer;\nimport { x } from "../../test/x.ts";`
      },
      { filename: "/repo/packages/widgets/test/widgets.test.ts", code: `export const FakeClock = {};` },
      { filename: "/repo/packages/widgets/Widgets/Widgets.test.ts", code: `export const FakeClock = {};` }
    ],
    invalid: [
      {
        filename: source,
        code: `import { fake } from "../test/support/fakes.ts";\nexport * from "./__tests__/helpers.ts";\nconst lazy = import("../tests/lazy.ts");`,
        errors: [
          { messageId: "testImport", data: { source: "../test/support/fakes.ts" } },
          { messageId: "testImport", data: { source: "./__tests__/helpers.ts" } },
          { messageId: "testImport", data: { source: "../tests/lazy.ts" } }
        ]
      },
      {
        filename: source,
        code: testExports,
        errors: [
          testExport("layerTest"),
          testExport("makeFakeWidgets"),
          testExport("FakeClock"),
          testExport("WidgetsTestLayer"),
          testExport("WidgetsStub")
        ]
      },
      {
        filename: source,
        code: `export class Widgets { static readonly layerMock = mock; static layerStub() {} }`,
        errors: [testExport("layerMock"), testExport("layerStub")]
      }
    ]
  }
)
