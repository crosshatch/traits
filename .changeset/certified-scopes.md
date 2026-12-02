---
"traits": patch
---

Trust generated match patterns only once a person certifies them. A trait's new
`scope` block records whether a tool generated its `match` patterns, the files
the trait is known to apply to, and who certified the patterns, when, and for
which subject, assertion, and patterns. A run leaves files out by patterns a
person wrote or certified for the trait as it is; a change to the subject,
assertion, or patterns undoes the certification. `provisionalScopes` in
`traits/config.json` says what a run does with the rest: `"ignore"`, the
default, checks every file, and `{"audit": 0.02}` leaves out what they leave out
but checks that share of those files anyway and reports any the trait turns out
to apply to. `traits scopes` lists uncertified patterns with the files they let
through and the known files they leave out, and
`traits scopes --certify <trait> --by <name>` certifies them.
