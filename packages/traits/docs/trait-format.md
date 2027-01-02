---
title: Trait format
description: File syntax, field rules and tooling conventions for .trait files.
section: Reference
order: 4
---

# Trait format

A `.trait` file is Markdown that starts with YAML frontmatter between `---`
lines. The frontmatter holds the definition, and anything after it is the body.
A file that does not start with frontmatter, has a field not listed here, or
breaks a rule below is invalid, and a check stops until it is fixed.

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

Traits finds `.trait` files Git tracks or would track in any directory, adds
those enabled by `traits-lock.json` and skips those covered by `disable`. See
[filters and placement](filters-and-placement.md#where-trait-files-live).

## Tooling conventions

Use this page as the format reference for editors, validators and other tools.

- **Identify files** by the lowercase `.trait` suffix. The glob `**/*.trait`
  includes the repository root. Directory names carry no scope information. Use
  the file's `path` and `content` fields to determine applicability.
- **Read and write UTF-8** without a byte order mark. The first line must be
  exactly `---`. The next line containing only `---` ends the YAML mapping. Both
  LF and CRLF work. Traits trims surrounding whitespace from the body.
- **Highlight as Markdown** with YAML frontmatter. Validate the mapping against
  the [fields above](#fields). The optional body follows the closing delimiter
  and is never a YAML field.
- **Preserve the source** when highlighting or indexing. Automatic reflow can
  change a YAML scalar or a Markdown example. Keep automatic fixes opt-in for
  trait files.

For Git and GitHub, put this rule in the repository's `.gitattributes`:

```gitattributes
*.trait text diff=markdown linguist-language=Markdown
```

Git treats these files as text and uses Markdown headings for diff context.
GitHub Linguist uses Markdown syntax highlighting. Rendered previews depend on
separate support in GitHub Markup. See the
[setup guide](https://traits.sh/SETUP.md#editing-trait-files) for editor
settings.
