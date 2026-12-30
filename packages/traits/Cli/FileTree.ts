import * as Array from "effect/Array"
import { pipe } from "effect/Function"
import * as Order from "effect/Order"
import * as String from "effect/String"

type Tree = Map<string, Tree>

const order = Order.combine(
  Order.mapInput(Order.Boolean, ([, children]: readonly [string, Tree]) => children.size === 0),
  Order.mapInput(String.Order, ([name]: readonly [string, Tree]) => name)
)

const lines = (tree: Tree, indent: string): Array<string> => {
  const entries = Array.sort(tree, order)
  return Array.flatMap(entries, ([name, children], index) => {
    const last = index === entries.length - 1
    let label = name
    let node = children
    while (node.size === 1) {
      const [[only, below] = ["", node]] = node
      if (below.size === 0) {
        break
      }
      label = `${label}/${only}`
      node = below
    }
    return [
      `${indent}${last ? "└── " : "├── "}${label}${node.size === 0 ? "" : "/"}`,
      ...lines(node, `${indent}${last ? "    " : "│   "}`)
    ]
  })
}

/** Draws /-separated file paths as a tree, directories before files, with a directory that holds only another directory written on one line with it. */
export const render = (paths: Iterable<string>) => {
  const root: Tree = new Map()
  for (const path of paths) {
    let node = root
    for (const name of pipe(path, String.split("/"))) {
      node = node.getOrInsertComputed(name, () => new Map())
    }
  }
  return Array.join(lines(root, ""), "\n")
}

/** Draws the paths as a tree under a heading that gives the title and how many paths there are. */
export const renderSection = (title: string, paths: ReadonlyArray<string>) =>
  `${title} (${paths.length})${Array.isReadonlyArrayNonEmpty(paths) ? `\n${render(paths)}` : ""}`
