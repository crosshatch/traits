---
name: schema-decoding-defaults-for-configuration
path: "**/*.{ts,tsx,mts,cts}"
subject:
  Effect Schema settings with defaults in files, modules, environment variables
  or caller options, including their types and consumers. Exclude required
  settings, meaningful absence, CLI flags, plain parameters, generic parsers and
  domain data.
assertion:
  Default omitted keys at decoding with
  S.withDecodingDefaultKey(Effect.succeed(value)). S.withDecodingDefault also
  accepts explicit undefined. Expose the schema’s Encoded type to callers, use
  S.decodeEffect for typed encoded input and S.decodeUnknownEffect for unknown
  input. Read resolved fields without fallback expressions.
purpose:
  Give all consumers consistent defaults while keeping defaulted options
  omissible.
---
