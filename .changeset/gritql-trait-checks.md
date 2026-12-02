---
"traits": patch
---

Check mechanical traits with GritQL instead of a model. A trait may now carry a
`check`: a GritQL pattern whose every match is a violation. Such a trait is
never put to the model, so it adds no subject or assertion questions. The `grit`
command finds its matches, and each one is reported as violated, with the lines
it spans and, for a pattern that rewrites, the suggested fix. The trait's body
must show at least one example of a violation, as a code block such as
` ```tsx violation `, and may show compliant code, as ` ```tsx compliant `. The
check is only trusted while it matches every violation example and no compliant
one. A check that is not trusted, or that cannot run because `grit` is not
installed, leaves the trait not assessed, never held. What a pattern matched is
remembered under `traits/.cache/gritql` by the pattern and the file's text, so
`grit` only checks what has changed.
