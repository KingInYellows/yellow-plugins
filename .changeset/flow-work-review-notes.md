---
'yellow-core': patch
---

When a `/flow:work` reviewer fails, `/flow:work` now offers to name it and the
concern it left unchecked in the pull request body, along with findings you
chose to ship with. It shows the change and asks first. Code quoted in a finding
is fenced as reference text, and a finding is checked against the file before it
is fixed. The question after four failed reviewers no longer says that nothing
came back when some findings did.

The `create-agent-skills` guide drops the JSON result-file recipe, which nothing
used, and describes the file and confirmation line that `/research:deep` uses.
