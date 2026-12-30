---
name: telemetry-redacts-what-can-hold-user-data
path: packages/traits/Telemetry/**/*.ts
subject: Code that decides which details of a failure in Traits leave the machine in telemetry, such as an error's type, code, stack trace or message.
assertion: "Report what the failure says about the code of Traits, its dependencies and Node.js, such as error types, system error codes and stack frames, and remove the parts that can hold a user's information: error messages, paths outside those packages and the directories they are installed in. Do not rebuild a failure from a hand-picked set of values where redacting what Effect already records would do. An error message is removed whole instead of searched for private parts, though a known error code may be taken from it."
purpose: Telemetry should let us fix a failure without asking the user for a stack trace. A message can quote a file, a command's output or a provider's reply, and no pattern finds every such part.
---
