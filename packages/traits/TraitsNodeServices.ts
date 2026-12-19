import { Layer } from "effect"

import * as Agent from "./Agent/Agent.ts"
import * as Preflight from "./Preflight/index.ts"

export const layer = Agent.layer.pipe(Layer.provideMerge(Preflight.layer))
