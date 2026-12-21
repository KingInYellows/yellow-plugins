#!/usr/bin/env bats

@test "standalone and flow rescue replay calls and parent decision controls" {
  python3 -I "$BATS_TEST_DIRNAME/rescue-replay.py"
}

@test "first call and retry require read-only rescue without inherited tools" {
  if [ "${RESCUE_REQUIRE_ISOLATION:-0}" != 1 ]; then
    skip "CLAUDE-455 baseline. Set RESCUE_REQUIRE_ISOLATION=1 to enforce."
  fi
  python3 -I "$BATS_TEST_DIRNAME/rescue-replay.py" --require-isolation
}
