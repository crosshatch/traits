---
"traits": patch
---

`traits run` no longer checks files that Git marks as generated with
`linguist-generated` in `.gitattributes`, such as an OpenAPI client. The run
asks Git about all files in one call. The report lists these files under
`generated`, and the summary and `--dry` say how many files were skipped as
generated.
