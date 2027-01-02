import { assert, describe, it } from "@effect/vitest"
import * as Array from "effect/Array"

import * as FileTree from "../util/FileTree.ts"

describe("file tree rendering", () => {
  it("sorts paths and collapses single-child directories", () => {
    const tree = Array.join(
      ["├── node_modules/dep/traits/", "│   └── z.trait", "├── src/", "│   └── y.md", "└── traits/", "    └── x.trait"],
      "\n"
    )
    assert.strictEqual(FileTree.render(["traits/x.trait", "src/y.md", "node_modules/dep/traits/z.trait"]), tree)
  })

  it("renders empty sections and counts files under a heading", () => {
    assert.strictEqual(FileTree.renderSection("Traits", []), "Traits (0)")
    assert.strictEqual(
      FileTree.renderSection("Files", ["a.ts", "src/b.ts"]),
      "Files (2)\n├── src/\n│   └── b.ts\n└── a.ts"
    )
  })
})
