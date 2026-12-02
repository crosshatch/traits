import { Effect, FileSystem, Layer, Path } from "effect"
import { KeyValueStore } from "effect/persistence"

import * as SimilarityGate from "../TraitRun/SimilarityGate.ts"
import { ensureIgnored } from "./LocalDecisionCache.ts"
import { LocalPaths } from "./LocalPaths.ts"
import * as ModelConfiguration from "./TraitsConfig/ModelConfiguration.ts"

type Embedding = NonNullable<ModelConfiguration.ModelConfiguration["embedding"]>

/** Where a model's embeddings are kept under traits/.cache: in a directory of its own, since one model's embedding says nothing about another's. The directory is made if it is not there, and the cache ignores itself in Git. Where it cannot be made, a warning says so, and embeddings are kept in memory for the run. */
const store = (embedding: Embedding) =>
  Layer.unwrap(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const paths = yield* LocalPaths
      // A model's ID may hold slashes, which a directory's name cannot.
      const directory = path.join(
        paths.cache,
        "embeddings",
        encodeURIComponent(`${embedding.provider}/${embedding.model}`)
      )
      yield* fs.makeDirectory(directory, { recursive: true })
      yield* ensureIgnored
      return KeyValueStore.layerFileSystem(directory)
    }).pipe(
      Effect.tapError((error) =>
        Effect.logWarning(`Embeddings cannot be kept, so they are made again next time: ${error.message}`)
      ),
      Effect.orElseSucceed(() => KeyValueStore.layerMemory)
    )
  )

/** The similarity gate for the configured embedding model, with its embeddings kept under traits/.cache. For a dry run, a model on this machine embeds as it would in the run, since that costs nothing; any other model is not asked, and only the embeddings kept from earlier runs are used. */
export const layer = ({ dry, embedding }: { readonly embedding: Embedding; readonly dry: boolean }) =>
  dry && !ModelConfiguration.isLocal(embedding)
    ? SimilarityGate.layerKept(embedding.similarity).pipe(Layer.provide(store(embedding)))
    : SimilarityGate.layer(embedding.similarity).pipe(
        Layer.provide([store(embedding), ModelConfiguration.layerEmbedding(embedding)])
      )
