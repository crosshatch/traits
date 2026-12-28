---
title: Trait format
description: The exact rules for a trait file and each of its fields.
section: Reference
order: 4
---

# Trait format

A trait file is Markdown that starts with YAML frontmatter between `---` lines.
The frontmatter holds the definition, and anything after it is the body. A file
that does not start with frontmatter, has a field not listed here, or breaks a
rule below is invalid, and a check stops until it is fixed.

```markdown
---
name: direct-callbacks
path: "**/*.ts"
content: "=>"
subject: Callbacks passed to functions.
assertion: Pass compatible functions directly.
purpose: Expose callback behavior without redundant wrappers.
---

Optional body, such as an example diff.
```

## Fields

| Field       | Type                    | Rules                                                                                                                       |
| ----------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `name`      | string                  | Required. Kebab case: lowercase letters and digits in hyphen-separated parts, starting with a letter, up to 200 characters. |
| `purpose`   | string                  | Required. Not blank, up to 2,000 characters.                                                                                |
| `subject`   | string                  | Not blank, up to 500 characters.                                                                                            |
| `assertion` | string                  | Not blank, up to 4,000 characters. Without it, the trait only guides.                                                       |
| `path`      | glob or non-empty list  | Each glob not blank, up to 500 characters.                                                                                  |
| `content`   | regex or non-empty list | Each expression not blank, up to 500 characters, and valid.                                                                 |
| `prelude`   | string                  | Not blank.                                                                                                                  |
| body        | Markdown                | Up to 1,000,000 characters. Leave it empty for none.                                                                        |

A name needs no `trait-` prefix. Traits in different files can share a name; the
file's path identifies a trait.

## Globs

`path` globs are matched against `/`-separated paths relative to the repository
root. A file matches when it matches any one of them.

| Syntax  | Matches                         |
| ------- | ------------------------------- |
| `*`     | Any characters within one name  |
| `?`     | One character                   |
| `[abc]` | One character of a set          |
| `**`    | Any number of whole directories |
| `{a,b}` | Either alternative              |
| `dir/`  | Everything under that directory |

Names starting with `.` are matched like any other, and malformed syntax matches
literally. There is no negation.

## Regular expressions

`content` expressions use JavaScript syntax in Unicode mode and match anywhere
in a file's text. A file matches when any one of them does. They are
case-sensitive, `^` and `$` match at the start and end of each line, and `.`
does not match line breaks, while `[\s\S]` matches any character. In YAML, quote
an expression and double its backslashes inside double quotes, or use single
quotes:

```yaml
content: '\bEffect\.gen\b'
```

## Where trait files are found

Markdown directly inside a directory whose name ends in `traits`, and files
named `*.trait.md` anywhere, among the files Git tracks or would track, plus any
that `inheritance` in `traits.json` enables and minus any that `disable` turns
off. See
[filters and placement](filters-and-placement.md#where-trait-files-live).
