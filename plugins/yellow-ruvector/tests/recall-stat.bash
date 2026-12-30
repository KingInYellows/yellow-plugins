# Override only the store identity query. Let the real stat read stamp mtimes
# so a stale refresh stamp or the wrong cache key still breaks the hook tests.
stub_recall_stat() {
  export REAL_STAT
  REAL_STAT=$(command -v stat)
  cat >"$1/stat" <<'SH'
#!/bin/sh
case "$1 $2" in
  '-c %d-%i-%w')
    if [ "$STAT_KIND" = stall ]; then
      printf '%s\n' "$$" >"${0%/*}/stat.pid"
      exec sleep 3
    fi
    [ "$STAT_KIND" = gnu ] && [ "$LC_ALL" = C ] && [ "$TZ" = UTC ] && [ "$3" = -- ] || exit 1 ;;
  '-f %d-%i-%.9FB')
    [ "$STAT_KIND" = bsd ] && [ "$LC_ALL" = C ] || exit 1 ;;
  *) exec "$REAL_STAT" "$@" ;;
esac
printf '%s\n' "$STAT_IDENTITY"
SH
  chmod +x "$1/stat"
}
