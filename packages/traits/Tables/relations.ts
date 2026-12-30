import { defineRelations } from "drizzle-orm"

import * as T from "./T.ts"

export const relations = defineRelations(T, (r) => ({
  comparisons: { by: r.one.models({ from: r.comparisons.model, to: r.models.id, optional: false }) },
  assessments: {
    by: r.one.models({ from: r.assessments.model, to: r.models.id, optional: false }),
    segments: r.many.segments({ from: r.assessments.id, to: r.segments.assessment })
  }
}))
