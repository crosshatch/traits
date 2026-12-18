import { Layer } from "effect"

import * as Agent from "./Agent/Agent.ts"
import * as Input from "./Input/index.ts"
import * as Preflight from "./Preflight/index.ts"
import * as Trait from "./Trait/index.ts"

export const layer = Layer.mergeAll(Agent.layer, Trait.layerFromFs, Input.layerFromFs).pipe(
  Layer.provideMerge(Preflight.layer)
)
