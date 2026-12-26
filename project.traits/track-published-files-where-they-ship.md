---
name: track-published-files-where-they-ship
path:
  - "**/package.json"
  - .gitignore
subject: How a file that ships in a published package, such as its README, gets to the location the package manager packs it from.
assertion: The file is tracked at that location, with symlinks pointing to it from anywhere else it should appear. It is not copied there by a lifecycle script such as prepack and postpack, with an ignore entry for the copy.
purpose: Keep published files direct to find and edit, without scripts and ignore entries that exist only to move them.
---
