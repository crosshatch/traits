import { defineRelations } from "drizzle-orm"

import * as T from "./T.ts"

export const relations = defineRelations(T, (r) => ({
  assessments: {
    by: r.one.models({ from: r.assessments.model, to: r.models.id, optional: false }),
    segments: r.many.segments({ from: r.assessments.id, to: r.segments.assessment })
  }
}))
