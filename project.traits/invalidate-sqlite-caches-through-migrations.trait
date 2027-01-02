---
name: invalidate-sqlite-caches-through-migrations
path: packages/traits/**/*.{ts,sql}
subject: SQLite caches whose derived values become stale when the algorithm that computes them changes.
assertion: Use a data migration to invalidate affected entries when needed. Avoid a manually incremented cache version in the service or stored rows solely for this purpose. Actual inputs to the computation may still be part of the lookup.
purpose: Traits applies each migration once per checkout database. After an upgrade, unchanged files get fresh boundaries without discarding decisions for segments whose text stayed the same.
---

For example, a literal `Segmenter.cacheVersion` used only to reject stale
offsets belongs out of the lookup. Clear those offsets once with
`DELETE FROM segmentBoundaries` in a migration.
