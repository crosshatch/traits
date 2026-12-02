---
"traits": patch
---

Add an optional similarity gate before subject questions. With
`models.embedding` set in `traits/config.json` (an `openai`, `openrouter` or
`openai-compatible` embedding model, such as a local Ollama model, and a
`similarity` threshold), each trait's subject and each segment are embedded, and
a subject whose cosine similarity to the segment is below the threshold is found
not to apply without asking the decision model. Such checks have `applies` of
`Dissimilar` with the similarity, and `usage.dissimilar` counts the subject
questions left unasked. Traits without a subject are not affected, and the gate
is off when `models.embedding` is omitted. Embeddings are kept under
`traits/.cache/embeddings`. `--dry` embeds only with a model on this machine,
and otherwise uses embeddings kept from earlier runs. When the embedding model
fails, the subject questions are asked.
