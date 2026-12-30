# Model selection for the six plugin commands

Claude Code 2.1.335 ran all six command bodies from `ac1c055be` on their pinned
model in a foreground fork. The caller stayed on Opus. With each shipped command
body, the command used a main-session turn and the next resumed turn also used
the command's pinned model. Output quality and the real main-cache hit share
still need paired live measurements.
[CLAUDE-330](https://linear.app/kinginyellow/issue/CLAUDE-330)

**Update, December 22, 2026.** On Claude Code 2.1.355 the resumed turn after a
direct command went back to Opus for all six commands, the same as after a fork.
Keeping the caller's model is no longer a reason to fork them. A direct command
still takes a main-session turn. This used the isolated probe with print mode
and `--resume`. The interactive session and the marketplace install were not
repeated, and the releases between the two were not tested. The measurements
below are for 2.1.335.

## Clean-install comparison

The probe lives in
[PR #2008](https://github.com/KingInYellows/yellow-plugins/pull/2008). Run these
commands in a clone of this repository with PyYAML available to Python and
**Claude Code 2.1.335** on `PATH`. Older clients resolve the `sonnet` and
`haiku` aliases to earlier models (see the
[model-routing policy](model-routing-policy.md#requirements)), so another CLI
build can produce a different model table from identical source inputs. Check
the CLI version before running the probe, and label runs on any other CLI build
as compatibility checks rather than exact reproductions of this measurement.
These commands verify the CLI version, ensure the pinned probe commit object is
present locally (fetching the commit object directly where supported, falling
back to `main` or `refs/pull/2008/head` if needed, and failing cleanly if
neither yields that commit), and extract the tested probe with its six input
command bodies:

```sh
claude_version=$(claude --version) || exit 1
case " $claude_version " in
  *" 2.1.335 "*|*" v2.1.335 "*) ;;
  *)
    printf 'Expected Claude Code 2.1.335; label "%s" as a compatibility check.\n' \
      "$claude_version" >&2
    exit 1
    ;;
esac
probe_sha="f762c3783c66ed8485b8661649ea2c080b0656c1"
for fetch_ref in "$probe_sha" main refs/pull/2008/head; do
  if git cat-file -e "${probe_sha}^{commit}" 2>/dev/null; then
    break
  fi
  git fetch origin "$fetch_ref" 2>/dev/null || true
done
if ! git cat-file -e "${probe_sha}^{commit}" 2>/dev/null; then
  printf 'Missing pinned probe commit %s; fetch that commit object or supply a verified source archive.\n' \
    "$probe_sha" >&2
  exit 1
fi
probe_root=$(mktemp -d) || exit 1
probe_tar="$probe_root/probe.tar"
git archive "$probe_sha" \
  scripts/eval/frontmatter \
  plugins/yellow-ci/commands plugins/yellow-debt/commands plugins/yellow-semgrep/commands \
  >"$probe_tar" || exit 1
tar -xf "$probe_tar" -C "$probe_root" || exit 1
rm -f "$probe_tar"
python3 "$probe_root/scripts/eval/frontmatter/smoke.py"
```

The
[pinned probe](https://github.com/KingInYellows/yellow-plugins/blob/f762c3783c66ed8485b8661649ea2c080b0656c1/scripts/eval/frontmatter/smoke.py)
installs a disposable marketplace with two profiles containing the six source
commands. The forked copies add `context: fork` and `background: false`. Each
profile receives a warm Opus conversation, the typed command with a marker
argument, then a follow-up on the same session ID. A local endpoint records the
requested model and presence of the command body and argument. It returns
scripted text and never runs the workflow's tools.
[Runtime probe](https://linear.app/kinginyellow/issue/CLAUDE-320)

| Command ID                 | Command model, both profiles | Main turns for command, direct / forked | Follow-up model, direct / forked |
| -------------------------- | ---------------------------- | --------------------------------------: | -------------------------------- |
| `/ci:diagnose`             | Sonnet 5.5                   |                                   1 / 0 | Sonnet / Opus                    |
| `/ci:setup-runner-targets` | Sonnet 5.5                   |                                   1 / 0 | Sonnet / Opus                    |
| `/ci:setup-self-hosted`    | Sonnet 5.5                   |                                   1 / 0 | Sonnet / Opus                    |
| `/ci:status`               | Haiku 5.5                    |                                   1 / 0 | Haiku / Opus                     |
| `/debt:status`             | Haiku 5.5                    |                                   1 / 0 | Haiku / Opus                     |
| `/semgrep:status`          | Haiku 5.5                    |                                   1 / 0 | Haiku / Opus                     |

All twelve probe requests contained the corresponding body and argument. The
probe prefixes each ID with its fixture plugin name, for example
`/direct:ci:status` or `/forked:ci:status`.

## Checking a marketplace install

Use the installed plugin name in print mode. We tried each short form (for
example `/ci:status`) on two clean Claude Code 2.1.335 installs. All 12 requests
exited successfully without expanding the command. Checking only the exit code
would have counted an ordinary text prompt as a successful test. Check
interactive completion separately.

| Installed command tested in print mode | Argument |
| -------------------------------------- | -------- |
| `/yellow-ci:ci:diagnose`               | none     |
| `/yellow-ci:ci:setup-runner-targets`   | none     |
| `/yellow-ci:ci:setup-self-hosted`      | none     |
| `/yellow-ci:ci:status`                 | none     |
| `/yellow-debt:debt:status`             | `--json` |
| `/yellow-semgrep:semgrep:status`       | none     |

On December 13, 2026, a separate loopback test used the
[22-plugin catalog at `c86f64d75`](https://github.com/KingInYellows/yellow-plugins/tree/c86f64d7536e5590f149b6a9b66818c5541e0640).
The test installed yellow-debt first, which also activated yellow-core and
yellow-linear, then yellow-ci and yellow-semgrep. Both unchanged installs
expanded all six qualified commands on their pinned models. All 12 follow-ups
stayed on the command model. A fresh install with only `context: fork` and
`background: false` added to those six definitions expanded all six commands and
resumed on Opus 5.5 every time.

### How the marketplace test differs from the probe

The [isolated probe](../../scripts/eval/frontmatter/smoke.py) was a starting
point. Its command above runs only the synthetic comparison. The separate local
runner used the following changes to the launcher and checks.

1. Replace the six file mounts with a read-only archive of `plugins/` and
   `.claude-plugin/marketplace.json` at the catalog commit. For the fork
   archive, insert the two fields above into only the six frontmatters before
   mounting. Compare the body bytes to the originals. Use a fresh project, home
   and CLI profile per arm, a loopback-only network, the probe's
   `build_claude_env` and no account or managed settings. Provide Node and GNU
   awk alongside the CLI. Leave installed hooks enabled.
2. Replace `install_fixture` with a local marketplace add and user-scope plugin
   installs in the order above. Verify the enabled versions and the installed
   manifest and command bytes against that archive. Run two unchanged builds
   before the fork.
3. Replace the synthetic command turns and marker checks. Use
   `-p --strict-mcp-config --tools Bash,Read` with
   `--max-budget-usd 0.25 --max-turns 1 --effort medium` and
   `--output-format stream-json --verbose`. Keep default permissions and
   discovery. For each row, start with `--model opus` and the prompt
   `Warm up the fixture conversation.` Switch to `--resume` with the returned
   session ID for the qualified command and then `Continue the fixture.` Pass
   the table argument only for debt. Test the short names separately in fresh
   sessions.
4. Reset the server's turn and a POST counter before each CLI invocation.
   Override `Messages._read_request` to increment that counter after the parent
   method reads the body, before `do_POST` looks up a cached reply. Override
   `Messages.reply` to return fixed text. Reject tool calls and require exactly
   one POST and one generated reply per invocation. Identical retries can reuse
   a reply. The second direct install and the fork each recorded 18 POSTs in 18
   invocations. The first direct run and short-name checks counted generated
   replies only, so they cannot rule out retries.
5. Check the full user text block against the installed body after root and
   argument substitution, including empty arguments. Record the actual model,
   effort, tool schemas and history from each request. Check task IDs, main
   turns, hook responses, terminal result and session ID in the stream. No
   workflow tools ran.

### Limits on interpretation

Before grading a live pair, verify the installed command listing, expanded body
with the actual plugin root and arguments, and next model on the same session.
Check these differences too.

- The forked requests had matching Bash and Read schemas but lacked
  `DeferredToolPlaceholder` in all six cases. Require matching tool discovery
  before attributing an effect to the fork.
- The child saw the command body without the warm-up conversation. Check any
  inputs that the direct command takes from earlier turns.
- The debt fork received `--json` through substitution in examples, including
  `--json --json`, without the direct request's `<command-args>` tag. Verify the
  actual invocation and parse its JSON.
- Each fork completed before a separate scripted reply arrived. Check the
  returned answer itself and preserve the setup confirmations. A completed task
  alone proves neither output quality nor consent.

These observations cover command dispatch only. The live output and cache
comparison is still open.

## Live acceptance cases

Keep the model, effort, backend provider, and CLI version fixed, and use
read-only stand-ins for remote services. Run live acceptance pairs on the
first-party Claude backend with no model overrides and record the resolved model
IDs; label runs on Bedrock, Google Cloud's Agent Platform, Microsoft Foundry, or
Claude Platform on AWS as compatibility checks (since those backends resolve
`haiku` and `sonnet` aliases to earlier models). For each baseline and candidate
run, create an isolated working directory plus a fresh Claude profile
(`CLAUDE_CONFIG_DIR`) with disposable `HOME`, `XDG_CONFIG_HOME`,
`XDG_DATA_HOME`, `XDG_CACHE_HOME`, and `CLAUDE_PLUGIN_DATA`, all seeded from
identical fixtures. A disposable working directory isolates only repo-local
overrides such as `.claude/yellow-ci-runner-targets.yaml`; without per-run
profile, XDG, and plugin-data isolation, an approved runner-targets import can
overwrite the operator's global config under `XDG_CONFIG_HOME` or the merged
routing cache under `CLAUDE_PLUGIN_DATA` (with `XDG_DATA_HOME`/`HOME` fallbacks)
and seed the next run with different routing inputs. Register both
unchanged-build results before the production diff. Grade the returned result
and any permitted local effects inside that run's disposable profile and working
directory for these cases:

| Command                   | Normal and boundary cases                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ci:diagnose`             | Explicit run ID and repo reach the diagnosis skill. Sanitized failing logs yield the expected diagnosis. An unavailable run produces the existing error with no retry or edit.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `ci:setup-runner-targets` | Preview an import and decline it, with zero config or cache writes. Seed the cache with a known old target, then approve an import with distinct values into the disposable override (or disposable `XDG_CONFIG_HOME` global config). Require the new merged values and their source in `runner-targets-merged.json` and the new target in `routing-summary.txt` inside that profile's `CLAUDE_PLUGIN_DATA` (or `XDG_DATA_HOME`/`HOME` fallback) cache, so a fork that skips the post-write refresh fails. Reject invalid YAML, and for cancel and invalid YAML require the config and cache to stay byte-identical.                                                                                                                                                                                                                                                                      |
| `ci:setup-self-hosted`    | Use a fixture repo with an online compatible runner whose OS and labels match the job's inferred needs, an unreachable SSH host with a matching SSH mapping for that runner in `.claude/yellow-ci.local.md` (assert the `(SSH failed)` load note, not just the score), and at least one eligible workflow job whose current simple-string `runs-on` selector differs from the expected runner recommendation so `runner-assignment` emits a nonzero recommendation. Verify coverage text, assert the expected recommendation and `AskUserQuestion` prompt before running the interactive cases, verify that a failed handoff leaves workflow files untouched, and test cancel and approve in the invoking command. Cancel leaves the fixture unchanged. Approval makes only the selected `runs-on` edit.                                                                                  |
| `ci:status`               | Compare the recent-run rows and ordering, an empty history, and an unauthenticated `gh` response.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `debt:status`             | Compare normal dashboard totals, parsed `--json` output, and an empty inventory.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `semgrep:status`          | The command calls the Semgrep HTTPS API with `curl` and checks the token first, so put a fixture-only `curl` shim first on `PATH` and use a non-secret fixture token for the positive cases; assert the shim captured every request and no real network call was made. Compare `--severity` and `--repo` routing, triage counts, missing credentials, and rejection of an invalid override.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

Also exercise typed and plain-language routing, the `ci:setup-runner-targets`
import confirmation, and both the cancel and approve workflow-edit confirmations
in `ci:setup-self-hosted` in a real interactive Claude session. The nested
`runner-assignment` agent only recommends changes. For each typed command, start from the same warmed
Opus setup and record the command's actual model, whether it consumed a
main-session turn vs a forked turn, and the model used on the next turn in the
same session; require the candidate to run the command on its pinned model in
the fork and resume the main session on Opus. Capture the dated **Prompt cache
(main)** hit share from `/usage` on the same machine under comparable normal
work before and after. The shared scorecard has no measured weekly usage yet.
The project archive inspected for this run contains no local `/usage` output
establishing this comparison. A synthetic API counter cannot supply it.
[Repository eval gate](../../CONTRIBUTING.md#eval-gate) ·
[Usage snapshot](https://linear.app/kinginyellow/issue/CLAUDE-303)

## Distribution check

The Claude command frontmatter is outside the emitted Codex and Cursor skill
bodies. Codex exposes the CI diagnose, runner-targets setup, and status skills.
The self-hosted setup command, debt status, and Semgrep status have no Codex
counterpart in the current catalog. None of the three plugins targets Cursor.

At this revision, `pnpm validate:generated`, `pnpm validate:codex`, and
`pnpm validate:cursor` passed. The repository's clean-install smoke passed for
yellow-ci and yellow-debt with the pinned Codex CLI 0.157.0, including local
install and app-server discovery. Repeat on the production candidate.
