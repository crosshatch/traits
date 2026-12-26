import { Schema as S } from "effect"

/** How one trait relates to another. */
export type Relation = typeof Relation.Type
export const Relation = S.Literals(["duplicate", "contradiction", "overlap", "distinct"])

/** What each relation between two traits means, as the decision model is told. */
export const relationCriteria = {
  duplicate:
    "Both traits impose the same requirement on the same subjects. Removing one loses no requirement or exception.",
  contradiction:
    "A concrete case meets both scopes and must violate one assertion even after applying all exceptions. Different rationales alone never contradict.",
  overlap:
    "Both independently enforce the same obligation in part of their shared scope, leading to duplicate findings or ambiguous guidance. Combining or separating the traits would fix that specific problem.",
  distinct:
    "Both can stay as written. Choose this for disjoint scopes, complementary traits, compatible specializations, shared terminology alone, or insufficient evidence of a concrete tension."
} satisfies Record<Relation, string>
