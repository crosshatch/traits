import { Array, Order, pipe, Predicate, Record, type SchemaGetter } from "effect"

const order = Order.mapInput(Order.String, ([key]: readonly [string, unknown]) => key)

export const replacer: SchemaGetter.JsonReplacer = (_, value: unknown) =>
  Predicate.isObject(value) ? pipe(value, Record.toEntries, Array.sort(order), Record.fromEntries) : value
