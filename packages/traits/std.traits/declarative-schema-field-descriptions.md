---
name: declarative-schema-field-descriptions
path: "**/*.{ts,tsx,mts,cts}"
content: "description\\s*:"
subject:
  Description annotations on schema fields and schemas, such as Effect Schema
  .annotate({ description }) or .annotateKey({ description }), and the JSON
  Schema descriptions generated from them.
assertion:
  'A schema description says what the value represents: its meaning, contents,
  constraints and scope. It does not start with an imperative addressed to the
  caller, such as "Describe ...", "Provide ..." or "Do not ...", and it does not
  mix in instructions for clients about how to produce the value. Requirements
  on the value are written as properties of the value. For example, write
  "Excludes secrets" instead of "Omit secrets".'
purpose:
  Keep schema descriptions as accurate documentation of the data, readable by
  editors, models and other consumers of the generated JSON Schema, instead of
  turning them into prompts that are mixed up with the definition of the value.
---

```diff
-description: "Describe the suggested practice."
+description: "A summary of the suggested practice."
```
