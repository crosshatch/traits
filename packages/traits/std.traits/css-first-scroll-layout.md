---
name: css-first-scroll-layout
path: "**/*.{css,html,ts,tsx,mts,cts,js,jsx,mjs,cjs}"
content: scroll|IntersectionObserver|sticky
subject: Scroll-dependent UI layout, positioning and visibility.
assertion: Express scroll-dependent layout, such as sticking, docking, showing or hiding an element, with DOM placement, containing blocks and CSS positioning. Script it only to derive state CSS cannot set, such as marking the current section's link with aria-current from scroll position, or pausing a timed autoplay while its region is off screen.
purpose: Keep scroll-dependent presentation reliable through native layout rather than synchronizing JavaScript with scrolling.
---

```diff
-window.addEventListener("scroll", () => header.classList.toggle("fixed", window.scrollY > 100))
+header { position: sticky; top: 0; }
```
