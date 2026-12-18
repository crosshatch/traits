import { assert, describe, it } from "@effect/vitest"
import { Array } from "effect"

import * as FileTree from "../Cli/FileTree.ts"

describe("file tree rendering", () => {
  it("sorts paths and collapses single-child directories", () => {
    const tree = Array.join(
      ["├── node_modules/dep/traits/", "│   └── z.md", "├── src/", "│   └── y.trait.md", "└── traits/", "    └── x.md"],
      "\n"
    )
    assert.strictEqual(FileTree.render(["traits/x.md", "src/y.trait.md", "node_modules/dep/traits/z.md"]), tree)
  })

  it("renders empty sections and counts files under a heading", () => {
    assert.strictEqual(FileTree.renderSection("Traits", []), "Traits (0)")
    assert.strictEqual(
      FileTree.renderSection("Files", ["a.ts", "src/b.ts"]),
      "Files (2)\n├── src/\n│   └── b.ts\n└── a.ts"
    )
  })
})
