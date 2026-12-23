---
name: browser-test:explore
description: "Run autonomous exploratory browser testing. Use when user says \"explore the app\", \"find bugs\", \"test everything\", \"autonomous testing\", or wants the agent to freely navigate and discover issues without predefined test flows."
argument-hint: '[starting-route]'
allowed-tools:
  - Bash
  - Read
  - Write
  - AskUserQuestion
  - Agent
  - Glob
  - Grep
---

# Autonomous Exploratory Testing

Let the agent freely explore the app, click interactive elements, try edge
cases, and discover bugs.

## Workflow

### Step 1: Check Prerequisites

Same as `/browser-test:test` — verify agent-browser installed and config exists.

If not found: "Run `/browser-test:setup` first."

### Step 2: Read Config and Manage Dev Server

Read `.claude/yellow-browser-test.local.md`.

Validate config after reading:

```bash
if [ ! -f .claude/yellow-browser-test.local.md ]; then
  printf '[browser-test] Error: Config not found.\n' >&2
  printf '[browser-test] Run /browser-test:setup to discover app configuration.\n' >&2
  exit 1
fi

# Check YAML is parseable and required fields exist
if ! grep -q 'devServer:' .claude/yellow-browser-test.local.md || \
   ! grep -q 'baseURL:' .claude/yellow-browser-test.local.md || \
   ! grep -q 'command:' .claude/yellow-browser-test.local.md; then
  printf '[browser-test] Error: Config malformed.\n' >&2
  printf '[browser-test] Re-run /browser-test:setup to regenerate.\n' >&2
  exit 1
fi
```

Then take the run lock. Two runs at once would share the dev server and overwrite each
other's results:

```bash
bash "${CLAUDE_PLUGIN_ROOT}/lib/browser-test-run.sh" take
```

`run: <id>` is this run's lock. On `busy:`, nothing was started. Ask with
AskUserQuestion: "Another browser test has been running here since {since}. Is it still
running?" [Yes, stop here] [No, it was left behind]. Only on the second answer run
`take '<busy id>'`. On anything else, or without AskUserQuestion, stop and change
nothing. On every exit from here on, also a failed one, go through Step 7, which
releases the lock.

Check if the server is already running, start it if not, and poll for
readiness (uses `BASE_URL`, `DEV_SERVER_CMD`, `READY_TIMEOUT`, `READY_PATH` — extract
these from the config file parsed earlier in this step before running the
block; fail fast with an error if any of them is empty):

```bash
HTTP_CODE=$(curl -s --max-time 5 -o /dev/null -w "%{http_code}" "$BASE_URL" 2>/dev/null)
if [ "${HTTP_CODE:-0}" -ge 200 ] && [ "${HTTP_CODE:-0}" -lt 400 ]; then
  printf '[browser-test] Using existing dev server at %s\n' "$BASE_URL" >&2
  # Do NOT stop a pre-existing server when exploration finishes. Remove any
  # leftover PID file from an earlier run so cleanup cannot kill an unrelated
  # process.
  rm -f .claude/browser-test-server.pid
else
  # Intentionally unquoted: config command strings need word-splitting
  $DEV_SERVER_CMD > .claude/browser-test-server.log 2>&1 &
  SERVER_PID=$!
  echo "$SERVER_PID" > .claude/browser-test-server.pid
  sleep 1
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    printf '[browser-test] Error: Dev server exited immediately.\n' >&2
    tail -20 .claude/browser-test-server.log >&2
    exit 1
  fi
  READY_TIMEOUT="${READY_TIMEOUT:-60}"
  MAX_ATTEMPTS=$(( (READY_TIMEOUT + 1) / 2 ))
  [ "$MAX_ATTEMPTS" -lt 1 ] && MAX_ATTEMPTS=1
  ATTEMPT=0
  READY=0
  LAST_CURL_ERROR=""
  while [ "$ATTEMPT" -lt "$MAX_ATTEMPTS" ]; do
    ATTEMPT=$((ATTEMPT + 1))
    printf '[browser-test] Waiting for dev server (%d/%d)...\n' "$ATTEMPT" "$MAX_ATTEMPTS" >&2
    CURL_ERR=$(mktemp)
    if curl -s --max-time 5 -o /dev/null "$BASE_URL$READY_PATH" 2>|"$CURL_ERR"; then
      rm -f "$CURL_ERR"; READY=1; break
    fi
    LAST_CURL_ERROR=$(cat "$CURL_ERR"); rm -f "$CURL_ERR"
    [ "$ATTEMPT" -lt "$MAX_ATTEMPTS" ] && sleep 2
  done
  if [ "$READY" -ne 1 ]; then
    printf '[browser-test] Error: Server timeout after %d seconds.\n' "$READY_TIMEOUT" >&2
    [ -n "$LAST_CURL_ERROR" ] && printf '[browser-test] Last curl error: %s\n' "$LAST_CURL_ERROR" >&2
    tail -20 .claude/browser-test-server.log >&2
    exit 1
  fi
fi
```

### Step 3: Determine Starting Point

The starting route is the command's argument, `$ARGUMENTS`. Read it yourself and never
put the argument text in a shell command: Claude Code would paste it in unescaped. If
there is one, it must match `^/[a-zA-Z0-9/_-]*$`. Otherwise print this and stop:

```text
[browser-test] Error: Invalid route filter format.
[browser-test] Use: /path/to/route (alphanumeric, /, -, _ only)
```

Use validated argument as the exploration starting point.

If no argument: start from the first authenticated route in config (usually
`/dashboard` or `/`).

### Step 4: Prepare Output

```bash
mkdir -p test-reports/screenshots

# Cleanup old screenshots (older than 7 days)
find test-reports/screenshots -name '*.png' -mtime +7 -delete 2>/dev/null || true
```

### Step 5: Run Exploration

Ask user for confirmation before spawning test-runner:

```
AskUserQuestion: "About to explore app starting from {starting_route} at {baseURL}. Proceed?"
```

If user confirms, set the results of an earlier run aside, so that they can't stand
in for this one:

```bash
[ ! -L test-reports ] || { echo 'test-reports is a symlink' >&2; exit 1; }
if [ -e test-reports/results.json ] || [ -L test-reports/results.json ]; then
  mv -f test-reports/results.json test-reports/results.previous.json
fi
```

If this fails, report the error and go to Step 7. Otherwise spawn the `test-runner` agent in exploratory mode:

```
Agent(subagent_type="yellow-browser-test:testing:test-runner"): "Run exploratory browser tests. Config at .claude/yellow-browser-test.local.md. Write results to test-reports/results.json. Test mode: exploratory. Starting route: {starting_route}."
```

The agent will:

- Authenticate if needed
- Navigate to the starting page
- Click every interactive element (breadth-first, max 3 levels)
- Skip destructive actions (delete, remove, destroy, etc.)
- Try edge cases on forms
- Capture console errors and screenshots
- Stop after 10 minutes or when all reachable elements are explored

A message that the agent was launched is not a result: end the turn with "Waiting for
the test run." and go on when its completion arrives. Then check for new results:

```bash
[ -f test-reports/results.json ] && [ ! -L test-reports/results.json ]
```

If the agent failed or there are no new results, say so, skip Step 6 and go to Step
7. Create no report and offer no issues from an earlier run. When a failed run left
some results, say that `/browser-test:report` can still show them.

### Step 6: Generate Report and Offer Issues

Read `${CLAUDE_PLUGIN_ROOT}/references/report-and-issues.md` and follow it, with
`${CLAUDE_PLUGIN_ROOT}` as `<plugin-root>`. Go on to Step 7 whatever its outcome.

### Step 7: Cleanup

If this command started the dev server, stop it via PID file:

```bash
if [ -f .claude/browser-test-server.pid ]; then
  PID=$(cat .claude/browser-test-server.pid)
  if printf '%s' "$PID" | grep -qE '^[0-9]+$' && kill -0 "$PID" 2>/dev/null; then
    # Verify this PID is actually a node/npm process before killing
    PROC_CMD=$(command ps -p "$PID" -o comm= 2>/dev/null || true)
    case "$PROC_CMD" in
      node|npm|npx|sh|bash)
        # Kill child processes first (e.g., node spawned by npm run dev)
        pkill -P "$PID" 2>/dev/null || true
        kill "$PID" || printf '[browser-test] Warning: Failed to stop server\n' >&2
        ;;
      *)
        printf '[browser-test] Warning: PID %s is not a dev server process (%s), skipping kill\n' "$PID" "$PROC_CMD" >&2
        ;;
    esac
  fi
  rm -f .claude/browser-test-server.pid
fi
```

Then release the lock with the ID from `run:`:

```bash
bash "${CLAUDE_PLUGIN_ROOT}/lib/browser-test-run.sh" release '<id>'
```

Display inline summary.

## Error Handling

| Error                    | Action                                                                                 |
| ------------------------ | -------------------------------------------------------------------------------------- |
| agent-browser not found  | "Run `/browser-test:setup` to install agent-browser"                                   |
| Config not found         | "Run `/browser-test:setup` to discover app configuration"                              |
| Dev server not reachable | "Server not responding at {baseURL}. Start it manually or check config"                |
| Auth fails (CAPTCHA)     | "CAPTCHA detected. Disable bot protection in test environment"                         |
| Starting route not found | "Route {route} returned 404. Check the URL or run `/browser-test:setup` to rediscover" |
| Exploration timeout      | Report partial results — findings up to timeout are still valuable                     |
