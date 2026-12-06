# Semgrep CLI and MCP parity

Keep all seven tools in the shipped Claude plugin. A deployment that uses local
code scans and reads existing platform findings can omit the **new supply-chain
scan** tool when starting the server. The measured reduction is 40,676 bytes
per complete tool list (75.2%). The supply-chain tool requires a Pro daemon,
and this host had no Pro engine with which to verify a replacement scan.
[CLAUDE-387](https://linear.app/kinginyellow/issue/CLAUDE-387)

## Measured tool lists

Tested December 6, 2026 on Linux with the plugin wrapper at `ac1c055be` and
Semgrep CLI 1.154.0. Both stdio sessions negotiated the same tool surface
except for the supply-chain scan. The server reported version 1.23.3. These
counts measure the compact JSON tool list and its input schemas. Client token
usage depends on when the client loads schemas.

| Profile | Tools | Instructions (bytes) | Input schemas (bytes) | Tool descriptors (bytes) |
| --- | ---: | ---: | ---: | ---: |
| Shipped wrapper | 7 | 0 | 3,075 | 54,079 |
| `SEMGREP_SCAN_SUPPLY_CHAIN_DISABLED=true` | 6 | 0 | 2,997 | 13,403 |

Run the following from the repository root with Semgrep on `PATH`. Compare
the two independent `tools/list` responses. Semgrep 1.154.0 reads public OAuth
metadata at startup, including for local stdio sessions. Tool discovery needs
network access but does not require an AppSec token.

```sh
env -u SEMGREP_SCAN_SUPPLY_CHAIN_DISABLED \
  python3 scripts/eval/mcp-footprint/probe.py stdio --name semgrep -- \
  bash plugins/yellow-semgrep/scripts/start-semgrep.sh
SEMGREP_SCAN_SUPPLY_CHAIN_DISABLED=true \
  python3 scripts/eval/mcp-footprint/probe.py stdio --name semgrep -- \
  bash plugins/yellow-semgrep/scripts/start-semgrep.sh
```

The second command sets the vendor switch for one process. Unsetting it on the
next start restores the full list. A restricted host should
confirm its installed CLI returns six tools and `/semgrep:setup` still finds
its two required tools, `semgrep_scan` and `semgrep_findings`.

## What each workflow uses

| MCP tool | Plugin dependency and result |
| --- | --- |
| `semgrep_scan` | Explicit-file fallback in `/semgrep:scan`, also declared by fix commands and agents. Both profiles advertise it. The ordinary CLI path accepts an explicit ruleset with metrics off. The no-token MCP fallback rejected its implicit auto-config when metrics were off. |
| `semgrep_findings` | The conventions skill describes the scoped AppSec findings query. Setup checks discovery. Status, scan comparison, and fix workflows also use platform REST data. Authenticated read-only calls succeeded under both profiles. |
| `get_abstract_syntax_tree` | The finding-fixer agent invokes it to inspect code structure. A CLI findings list does not provide an AST. |
| `semgrep_scan_with_custom_rule` | Setup advertises it for callers with a rule and code content. Both MCP profiles matched the explicit-rule CLI finding and passed the negative control below. |
| `semgrep_rule_schema`, `get_supported_languages` | Setup advertises both as discovery tools. The consumer inventory found no command or agent body requiring them during an ordinary remediation. Both remain available in the six-tool profile. |
| `semgrep_scan_supply_chain` | Setup advertises the workspace scanner. No shipped command or agent invoked it directly. The full profile reported that the Pro daemon was required. The reduced profile returned “Unknown tool”. Reading existing SCA findings still worked. |

## Paired checks

- **Code scan.** In a fresh Git repository put `print("yellow fixture")` in
  `matched.py` and `print("other")` in `control.py`. Use a single Python
  rule with ID `yellow-fixture`, severity `INFO`, message `Fixture marker`,
  and the literal pattern `print("yellow fixture")`. Run
  `semgrep scan --config rule.yaml --json --metrics off matched.py control.py`,
  then send the same rule YAML and both files as `{path, content}` entries
  to the custom-rule MCP tool in each profile. All three returned exactly
  one result at `matched.py` line 1, columns 1–24, with the same rule ID
  and severity, zero scan errors, and zero findings on the control.
- **Platform.** The read-only REST query for this repository's fixing queue
  returned HTTP 200 and one row with page size one. With the same repository
  and `ISSUE_TAB_FIXING`, MCP returned a SAST finding at limit one and “No
  findings found” for SCA under both profiles. These bounded samples confirm
  discovery and access. They do not establish complete queue equivalence.
- **Supply chain.** The fixture included `requirements.txt`. The full MCP
  tool rejected the scan before analyzing dependencies. A separate
  `semgrep --pro --version` check confirmed the proprietary engine was absent.
  To reconsider a smaller shipped default, compare new findings and
  reachability on the same lockfile with an entitled engine and the candidate
  CLI route. Retain the full default until that comparison succeeds.
  [Semgrep Supply Chain configuration](https://docs.semgrep.dev/semgrep-supply-chain/set-up-and-configure)
