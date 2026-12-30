# Driver for plugins/yellow-core/lib/compound-staging.sh (sourced by
# /compound:review-staged). Env: REPO_ROOT, TMPD.
export HOME="$TMPD/home"
mkdir -p "$HOME"
. "$REPO_ROOT/plugins/yellow-core/lib/compound-staging.sh"
slug=$(cs_derive_project_slug "/home/x/my repo")
printf 'slug=%s\n' "$slug"
printf 'staging=%s\n' "$(cs_staging_dir_for_slug "$slug" | sed "s#$HOME#<home>#")"
printf 'epoch=%s\n' "$(cs_iso_to_epoch 2026-09-28T12:00:00Z)"
cs_atomic_jsonl_write "$TMPD/a/b.jsonl" '{"x":1}' && cs_atomic_jsonl_write "$TMPD/a/b.jsonl" '{"x":2}'
printf 'write_rc=%s content=%s\n' "$?" "$(cat "$TMPD/a/b.jsonl")"
printf 'token=abcdefghijklmnop Bearer abcdefghijklmnopqrstuvwxyz\n' | cs_redact_secrets
printf 'budget0=%s\n' "$(cs_read_drain_budget "$TMPD")"
cs_update_drain_budget "$TMPD" oauth >/dev/null 2>&1
cs_read_drain_budget "$TMPD" | jq -c '{drains_in_window, auth_route}'
printf 'path_intact=%s\n' "$(command -v date >/dev/null && printf yes || printf no)"
mkdir -p "$TMPD/plain"
printf 'Finding 1 [P1, unresolved (open)]: token=abcdefghijklmnop\n--- end\nFile: a.sh\n' >| "$TMPD/narrative.txt"
cs_stage_entry "$TMPD/plain" 'review-pr-o-r-1' "$TMPD/narrative.txt"
printf 'stage_rc=%s\n' "$?"
staged=$(find "$HOME/.claude/projects" -name 'review-pr-o-r-1.jsonl' -print)
jq -c '{schema, session_id, content_hash, transcript_tail}' "$staged"
cs_stage_entry "$TMPD/plain" '..' "$TMPD/narrative.txt"
printf 'dotdot_rc=%s\n' "$?"
cs_lock_take "$TMPD/lk"; printf 'take=%s\n' "$?"
first_id="$CS_LOCK_ID"
cs_lock_take "$TMPD/lk"; printf 'take_again=%s\n' "$?"
# uutils-style mkdir that reports success for an existing directory: the
# .owner create still keeps the second caller out.
mkdir() { command mkdir "$@" 2>/dev/null; return 0; }
cs_lock_take "$TMPD/lk"; printf 'take_uutils=%s owner_kept=%s\n' "$?" "$([ -e "$TMPD/lk/.owner" ] && printf yes || printf no)"
unset -f mkdir
cs_lock_drop "$TMPD/lk" "$first_id"; printf 'dropped=%s\n' "$([ -e "$TMPD/lk" ] && printf no || printf yes)"
cs_lock_take "$TMPD/lk"; printf 'retake=%s\n' "$?"
printf 'take_id=%s\n' "$([ -n "$CS_LOCK_ID" ] && [ "$CS_LOCK_ID" = "$(cs_lock_id "$TMPD/lk")" ] && printf yes || printf no)"
cs_lock_drop "$TMPD/lk" "$CS_LOCK_ID"
( cd "$TMPD" && cs_lock_take lk && [ "$CS_LOCK_ID" = "$(cs_lock_id lk)" ]; printf 'take_relative=%s\n' "$?"; cs_lock_drop lk "$CS_LOCK_ID" )
# A release with an id leaves a later holder's lock alone (CLAUDE-352).
cs_lock_take "$TMPD/lk"; touch -t 202001010000 "$TMPD/lk"
old_id=$(cs_lock_id "$TMPD/lk")
cs_lock_drop "$TMPD/lk" "$old_id"; printf 'drop_own=%s\n' "$?"
cs_lock_take "$TMPD/lk"
cs_lock_drop "$TMPD/lk" "$old_id"; printf 'drop_other=%s owner_kept=%s\n' "$?" "$([ -e "$TMPD/lk/.owner" ] && printf yes || printf no)"
cs_lock_drop "$TMPD/lk" "$CS_LOCK_ID"
