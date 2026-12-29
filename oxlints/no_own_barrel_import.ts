import { defineRule, type ESTree } from "vite-plus/lint/plugins"

const OWN_BARREL = /^\.(?:\/(?:index(?:\.[cm]?[jt]sx?)?)?)?$/u

export const noOwnBarrelImport = defineRule({
  meta: {
    type: "problem",
    docs: { description: "Disallow importing from the index barrel of the importing file's own directory." },
    messages: {
      sibling:
        "Import each item from the sibling file that defines it, not from this directory's index barrel. Move an item defined in the barrel into its own module."
    },
    schema: []
  },
  create: (context) => ({
    ImportDeclaration: (node: ESTree.ImportDeclaration) => {
      if (OWN_BARREL.test(node.source.value)) {
        context.report({ node: node.source, messageId: "sibling" })
      }
    }
  })
})
