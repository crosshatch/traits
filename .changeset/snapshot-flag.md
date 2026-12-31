---
"traits": patch
---

`traits check` and `traits baseline` take `--snapshot directory`, which saves
the decisions of the run's database as a `traits.sqlite` in that directory when
the run added or changed any. The directory has to differ from the one that
holds the live database.
