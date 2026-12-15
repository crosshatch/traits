---
"traits": patch
---

Retry decision model requests that hit a provider's rate limit instead of
failing the whole check or derivation. Retries wait as long as the provider
asks, up to one minute each, and stop after five.
