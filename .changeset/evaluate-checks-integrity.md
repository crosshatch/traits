---
"traits": patch
---

`evaluate` checks the integrity of the traits before asking the model anything,
and `precommit` is removed. Every trait file must decode under its own name, a
retired trait's name stays reserved, lineages may name only traits that will
exist once merged, and, with `--base`, a trait revised since the base must say
why. It exits with 3 when they do not.

Traits can be kept anywhere in the workspace: the `.md` files directly in any
directory named `traits` or ending in `.traits`, such as `pkg/api.traits/`, with
retired traits in a `retired/` directory within it. Each such directory is its
own collection, whose names need only be unique within it and whose lineages
name traits within it. Only files Git tracks or would track are found.

The workspace is found from any subdirectory, at the root of the repository or
worktree containing it. `--dotenv` is looked for from the current directory,
then the workspace root, then the main worktree, and a file it names must be
found.
