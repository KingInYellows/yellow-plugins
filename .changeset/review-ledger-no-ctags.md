---
'yellow-review': patch
---

Let a reviewer lower the severity of an unscoped finding on a machine without
Universal Ctags, which includes one with only BSD or Exuberant Ctags. Such a
finding kept its old severity there and could block a pull request until someone
dismissed it.
