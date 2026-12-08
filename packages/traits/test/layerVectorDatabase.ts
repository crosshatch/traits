import Os from "node:os"
import Path from "node:path"

import { NodeFileSystem } from "@effect/platform-node"
import { Effect, FileSystem, Layer } from "effect"

import * as VectorDatabase from "../VectorStore/VectorDatabase.ts"

/** A vector database in a temporary directory, which is removed when the layer's scope closes. */
export const layerVectorDatabase = Layer.unwrap(
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const directory = yield* fs.makeTempDirectoryScoped({ directory: Os.tmpdir() })
    return VectorDatabase.layer(Path.join(directory, "vectors"))
  })
).pipe(Layer.provide(NodeFileSystem.layer))
