import { Schema as S } from "effect"

import { Threshold } from "../schema/Threshold.ts"
import { DecisionModel, type TraitsConfig } from "../TraitsConfig/index.ts"
import { digest } from "../util/Digest.ts"

const hash = digest(S.Struct({ decision: DecisionModel, threshold: Threshold }))

export const evaluatorDigest = ({ models, threshold }: TraitsConfig) => hash({ decision: models.decision, threshold })
