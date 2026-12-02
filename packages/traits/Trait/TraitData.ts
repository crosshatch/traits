import { Schema as S } from "effect"

/**
 * A part of the app's data model that a segment can touch, found from the ORM and migration code without asking a model. Prototype for discussion.
 *
 * - models: the segment names a model or its table, defines a model, or is a migration.
 * - defines: the segment defines a model.
 * - queries: the segment touches a model and reads rows, such as with select( or .filter(.
 * - writes: the segment touches a model and writes rows, such as with .add( or insert(.
 * - migration: the segment is a database migration.
 * - tenant, soft-delete, status: the segment names a column of that kind, such as tenant_id, deleted_at or status.
 * - model:Name: the segment names this model or its table.
 * - column:name: the segment names this column.
 */
export type DataConcept = typeof DataConcept.Type
export const DataConcept = S.String.check(
  S.isPattern(
    /^(?:models|defines|queries|writes|migration|tenant|soft-delete|status|model:[A-Za-z_]\w*|column:[A-Za-z_]\w*)$/u,
    {
      message:
        "Expected models, defines, queries, writes, migration, tenant, soft-delete, status, model:<Name> or column:<name>."
    }
  )
).annotate({
  description:
    "A part of the app's data model that a segment can touch, found from the ORM and migration code without asking a model: models, defines, queries, writes, migration, tenant, soft-delete, status, model:<Name> or column:<name>."
})

/** The parts of the data model a trait is about: one concept, or a list of them of which any one is enough. */
export type TraitData = typeof TraitData.Type
export const TraitData = S.Union([DataConcept, S.NonEmptyArray(DataConcept)]).annotate({
  description:
    "The parts of the data model a trait is about: one concept, or a list of them of which any one is enough."
})
