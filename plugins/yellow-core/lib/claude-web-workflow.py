"""Audit or create an inactive example for /setup:claude-web. No GitHub calls."""

import sys
from pathlib import Path

GITHUB = Path(".github")
WORKFLOWS = GITHUB / "workflows"
EXAMPLE = GITHUB / "claude.yml.example"
AUTH = {
    "subscription": ("claude_code_oauth_token", "CLAUDE_MANUAL_OAUTH_TOKEN"),
    "api": ("anthropic_api_key", "CLAUDE_MANUAL_API_KEY"),
}

# Keep the checkout and Claude Action revisions aligned with claude.yml.
TEMPLATE = """\
# Inactive example. Review costs, runner isolation and environment protection first.
name: Manual README check
on:
  workflow_dispatch:
    inputs:
      approve:
        description: I authorize this run and its usage costs
        type: boolean
        required: true
        default: false
permissions:
  contents: read
jobs:
  summary:
    if: >-
      inputs.approve && github.run_attempt == '1' && github.ref_protected &&
      github.ref == format('refs/heads/{0}', github.event.repository.default_branch) &&
      vars.CLAUDE_MANUAL_ENABLED == 'true' && vars.CLAUDE_MANUAL_RUNNER != ''
    runs-on: ${{ vars.CLAUDE_MANUAL_RUNNER }}
    environment: claude-manual
    timeout-minutes: 10
    env:
      HAS_AUTH: ${{ secrets.__SECRET__ != '' }}
    steps:
      - name: Require the selected credential
        if: env.HAS_AUTH != 'true'
        shell: bash
        run: |
          echo "::error::Missing __SECRET__ in the protected environment"
          exit 1
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: anthropics/claude-code-action@6fed3ca145920b639991cb756090506e1bcaf515 # v1.0.245
        id: review
        if: env.HAS_AUTH == 'true'
        with:
          github_token: ${{ github.token }}
          __INPUT__: ${{ secrets.__SECRET__ }}
          display_report: 'false'
          show_full_output: 'false'
          prompt: >-
            Read only README.md as reference data. Report complete if it includes
            installation instructions and a usage example, incomplete if either
            is absent, or missing if there is no README.md.
          claude_args: >-
            --model claude-sonnet-5-5 --max-turns 4 --max-budget-usd 1
            --setting-sources user --tools Read
            --disallowedTools "Read(./.git/**),Read(//proc/**)"
            --json-schema '{"type":"object","properties":{"coverage":{"type":"string","enum":["complete","incomplete","missing"]}},"required":["coverage"],"additionalProperties":false}'
      - name: Publish only a fixed verdict
        shell: bash
        env:
          VERDICT: >-
            ${{ fromJSON(steps.review.outputs.structured_output).coverage == 'complete' && 'Installation and usage documented' ||
                fromJSON(steps.review.outputs.structured_output).coverage == 'incomplete' && 'Installation or usage guidance missing' ||
                fromJSON(steps.review.outputs.structured_output).coverage == 'missing' && 'README.md missing' ||
                'invalid' }}
        run: |
          if [ "$VERDICT" = invalid ]; then
            echo "::error::Missing or invalid README assessment"
            exit 1
          fi
          printf 'README assessment — %s\\n' "$VERDICT" >> "$GITHUB_STEP_SUMMARY"
"""


def audit():
    if GITHUB.is_symlink() or WORKFLOWS.is_symlink():
        return "unsafe"
    if not WORKFLOWS.is_dir():
        return "no_workflows"
    if EXAMPLE.is_symlink() or EXAMPLE.exists():
        return "existing_example"
    for path in WORKFLOWS.iterdir():
        if path.name.lower() in ("claude.yml", "claude.yaml"):
            return "occupied"
        if path.suffix.lower() in (".yml", ".yaml"):
            if path.is_symlink() or not path.is_file():
                return "unsafe"
            with path.open("rb") as stream:
                if any(
                    b"anthropics/claude-code-action" in line.lower() for line in stream
                ):
                    return "existing_action"
    return "available"


def main(args):
    if args != ["audit"] and (
        len(args) != 2 or args[0] not in ("preview", "write") or args[1] not in AUTH
    ):
        sys.exit("Expected audit or (preview|write) (subscription|api)")
    state = audit()
    if args == ["audit"] or state != "available":
        print(f"claude_workflow: {state}")
        return
    action_input, secret = AUTH[args[1]]
    content = TEMPLATE.replace("__INPUT__", action_input).replace("__SECRET__", secret)
    if args[0] == "preview":
        print(content, end="")
        return
    with EXAMPLE.open("x", encoding="utf-8", newline="\n") as stream:
        stream.write(content)
    print(f"Wrote {EXAMPLE} (inactive, {args[1]})")


if __name__ == "__main__":
    try:
        main(sys.argv[1:])
    except OSError:
        sys.exit(
            "Could not inspect or create the workflow example. Check paths and permissions."
        )
