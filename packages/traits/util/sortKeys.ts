import { Array, Order, pipe, Predicate, Record } from "effect"

const order = Order.mapInput(Order.String, ([key]: [string, unknown]) => key)

/** JSON's replacer already visits each nested value. */
export const sortKeys = (value: unknown): unknown =>
  Predicate.isObject(value) ? pipe(value, Record.toEntries, Array.sort(order), Record.fromEntries) : value
