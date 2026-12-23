---
'yellow-devin': patch
'yellow-cursor': patch
---

`/devin:message`, `/devin:review-prs`, `/cursor:delegate` and
`/cursor:follow-up` pass the message or prompt through a file. Pasted text and review findings no longer go through
shell source, and the send steps no longer read variables from an earlier Bash
call, which were empty. After an uncertain send to Devin the commands ask before
sending again. A Cursor launch is refused
unless its key, options and prompt match the dry run.
