# Embedding search (experimental)

Nothing in the package imports this directory. It holds the embedding cache and
the nearest-neighbour search built on it, set aside until a feature needs them.
The embedding model itself is still configured through `models.embedding` and
built by `Embedding/EmbeddingModel.ts`, which nothing provides yet.

| File                        | What it holds                                                                     |
| --------------------------- | --------------------------------------------------------------------------------- |
| `Embeddings.ts`             | `embed`, which reads saved vectors and asks the model for the rest, and `expire`. |
| `Tables/embeddings.ts`      | The `embeddings` table and its `vector` column type.                              |
| `Vector.ts`                 | Vector encoding, normalization and brute-force nearest search.                    |
| `TraitIndex.ts`             | Traits with their embeddings, and the traits nearest some text.                   |
| `candidatePairs.ts`         | Each trait paired with its nearest, as candidates for tension detection.          |
| `test/EmbeddingDatabase.ts` | A database with the `embeddings` table, for the tests.                            |

## Putting it back to use

- Provide `EmbeddingModel.layer` for the configured model beside the decision
  model in `Preflight/check.ts`, requiring its credentials as
  `Preflight/model.ts` does.
- Export `Tables/embeddings.ts` from `Tables/T.ts`. Existing stores then have to
  gain the table.
- Run `Embeddings.expire` when `Local/LocalDatabase.ts` opens the database.
- Keep a model row that only embeddings refer to when
  `Assessment/pruneAssessments.ts` deletes unused models.
- In `Comparison/compare.ts`, take the pairs from `candidatePairs` in place of
  every pair.
- In `Evolution/relate.ts`, compare the feedback only with the traits
  `TraitIndex.nearest` finds for it, in place of every trait.
