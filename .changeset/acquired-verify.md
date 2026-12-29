---
"traits": patch
---

`traits acquired verify` checks, before a commit, that rulings staged in
`traits-lock.json` are on traits a fresh clone would get. When the staged
rulings on a submodule's traits differ from the last commit's, it fails if that
submodule has uncommitted changes, has a commit checked out that is not staged,
or has one that is on none of its remote branches, and it names the command to
run. It reads only local Git state, so it suits a pre-commit hook. It exits with
`3` when it fails.
