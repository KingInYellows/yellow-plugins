#!/usr/bin/env bats

bats_require_minimum_version 1.5.0
load helpers/ledger-repo

setup() {
  ledger_repo_init
  cat >"$BATS_TEST_TMPDIR/bin/ctags" <<'STUB'
#!/bin/sh
case "$1" in
  --version) echo 'Universal Ctags' ;;
  --list-fields) echo 'e end' ;;
  --options=NONE)
    echo '{"_type":"tag","name":"Admin","line":1,"end":3}'
    echo '{"_type":"tag","name":"run","scope":"Admin","line":2,"end":3}'
    exit 0 ;;
  *) exit 1 ;;
esac
[ "$1" != "$FAIL" ] || exit 7
if [ "$1" = "$LONG" ]; then
  # The match comes first. A grep that exits there breaks the producer's
  # pipe even when the banner and field list are both valid.
  exec awk 'BEGIN { for (i=0; i<32768; i++) print "another field description after the match" }'
fi
STUB
  chmod +x "$BATS_TEST_TMPDIR/bin/ctags"
}

@test "a long ctags banner or field list keeps separate findings at the same line" {
  printf 'class Admin:\n    def run(self):\n        action()\n' >n.py
  local head findings first
  head=$(commit_all nested)
  findings="[$(finding n.py 3 '{"scope":"Admin"}'), $(finding n.py 3 '{"scope":"Admin.run"}')]"
  LONG=--list-fields observe "$head" "$findings" | jq -e '.new == 2'
  first=$(ids)
  LONG=--version observe "$head" "$findings" | jq -e '.new == 0 and .merged == 2'
  [ "$(ids)" = "$first" ]
  fold | jq -e '[.findings[] | select(.obs.scope_status == "verified") | .obs.scope]
    | sort == ["Admin", "Admin.run"]'
}

@test "a failed ctags producer cannot pass setup by printing an early match" {
  local flag
  for flag in --version --list-fields; do
    FAIL="$flag" run -1 bash +o pipefail -c '. "$1" && rl_ctags_usable' _ "$RL"
    FAIL="$flag" run -1 bash -o pipefail -c '. "$1" && rl_ctags_usable' _ "$RL"
  done
}
