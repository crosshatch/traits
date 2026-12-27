---
name: inline-short-type-aliases
path: "**/*.{ts,tsx}"
content: "^\\s*(export )?type \\w+(<[^>]*>)? = "
subject: Type aliases that only name a short type expression, such as an instantiation of a generic like Result.Result<A, E>, Option.Option<A> or Types.ExtractTag<Union, "Tag">, and that the module itself uses at a few annotation sites.
assertion: Write the type expression inline at each use site instead of declaring an alias for it. Keep an alias when other modules import it, when it names a domain concept or a schema's type (`type X = typeof X.Type`), or when the expression is long enough that repeating it hurts readability.
purpose: Keep signatures readable at a glance, showing which types are meant at the point of use without an extra name to trace.
---

```diff
-export type Split = Result.Result<Range, number>
-export type Splitter = (start: number, end: number) => Generator<Split>
+export type Splitter = (start: number, end: number) => Generator<Result.Result<Range, number>>
```

```diff
-type InputRequired = Types.ExtractTag<AllowanceOutcome, "InputRequired">
-
 export interface OpenPrompt {
   readonly context: PromptContext
-  readonly request: InputRequired
+  readonly request: Types.ExtractTag<AllowanceOutcome, "InputRequired">
 }
```
