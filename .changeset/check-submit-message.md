---
'yellow-core': minor
---

Add a manual check for the branch, approved commit ID and Linear line in a draft
or existing commit. It catches an unexpected link after an explicit `none` and
misplaced resume trailers without changing the checkout. It also refuses
redirected Git object stores, checks shortcut references after malformed or
interrupted links and detects HTML examples that start in prose or span lines. A
closing tag inside a quoted attribute cannot expose an approved line.
