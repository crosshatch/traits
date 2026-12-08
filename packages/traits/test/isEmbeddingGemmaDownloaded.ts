import { existsSync } from "node:fs"
import Path from "node:path"

import { env } from "@huggingface/transformers"

import * as EmbeddingGemma from "../Embedding/EmbeddingGemma.ts"

/** Whether EmbeddingGemma's weights are here already. The model is large, so tests that run it are skipped when not. */
export const isEmbeddingGemmaDownloaded =
  env.cacheDir !== null &&
  existsSync(Path.join(env.cacheDir, EmbeddingGemma.model, "onnx", `model_${EmbeddingGemma.dtype}.onnx`))
