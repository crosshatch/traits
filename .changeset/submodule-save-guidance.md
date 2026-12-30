---
"traits": patch
---

After saving a trait in a submodule, your agent now tells you that the change
still has to be committed and pushed there, and the submodule staged in your
project. A proposal that would save a trait in a directory Git ignores, such as
`node_modules`, is now refused before you are asked, not after you approve it.
