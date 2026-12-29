# yellow-browser-test

Autonomous web app testing with agent-browser — auto-discovery, structured
flows, exploratory testing, and bug reporting.

## Install

```
/plugin marketplace add KingInYellows/yellow-plugins
/plugin install yellow-browser-test@yellow-plugins
```

## Prerequisites

- [agent-browser](https://github.com/vercel-labs/agent-browser) CLI installed
  (`npm install -g agent-browser`)
- Chromium-based browser available
- Dev server for your app (auto-detected during setup)

## Commands

| Command                 | Description                                             |
| ----------------------- | ------------------------------------------------------- |
| `/browser-test:setup`   | Install agent-browser and run app discovery             |
| `/browser-test:test`    | Run structured test suite against all discovered routes |
| `/browser-test:explore` | Autonomous exploratory testing                          |
| `/browser-test:report`  | Generate report from most recent test results           |

## Agents

| Agent            | Description                                                       |
| ---------------- | ----------------------------------------------------------------- |
| `app-discoverer` | Reads codebase, detects dev server command, routes, and auth flow |
| `test-runner`    | Executes browser tests using agent-browser                        |
| `test-reporter`  | Writes the report and issue drafts; the command asks and files    |

## Skills

| Skill                    | Description                                       |
| ------------------------ | ------------------------------------------------- |
| `agent-browser-patterns` | Ref workflow, session persistence, error recovery |
| `test-conventions`       | Report format, severity levels, config schema     |

## Interrupted issue filing

An empty `test-reports/issues-filed.lock.guard` directory can belong to a
live recovery attempt even when the filing PID is dead. Wait for **all**
filing and recovery attempts to finish. Prevent new attempts during cleanup.
If you cannot ensure both conditions, leave the guard alone.

If the guard is still present, check that it is an empty directory. Leave
files, links and nonempty directories untouched and investigate. Only then
use `rmdir test-reports/issues-filed.lock.guard` on an abandoned empty guard.
Keep the lock and `issues-filed.json`. Retry from one session only. The
script checks the filing lock owner again before takeover.

## Limitations

- Chromium only (agent-browser uses Chromium)
- Email/password auth only (OAuth, SAML, magic link not supported)
- No visual regression diffing
- CAPTCHA/bot detection will block auth (disable in test environment)

## License

MIT
