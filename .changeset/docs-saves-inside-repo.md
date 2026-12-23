---
'yellow-docs': patch
---

`/docs:audit` and `/docs:generate` refuse a file target that is a symbolic link,
because it can lead out of the repository. `/docs:refresh` takes a time only as
"2 weeks ago" or a date, and stops when no commit is that old instead of
comparing with the default branch. Saving a draft stages it in a private folder,
checks the staged text against the preview, and stops when `cp` cannot copy the
document's access rights. It also moves a provenance comment that an earlier
release put above TOML front matter.
