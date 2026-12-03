---
"traits": patch
---

Surface more startup problems to the MCP client. A startup check that cannot run
is now reported in the server instructions instead of only being logged. When
the server is started outside a Git repository, the connection stays alive: the
instructions begin with the diagnostic, and `check_traits` and `derive_trait`
return it.

Agents are told to show the user the diagnostics from every Traits failure and
startup notice, even during work unrelated to traits, and to keep offering
repair of unreadable stored traits until it is done or declined. Wherever a
restart is needed, the instructions now tell agents to ask the user to restart
the Traits MCP server instead of terminating the process themselves.
