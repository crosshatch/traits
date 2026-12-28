---
name: css-first-presentation-defaults
content: matchMedia|prefers-color-scheme|color-scheme|data-theme|dataset\.theme
subject: Presentation defaults derived from user or device preferences.
assertion: Derive in CSS any presentation default that CSS can detect from user or device preferences, such as the system color scheme. Use JavaScript only to apply and persist explicit user overrides, such as setting data-theme from a saved choice, and keep any pre-paint override script minimal.
purpose: Render preference-aware presentation before or without JavaScript.
---

```diff
-document.documentElement.dataset.theme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
+:root { color-scheme: light dark; background: light-dark(white, black); }
```
