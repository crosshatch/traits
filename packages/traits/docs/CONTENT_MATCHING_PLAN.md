# Content matching: plan

A trait's `content` field limits it to text that matches. Today it holds regular
expressions only (`RegexPatterns`, in `util/RegexPatterns.ts`): one pattern, or
a non-empty list of them, matched against a file's contents or a tool call's
parameters serialized as JSON. This plan adds other ways to select content,
starting with GritQL.

None of this is agreed yet.

## Shape

`content` becomes a record from a matcher kind to its patterns. A bare string or
list stays valid and means `regex`, so every trait written today still decodes.

```yaml
content: "TODO" # the same as content: { regex: "TODO" }
```

```yaml
content:
  regex: ["foo", "bar"]
  gritql: "`console.log($x)`"
```

Each key takes one pattern or a non-empty list, like `regex` does today.

The schema is a union of the shorthand and a struct of optional keys, with at
least one key required. Decoding refuses unknown keys, as for the rest of a
trait file, so a mistyped matcher name is reported, not dropped.

## Semantics

- **Within a key**, patterns are alternatives: the text matches when any one
  matches. This is what `matcher` in `util/RegexPatterns.ts` does today.
- **Across keys**, all must match. `regex` and `gritql` together mean the text
  matches some regex and some GritQL pattern.
- **Negation** is not expressible with either rule. If it is needed ("has X but
  not Y"), add explicit combinators (`not`, `any`, `all`) as a later step,
  instead of overloading lists.

## Matchers

| Kind              | Applies to                    | Notes                                                                                                   |
| ----------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------- |
| `regex`           | All text                      | Current behavior. JavaScript syntax, flags `mu`.                                                        |
| `gritql`          | Files in a supported language | Code-shaped patterns with `where` clauses; can embed regex. Multi-language. The most expressive option. |
| `json` (JSONPath) | Tool call parameters          | Select a field such as `$.command` or `$.filePath` instead of matching a regex against serialized JSON. |

Considered and left out for now:

- **ast-grep.** Its `pattern:` form is the most readable of the AST options, its
  YAML rules (`inside`, `has`, `not`, `any`, `all`) are well designed, and
  `@ast-grep/napi` embeds cleanly in Node. It covers much of what GritQL does,
  so add it only if GritQL's runtime turns out to be a poor fit (see below).
- **tree-sitter queries.** Precise but verbose, and tied to each grammar's node
  names. Only worth it as an escape hatch.
- **Semgrep.** Similar in reach to ast-grep, heavier, and Python-based.
- **esquery.** ESTree selectors, so JavaScript and TypeScript only.

The record shape lets any of these be added later without breaking existing
traits.

## Language

AST matchers need to know the language. Infer it from the file's extension, and
allow an optional `language` key to override it:

```yaml
content:
  gritql: "`console.log($x)`"
  language: typescript
```

Whether `language` sits beside the matchers or inside each one is open. Beside
is simpler while GritQL is the only AST matcher.

## Inputs a matcher does not apply to

- A tool call's parameters are JSON, not code. An AST matcher does not apply,
  and `json` does not apply to files.
- A file may fail to parse, or be in a language the engine does not support.

In each case decide whether the trait does not match, or the check fails with an
error. Not matching is the safer default for an inapplicable matcher, since a
trait with `content` may see both files and tool calls. A parse failure in a
file the trait clearly targets is better reported than silently skipped.

## Validation

`RegexPattern` refuses a pattern that does not compile when a trait is decoded.
GritQL patterns compile too, so they can be checked the same way, but only if
the engine is loaded while the schema decodes. Options:

1. Check GritQL patterns at decode time, and accept the engine as a dependency
   of decoding.
2. Check them only for non-blank and length at decode time, and report a pattern
   that does not compile when the trait is first used.

Option 1 matches how regex behaves. Pick it if the engine's load cost is small.

## Digests

Trait digests are taken over a trait's fields as written (see `docs/DESIGN.md`).
To keep existing pins valid and give equivalent traits one digest:

- Encode `content` with only `regex` in the shorthand form, so traits written
  today keep the digest they have.
- Encode `{ regex: "x" }` and `"x"` the same way, so the two spellings do not
  produce different digests.

## Runtime

GritQL's embedding story needs checking before committing to it: whether there
is a maintained WASM or Node binding, its size, and its startup cost. If the
only option is to shell out to the CLI, ast-grep (`@ast-grep/napi`) may be the
better first AST matcher.

The regex `matcher` is not yet used for content matching anywhere in the
package. Whatever does the matching should take the whole `content` value and
return one predicate per input kind, so adding a matcher changes one place.

## Steps

1. Spike GritQL's runtime in Node: binding, size, startup, and pattern
   compilation errors.
2. Add `util/ContentMatchers.ts`: the union of the shorthand and the keyed
   struct, with the canonical encoding above. Point `Trait.content` at it.
3. Add a `matcher` over the whole value that combines the per-kind predicates as
   described under Semantics.
4. Add `gritql`, with language inference and the inapplicable-input rules.
5. Add `json`.
6. Tests: shorthand and keyed forms decode alike and digest alike; existing
   regex traits keep their digests; unknown keys are refused; each
   inapplicable-input case.

## Open questions

- Does GritQL embed well enough, or should ast-grep come first?
- Should `language` sit beside the matchers or inside each one?
- Does a parse failure fail the check or count as no match?
- Are negation combinators needed now?
