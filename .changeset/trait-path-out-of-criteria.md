---
"traits": patch
---

Stop the path of a trait file from counting toward what a check judges by.
Moving or renaming a trait no longer makes Traits decide its files again, and
the decision model is no longer told where the trait file is. Because saved
decisions were keyed with the path, the first check after upgrading decides
every file again.
