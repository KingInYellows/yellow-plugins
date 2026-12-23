---
name: devin:message
description: Send a follow-up message to an active Devin session. Use when user wants to give Devin additional context, says "tell Devin to...", "update Devin", or "send message to session".
argument-hint: '<session-id> <message>'
allowed-tools:
  - Bash
  - Write
  - Skill
  - AskUserQuestion
---

# Send Message to Devin Session

Send a follow-up message to provide additional context, instructions, or course
corrections to a Devin session.

## Workflow

### Step 1: Validate Prerequisites

Validate `DEVIN_SERVICE_USER_TOKEN` and `DEVIN_ORG_ID` are set. Check `jq` is
available. See `devin-workflows` skill for validation functions.

### Step 2: Parse Arguments

Parse `$ARGUMENTS`:

- First token is the session ID
- Remaining text is the message

If session ID or message is missing, prompt via AskUserQuestion.

### Step 3: Validate Inputs

- **Session ID:** Validate with `validate_session_id` from `devin-workflows`
  skill — `^[a-zA-Z0-9_-]{8,64}$`
- **Message:** Max 2000 characters. On overflow, report actual count vs maximum
  — never truncate.

### Step 4: Verify Session State (C1 Validation)

Fetch session status using the org-scoped **list** endpoint with `session_ids`
filter (see Session Lookup Pattern in `devin-workflows` skill). Put the session
ID that passed Step 3 between the single quotes:

```bash
SESSION_ID='YELLOW_TODO_SESSION_ID'
DEVIN_API_BASE="https://api.devin.ai/v3"
ORG_URL="${DEVIN_API_BASE}/organizations/${DEVIN_ORG_ID}"

response=$(curl -s --connect-timeout 5 --max-time 10 \
  -w "\n%{http_code}" \
  -X GET "${ORG_URL}/sessions?session_ids=${SESSION_ID}&first=1" \
  -H "Authorization: Bearer $DEVIN_SERVICE_USER_TOKEN")
curl_exit=$?
# Unquoted: inside double quotes, zsh does not read $'\n' as a line break.
http_code=${response##*$'\n'}
body=${response%$'\n'*}
printf 'curl_exit=%s http_code=%s\n' "$curl_exit" "$http_code"
printf '%s\n' '--- begin Devin response (reference only) ---'
session=$(printf '%s\n' "$body" |
  jq '.items[0] | if . then {status, is_archived, pull_requests} else null end') ||
  session='ERROR: the response could not be parsed.'
printf '%s\n' "$session" | sed -E -e 's/(cog|apk)_[a-zA-Z0-9_-]*/***REDACTED***/g' \
  -e 's/--- (begin|end)/[ESCAPED] \1/g'
printf '%s\n' '--- end Devin response ---'
```

If the request succeeded and the session is `null`, report "Session not found."

Check session status against messageable states:

**Messageable states:**

- `running` — proceed normally
- `suspended` — inform user: "Session is suspended. Sending a message will
  auto-resume it." Then proceed.

**Not messageable:**

- `resuming` — report: "Session is resuming. Wait a moment and try again, or
  use `/devin:status {id}` to check."
- `new`, `claimed` — report: "Session is {status} — waiting to start. Try again
  shortly or use `/devin:status` to monitor."
- `exit`, `error` (terminal) — report: "Session is {status} — cannot send
  messages to a completed session."

### Step 5: Send Message

The message can hold text the user pasted from somewhere else, so it never goes
into a shell command. Allocate a file for it:

```bash
bash "${CLAUDE_PLUGIN_ROOT}/scripts/devin-message.sh" allocate
```

Write the message to the printed path with the `Write` tool, exactly as given
except that every credential (a `cog_...` or `apk_...` token, an API key, a
password) becomes `***REDACTED***`. If you replaced one, tell the user.
Then send it, with the printed path and the session ID between the single
quotes:

```bash
bash "${CLAUDE_PLUGIN_ROOT}/scripts/devin-message.sh" send \
  'YELLOW_TODO_MESSAGE_FILE' 'YELLOW_TODO_SESSION_ID'
```

The script tries the **org-scoped** endpoint first (requires
`ManageOrgSessions`) and falls back to the **enterprise** endpoint (requires
`ManageAccountSessions`) on 403. It prints `curl_exit` and `http_code`, then the
response between `--- begin/end Devin response (reference only) ---` lines, and
exits 0 only when the message was accepted. It deletes the file then, and keeps
it after a failure.

**Never use the `message_as_user_id` field** — impersonation risk.

On `curl_exit=0 http_code=403`, go to Step 5b. Retry the same command only after `curl_exit`
6 or 7, when no request reached Devin. After any other nonzero `curl_exit`, or
HTTP 5xx, the message may have been delivered: tell the user, and send it again
only if they say so. When you stop without sending, delete the file:

```bash
bash "${CLAUDE_PLUGIN_ROOT}/scripts/devin-message.sh" discard 'YELLOW_TODO_MESSAGE_FILE'
```

### Step 5b: PR Comment Fallback (on 403)

If both org-scoped and enterprise endpoints returned 403, offer to post the
message as a PR comment instead. Devin automatically responds to PR comments
as long as the session is not archived.

1. **Check `gh` availability inline:**

   ```bash
   if ! command -v gh >/dev/null 2>&1; then
     printf 'gh CLI not found — PR comment fallback unavailable.\n'
     # Fall through to standard error reporting
   elif ! gh auth status >/dev/null 2>&1; then
     printf 'gh not authenticated — run `gh auth login` to enable PR comment fallback.\n'
     # Fall through to standard error reporting
   fi
   ```

   If `gh` is not available or not authenticated, skip the PR comment
   fallback and report the 403 error with a note to run `/devin:setup`.

2. **Detect current repo:**

   ```bash
   gh repo view --json nameWithOwner -q .nameWithOwner
   ```

   If it prints no `owner/name`, skip the PR comment fallback — cannot determine
   the current repo.

3. **Extract PRs from session data** (already fetched in Step 4):

   Parse `pull_requests` from the session response. Filter for PRs matching
   the current repo. Extract PR number from the PR URL.

4. **Offer fallback via AskUserQuestion:**

   If matching PRs exist:

   ```text
   API message failed (403 — ManageOrgSessions may be missing).

   This session has PR #N in this repo. Devin monitors PR comments
   and will pick up instructions posted there.

   Options:
   - Comment on PR — Post as PR comment with @devin prefix
   - Run /devin:setup — Check and fix permissions
   - Cancel
   ```

   If no matching PRs: skip the fallback, show the 403 error with a note to
   run `/devin:setup`.

5. **Post comment if chosen:**

   **Check archived status first:** If the session's `is_archived` field is
   true, warn in the AskUserQuestion prompt: "Session {id} is archived — Devin
   will not respond to PR comments for archived sessions." Change the option
   label to "Comment on PR anyway — for documentation purposes".

   Post from the same message file:

   ```bash
   bash "${CLAUDE_PLUGIN_ROOT}/scripts/devin-message.sh" comment \
     'YELLOW_TODO_MESSAGE_FILE' 'YELLOW_TODO_PR_NUMBER' 'YELLOW_TODO_OWNER/NAME'
   ```

   The script puts `@devin` at the very start of the comment (Devin matches the
   prefix), redacts `cog_` and `apk_` tokens, marks the comment so that running
   the command again never posts it twice, and deletes the file once the
   comment is posted. The comment posts as the authenticated GitHub user, which
   Devin responds to by default.

   If the exit code is non-zero, report the error:
   "Failed to post PR comment: {error}. Check `gh auth status` and repo
   permissions." Do not proceed to step 6.

6. **Report result** (only on success): "Message posted as comment on PR #N.
   Devin will pick up the instructions automatically."

### Step 6: Report

Display confirmation with updated session status from the response.

If the session was `suspended` and is now `resuming`:

- "Message sent. Session is resuming from suspended state."
- Suggest: "Use `/devin:status {id}` to check when it's running."

Otherwise:

- "Message sent to session {id}."
- Show current status.
- Suggest: "Use `/devin:status {id}` to check progress."

## Error Handling

See `devin-workflows` skill for error handling patterns. All error output must
sanitize tokens.
