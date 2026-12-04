---
'gt-workflow': patch
'yellow-agy': patch
'yellow-browser-test': patch
'yellow-ci': patch
'yellow-claudemod': patch
'yellow-codex': patch
'yellow-composio': patch
'yellow-core': patch
'yellow-council': patch
'yellow-debt': patch
'yellow-devin': patch
'yellow-goal': patch
'yellow-jules': patch
'yellow-linear': patch
'yellow-research': patch
'yellow-review': patch
'yellow-ruvector': patch
'yellow-semgrep': patch
---

Commands and skills no longer lose shell positional parameters when invoked with
arguments. Claude Code replaces bare `$0`-`$9` in command and skill text with
the arguments, so shell fences now use `${1}` and awk programs use `$(1)`
(CLAUDE-418).
