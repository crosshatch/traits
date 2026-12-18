import { Effect, Schema as S, flow, Array, Order, pipe, Predicate, Record, type SchemaGetter } from "effect"

const order = Order.mapInput(Order.String, ([key]: [string, unknown]) => key)

export const replacer: SchemaGetter.JsonReplacer = (_, value: unknown) =>
  Predicate.isObject(value) ? pipe(value, Record.toEntries, Array.sort(order), Record.fromEntries) : value

const make = flow(S.toCodecJson, (schema) => S.fromJsonString(schema, { replacer, space: 2 }))

const encoders = new WeakMap<S.Constraint, (value: unknown) => Effect.Effect<string, S.SchemaError>>()
export const encode = <T extends S.Constraint & { readonly EncodingServices: never }>(
  schema: T
): ((value: T["Type"]) => Effect.Effect<string, S.SchemaError>) =>
  encoders.getOrInsertComputed(schema, () =>
    Effect.fn("JsonString.encode")(S.encodeEffect(make(schema), { onExcessProperty: "error" }))
  )

const decoders = new WeakMap<S.Constraint, (content: string) => Effect.Effect<unknown, S.SchemaError>>()
export const decode = <T extends S.Constraint & { readonly DecodingServices: never }>(
  schema: T
): ((content: string) => Effect.Effect<T["Type"], S.SchemaError>) =>
  decoders.getOrInsertComputed(schema, () =>
    Effect.fn("JsonString.decode")(S.decodeEffect(make(schema), { onExcessProperty: "error" }))
  )

/** Encodes any value as compact JSON, the form in which a request carries it. */
export const stringifyUnknownEffect = S.encodeEffect(S.fromJsonString(S.Unknown))
