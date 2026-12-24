---
name: schema-decoding-defaults-for-configuration
path: "**/*.{ts,tsx,mts,cts}"
content:
  - withDecodingDefault
  - optionalKey[\s\S]*\?\?
  - \?\?[\s\S]*optionalKey
subject: Effect Schema fields for configuration settings that have a default value, and the code that reads them. Exclude required settings, domain data, and keys whose absence is meaningful, such as a time limit that does not apply when omitted.
assertion: Give the field its default at decoding with S.withDecodingDefaultKey(Effect.succeed(value)), and read the decoded field without a fallback expression such as `?? value`. A key whose absence is meaningful stays S.optionalKey with no default.
purpose: Give all consumers consistent defaults while keeping defaulted options omissible.
---
