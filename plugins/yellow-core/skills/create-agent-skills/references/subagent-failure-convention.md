# Subagent Failure Convention (Output-File Pattern)

When an orchestrator spawns a subagent via the Agent tool, the Agent tool's
return value is not always reliable for distinguishing partial success
from complete failure (see
[GitHub Issue #24181](https://github.com/anthropics/claude-code/issues/24181)).
A formal structured-failure payload has been proposed upstream
([Issue #25818](https://github.com/anthropics/claude-code/issues/25818))
but is not yet shipped.

**Community-adopted workaround: the output-file convention.**

## When the convention applies

**The agent must be able to write.** Use a file handoff only when the
spawned agent has `Write` (or `Bash`) in `tools:` and not in
`disallowedTools:`. A read-only agent, such as the yellow-core reviewers, can
never create the file: its review runs, the orchestrator finds no file and
reports it as failed. Do not grant `Write` to get around this. Collect a
read-only agent's final message from its completion notification instead (see
"Read-only agents" below).

Within that limit, use this convention for orchestrators spawning
**prose-emitting** agents whose output is a long artifact, or whose
partial failure cannot be told from the returned text. Success is a
fixed-prefix confirmation line (`SYNTHESIS_WRITTEN:` in the adopter below) plus
a non-empty artifact on disk.

Current adopter:

- `/research:deep` ⇄ `research-conductor` (yellow-research) — a single
  prose-emitting subagent returning a long research synthesis; the
  conductor writes `<run_dir>/synthesis.md` and returns a compact
  confirmation + path, with inline return only when the artifact write
  fails

Skip when every spawned agent returns strict structured JSON validated
against a documented schema, or already returns a compact status line.
Documented exemptions:

- `/flow:work` Phase 3 reviewers — read-only, so they return findings in
  their final message (see "Read-only agents").
- `/review:pr` Step 5 — the canonical compact-return JSON case:
  reviewers emit schema-bound findings through TaskOutput, so adding
  `$RUN_DIR` there would duplicate the return contract.
- `staging-promoter` (yellow-core) — already returns a compact status
  line; same shape as the compact-return exemption.

If an orchestrator mixes compact-return agents with prose emitters, use
this convention only for the prose emitters or split those emitters into
a workflow that can enforce file-backed results.

The convention's scope, in one line: **prose emitters that can write files
use it; read-only agents and compact-return-JSON agents don't.**

## Read-only agents

Ask for all findings in the final message, ending with a fixed marker line
such as `REVIEW_COMPLETE: <number of findings>`. The marker is the
structural signal: a spawn error, a failed or stopped notification, an empty
message, a missing marker, or a count that differs from the findings
received all mean the agent failed. Name each failed
agent in the summary and keep any findings it did return. `/flow:work` Phase
3 steps 3 and 4 are the reference implementation.

## For subagent authors

Tell the subagent, in its system prompt or the spawning prompt, to:

1. Write its full output to the literal path the orchestrator gives it.
2. Return only the confirmation line and a short summary, for example
   `SYNTHESIS_WRITTEN: <path>`.
3. When the write fails, return the full output inline without that prefix.

## For orchestrator authors

`/research:deep` Steps 4 and 5 are the reference implementation.

1. Create a run directory, so that concurrent sessions cannot collide, and
   print its path:

   ```bash
   RUN_DIR=$(mktemp -d -t run-XXXXXXXX 2>/dev/null); printf '%s\n' "$RUN_DIR"
   ```

   Use the OS temp directory. `CLAUDE_PLUGIN_DATA` persists across plugin
   updates, so it is the wrong home for per-run files.

2. Pass the **literal path** to the agent. Shell variables do not survive
   between Bash calls, and an agent cannot inherit one. If the printed path is
   empty, `mktemp` failed: ask for the output inline instead.

3. When the agent returns, accept the artifact only if the return starts with
   the exact prefix and the file at **your** path is not empty. Never read a
   path echoed in the confirmation text. Without the prefix, use the return
   as inline output only if it has the structure you asked for, such as the
   report's headings. An error message, a refusal or a question is not output.
   Report anything else as a failed agent.

4. Remove the run directory on every exit. It can hold source excerpts and
   secrets. Check the shape of the path first, so that a mistyped path is never
   deleted. If you keep the files for debugging, tell the user where they are.

## Why files and not stdout

This applies to agents that can write files.

Parsing a long return is unreliable: the Agent tool may suppress trailing
output, and context truncation can drop the final line. Files are durable and can be read
even if the agent crashes mid-execution.
