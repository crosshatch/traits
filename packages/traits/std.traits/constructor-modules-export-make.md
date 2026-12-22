---
name: constructor-modules-export-make
path: "**/*.{ts,tsx,mts,cts}"
subject: Dedicated factory modules whose primary responsibility is constructing one kind of value.
assertion: Name the module after the value in PascalCase and export its constructor as make. Use a namespace import so the call reads Thing.make(options).
purpose: Make the kind of value being constructed visible at the call site and keep factory naming consistent.
---
