import { Array, Order, pipe, Predicate, Record, type Schema as S } from "effect"

const order = Order.mapInput(Order.String, ([key]: [string, S.Json]) => key)

const isJsonObject = (value: S.Json): value is S.JsonObject => Predicate.isObjectKeyword(value) && !Array.isArray(value)

/** JSON's replacer already visits each nested value. */
export const sortKeys = (value: S.Json): S.Json =>
  isJsonObject(value) ? pipe(value, Record.toEntries, Array.sort(order), Record.fromEntries) : value
