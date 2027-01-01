#!/usr/bin/env node
// The workspace runs SQL from source. The published CLI bundles it at build time.
import "reylo/register"

await import("./main.ts")
