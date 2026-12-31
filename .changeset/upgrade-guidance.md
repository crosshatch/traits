---
"traits": patch
---

Make setup problems easier to act on, above all when upgrading from 0.6 or
earlier:

- Traits that still use `requirement` or `applicability` are reported together,
  with a pointer to the migration steps in `SETUP.md`, instead of one
  `Expected no excess property` error each.
- A missing or invalid `traits.json` is reported with the path of its JSON
  Schema instead of the whole schema.
- When a provider rejects the credentials, the message says that they can come
  from a `.env` file as well as the environment.

The JSON Schema for `traits.json` now rejects unknown settings, as Traits itself
does, so editors flag a misspelled one. It also describes `models.decision` and
`models.embedding` again. Scores in check reports are rounded to four decimals.
