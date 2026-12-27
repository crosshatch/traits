---
name: functions-live-with-the-data-they-work-on
path: "**/*.{ts,tsx,mts,cts}"
subject: Functions whose body mostly reads fields of, or calls operations on, one other module's values or service rather than its own module's state or its parameters' plain data. Exclude boundary mappings that translate between two shapes, such as rendering, encoding or wire conversion, pure functions over plain records or schemas, and Effect programs that only orchestrate calls to several services in sequence.
assertion: Move the function into the module that owns that data, as an exported function or service operation there, so callers call it instead of reaching into the data.
purpose: Keep the rules for a piece of data in the module that owns it, so a change to those rules is made in one place instead of in every module that reaches into the data.
---
