---
name: inline-single-use-constants
path: "**/*.{ts,tsx}"
subject: Non-exported constants initialized with a literal value, such as an option array, configuration object, message string, number or regular expression, that are referenced exactly once. Exclude bindings of yielded or computed values such as function calls, constructed objects and functions, exported declarations, constants referenced more than once, and constants whose other references may lie outside the visible code.
assertion: Write a constant that is referenced only once inline at its use site instead of declaring it as a separate named binding.
purpose: Keeping single-use values at their use site means readers don't have to jump to a separate declaration, and the module doesn't gain names that nothing else uses.
---
