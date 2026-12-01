---
"traits": patch
---

Prototype for discussion: a trait can name `concerns`, structure facts such as
`test`, `migration`, `python`, `react` or `react-component`, and is then only
checked against segments that have one of them. Facts are found from each file's
path and text without asking a model: its language, the libraries it imports,
the kind of file, and the kinds of code in each segment. A trait with no
`concerns` is checked as before. Reports and `--dry` count the checks left out
this way.
