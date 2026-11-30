import { Schema as S } from "effect"

export type TraitSourceScope = typeof TraitSourceScope.Type
export const TraitSourceScope = S.Literals(["Chat", "Project", "User", "Org", "External"]).annotate({
  description:
    "Whose traits a source holds, from narrowest to widest: Chat, Project, User, Org, External. When sources hold a trait of the same name, the one with the narrowest scope wins."
})
