# Driver for plugins/yellow-morph/lib/install-morphmcp.sh (sourced by
# /morph:setup). Never calls the real npm: the install case uses a PATH
# shim that prints its environment. Env: REPO_ROOT, TMPD.
# The CLAUDE_PLUGIN_DATA=/etc override is scoped to its subshell on purpose.
# shellcheck disable=SC2030,SC2031
. "$REPO_ROOT/plugins/yellow-morph/lib/install-morphmcp.sh"
mkdir -p "$TMPD/root" "$TMPD/data"
: >| "$TMPD/root/package-lock.json"
export CLAUDE_PLUGIN_ROOT="$TMPD/root" CLAUDE_PLUGIN_DATA="$TMPD/data"
yellow_morph_validate_paths
printf 'validate_ok=%s\n' "$?"
( CLAUDE_PLUGIN_DATA=/etc; yellow_morph_validate_paths 2>/dev/null; printf 'validate_etc=%s\n' "$?" )
yellow_morph_needs_install
printf 'needs_install=%s\n' "$?"
yellow_morph_acquire_install_lock 1
printf 'lock=%s pid_file=%s\n' "$?" "$([ -s "$CLAUDE_PLUGIN_DATA/.install.lock/pid" ] && printf yes || printf no)"
yellow_morph_acquire_install_lock 1 2>/dev/null
printf 'lock_again=%s\n' "$?"
yellow_morph_release_install_lock
printf 'released=%s\n' "$([ -d "$CLAUDE_PLUGIN_DATA/.install.lock" ] && printf no || printf yes)"
# uutils-style mkdir: a second caller told it created the held lock directory
# still loses on the exclusive pid create.
yellow_morph_acquire_install_lock 1
mkdir() { command mkdir "$@" 2>/dev/null; return 0; }
yellow_morph_acquire_install_lock 1 2>/dev/null
printf 'uutils_lock_again=%s\n' "$?"
unset -f mkdir
yellow_morph_release_install_lock
# An empty pid is an owner between its exclusive create and its write: a
# waiter that sees it once does not reclaim it, and only one that still sees
# it a second later does.
mkdir "$CLAUDE_PLUGIN_DATA/.install.lock"
: >| "$CLAUDE_PLUGIN_DATA/.install.lock/pid"
yellow_morph_acquire_install_lock 1 2>/dev/null
printf 'empty_pid_once=%s held=%s\n' "$?" "$([ -d "$CLAUDE_PLUGIN_DATA/.install.lock" ] && printf yes || printf no)"
yellow_morph_acquire_install_lock 3 2>/dev/null
printf 'empty_pid_stale=%s\n' "$?"
yellow_morph_release_install_lock
# The same goes for a lock whose owner was killed before it linked a pid.
mkdir "$CLAUDE_PLUGIN_DATA/.install.lock"
yellow_morph_acquire_install_lock 1 2>/dev/null
printf 'no_pid_once=%s held=%s\n' "$?" "$([ -d "$CLAUDE_PLUGIN_DATA/.install.lock" ] && printf yes || printf no)"
yellow_morph_acquire_install_lock 3 2>/dev/null
printf 'no_pid_stale=%s\n' "$?"
yellow_morph_release_install_lock
# A dead owner's lock is cleared; the same judgement leaves the lock of the
# caller that replaced it alone.
lk="$CLAUDE_PLUGIN_DATA/.install.lock"
sh -c 'printf "%s" "$$"' >| "$TMPD/deadpid"
mkdir "$lk"; cp "$TMPD/deadpid" "$lk/pid"
dead_id=$(yellow_morph_lock_id "$lk")
yellow_morph_acquire_install_lock 2 2>/dev/null
printf 'dead_owner=%s pid_mine=%s\n' "$?" "$([ "$(cat "$lk/pid")" = "$$" ] && printf yes || printf no)"
yellow_morph_clear_stale_lock "$lk" "$dead_id"
printf 'clear_skipped=%s\n' "$?"
printf 'successor_kept=%s\n' "$([ -s "$lk/pid" ] && printf yes || printf no)"
yellow_morph_release_install_lock
# Where the lock changes hands between the check and the rename, it is put back.
mkdir "$lk"; cp "$TMPD/deadpid" "$lk/pid"
dead_id=$(yellow_morph_lock_id "$lk")
( # The clear reads the id twice: swap the holder right after the first read.
  yellow_morph_lock_id() {
    printf '%s@%s' "$(cat "$1/pid" 2>/dev/null)" "${dead_id#*@}"
    [ "$1" != "$lk" ] || printf '%s' "$$" >| "$lk/pid"
  }
  yellow_morph_clear_stale_lock "$lk" "$dead_id" )
printf 'swapped_kept=%s\n' "$([ "$(cat "$lk/pid" 2>/dev/null)" = "$$" ] && printf yes || printf no)"
rm -rf "$lk"
# Two waiters judge one holding stale: the second leaves it to the first, so it
# never moves the lock that the first one takes next.
mkdir "$lk"; cp "$TMPD/deadpid" "$lk/pid"
dead_id=$(yellow_morph_lock_id "$lk")
( yellow_morph_lock_id() {
    if [ ! -e "$TMPD/second" ]; then
      ( . "$REPO_ROOT/plugins/yellow-morph/lib/install-morphmcp.sh"
        yellow_morph_clear_stale_lock "$lk" "$dead_id"; printf '%s' "$?" >| "$TMPD/second" )
    fi
    printf '%s' "$dead_id"
  }
  yellow_morph_clear_stale_lock "$lk" "$dead_id"
  printf 'first_clearer=%s second_clearer=%s\n' "$?" "$(cat "$TMPD/second")" )
# A marker that a killed waiter left holds the clear up for a minute at most.
mkdir "$lk"; cp "$TMPD/deadpid" "$lk/pid"
dead_id=$(yellow_morph_lock_id "$lk")
: >| "$lk.reclaim.${dead_id##*@}"
yellow_morph_clear_stale_lock "$lk" "$dead_id"; printf 'fresh_marker=%s\n' "$?"
touch -t 202001010000 "$lk.reclaim.${dead_id##*@}"
yellow_morph_clear_stale_lock "$lk" "$dead_id"
printf 'old_marker=%s left=[%s]\n' "$?" "$(find "$CLAUDE_PLUGIN_DATA" -maxdepth 1 -name '.install.lock*' -print)"
# The same swap, but the new holder has not written its pid yet: that lock would
# never be reclaimed, so it is not put back.
mkdir "$lk"; cp "$TMPD/deadpid" "$lk/pid"
dead_id=$(yellow_morph_lock_id "$lk")
( yellow_morph_lock_id() {
    printf '%s@%s' "$(cat "$1/pid" 2>/dev/null)" "${dead_id#*@}"
    [ "$1" != "$lk" ] || rm -f "$lk/pid"
  }
  yellow_morph_clear_stale_lock "$lk" "$dead_id" )
printf 'unclaimed_left=[%s]\n' "$(find "$CLAUDE_PLUGIN_DATA" -maxdepth 1 -name '.install.lock*' -print)"
rm -rf "$lk"
# A lock released while a waiter has it aside is gone, so it can't be put back.
yellow_morph_acquire_install_lock 1
mv "$lk" "$lk.drop.1"
yellow_morph_release_install_lock
yellow_morph_restore_lock "$lk.drop.1" "$lk"
printf 'released_aside=%s left=[%s]\n' "$?" "$(find "$CLAUDE_PLUGIN_DATA" -maxdepth 1 -name '.install.lock*' -print)"
# A waiter has the lock aside right after the claim and puts it back: the holder
# still knows its lock and releases it.
mkdir -p "$TMPD/asideln"
printf '#!/bin/sh\n"%s" "$@" && mv "%s" "%s.drop.1"\n' "$(command -v ln)" "$lk" "$lk" >| "$TMPD/asideln/ln"
chmod +x "$TMPD/asideln/ln"
( PATH="$TMPD/asideln:$PATH"; yellow_morph_acquire_install_lock 1; printf 'aside_claim=%s\n' "$?"
  yellow_morph_restore_lock "$lk.drop.1" "$lk"
  yellow_morph_release_install_lock )
printf 'aside_claim_left=[%s]\n' "$(find "$CLAUDE_PLUGIN_DATA" -maxdepth 1 -name '.install.lock*' -print)"
rm -rf "$lk" "$lk.drop.1"
# start-morph.sh releases under `set -e`: a lock that went missing while an
# unrelated aside directory exists must not end it before node starts.
yellow_morph_acquire_install_lock 1
mkdir "$lk.drop.1"; printf 5 >| "$lk.drop.1/pid"
rm -rf "$lk" # Last, so that the other pid file cannot reuse its inode.
( set -e; yellow_morph_release_install_lock; printf 'errexit_release=survived\n' )
yellow_morph_release_install_lock
rm -rf "$lk.drop.1"
# A release leaves another process's lock alone.
mkdir "$lk"; printf 7 >| "$lk/pid"
yellow_morph_release_install_lock
printf 'other_kept=%s\n' "$(cat "$lk/pid")"
rm -rf "$lk"
# A replacement whose holder also died is still recovered in the same call.
mkdir "$lk"; cp "$TMPD/deadpid" "$lk/pid"
( yellow_morph_clear_stale_lock() {
    if [ ! -e "$TMPD/skipped" ]; then : > "$TMPD/skipped"; return 1; fi
    rm -rf "$1"
  }
  yellow_morph_acquire_install_lock 4 2>/dev/null; printf 'second_recovery=%s\n' "$?" )
rm -rf "$lk"
# Another install takes the name between the restore's check and its rename:
# the moved lock never ends up inside that install's lock, with GNU mv or with
# one that has no -T (stock macOS).
mkdir -p "$TMPD/racemv"
real_mv=$(command -v mv)
for flavor in gnu bsd; do
  # shellcheck disable=SC2016 # The generated mv expands its own arguments.
  { printf '#!/bin/sh\n'
    [ "$flavor" = gnu ] || printf '[ "$1" != -T ] || exit 1\n'
    printf 'mkdir "%s" && printf 7 > "%s/pid"\nexec "%s" "$@"\n' "$lk" "$lk" "$real_mv"
  } >| "$TMPD/racemv/mv"
  chmod +x "$TMPD/racemv/mv"
  mkdir "$lk.drop.1"; printf 5 >| "$lk.drop.1/pid"
  ( PATH="$TMPD/racemv:$PATH"; yellow_morph_restore_lock "$lk.drop.1" "$lk"
    printf 'restore_%s=%s holds=[%s] pid=%s\n' "$flavor" "$?" "$(ls -A "$lk")" "$(cat "$lk/pid")" )
  rm -rf "$lk" "$lk.drop.1"
done
# An empty pid on two different holdings of the lock is never judged stale,
# even when the second one reuses the inode: only the mtime tells them apart.
mkdir "$lk"; : >| "$lk/pid"; touch -t 202001010000 "$lk"
( sleep() { touch -t 202001010001 "$lk"; }
  yellow_morph_acquire_install_lock 2 2>/dev/null
  printf 'two_holdings=%s held=%s\n' "$?" "$([ -d "$lk" ] && printf yes || printf no)" )
rm -f "$lk/pid"; rmdir "$lk"
# claim_pid never writes through a link at its staging path.
printf keep >| "$TMPD/victim"; mkdir "$lk"; ln -s "$TMPD/victim" "$lk.pid.$$"
yellow_morph_claim_pid "$lk"
printf 'staging_link=%s victim=%s\n' "$?" "$(cat "$TMPD/victim")"
yellow_morph_release_install_lock
# claim_pid without hard links: the exclusive create still decides.
mkdir -p "$TMPD/nolink" "$TMPD/lk2"
printf '#!/bin/sh\nexit 1\n' >| "$TMPD/nolink/ln"
chmod +x "$TMPD/nolink/ln"
( PATH="$TMPD/nolink:$PATH"
  yellow_morph_claim_pid "$TMPD/lk2"; printf 'nolink_claim=%s\n' "$?"
  yellow_morph_claim_pid "$TMPD/lk2"; printf 'nolink_again=%s\n' "$?"
  # A waiter has that lock aside right after the claim and puts it back: the
  # holder still knows its lock and releases it.
  printf '#!/bin/sh\n[ ! -e "%s/pid" ] || mv "%s" "%s.drop.1"\nexec "%s" "$@"\n' "$lk" "$lk" "$lk" "$(command -v stat)" >| "$TMPD/nolink/stat"
  chmod +x "$TMPD/nolink/stat"
  mkdir "$lk"; yellow_morph_claim_pid "$lk"
  printf 'nolink_aside=%s pid_mine=%s\n' "$?" "$([ "$(cat "$lk.drop.1/pid")" = "$$" ] && printf yes || printf no)"
  rm "$TMPD/nolink/stat"
  mv "$lk.drop.1" "$lk"
  yellow_morph_release_install_lock
  printf 'nolink_aside_released=%s\n' "$([ -e "$lk" ] && printf no || printf yes)"
  # A waiter reaps the lock before the pid is written: that is no claim.
  printf '#!/bin/sh\nprintf 9\n[ ! -e "%s/pid" ] || rm -r "%s"\n' "$lk" "$lk" >| "$TMPD/nolink/stat"
  chmod +x "$TMPD/nolink/stat"
  mkdir "$lk"; yellow_morph_claim_pid "$lk"; printf 'nolink_reaped=%s\n' "$?" )
printf 'claim_leftovers=[%s]\n' "$(find "$CLAUDE_PLUGIN_DATA" "$TMPD" -maxdepth 1 \( -name '*.pid.*' -o -name '*.drop.*' \) -print)"
# A lock whose pid write fails (here: a 0-block file size limit) is given up,
# not held with an empty pid that a waiter would reclaim.
( ulimit -f 0 2>/dev/null; trap '' XFSZ; yellow_morph_acquire_install_lock 1 2>/dev/null; printf 'pid_write_fails=%s left=%s\n' "$?" "$([ -e "$CLAUDE_PLUGIN_DATA/.install.lock" ] && printf yes || printf no)" )
# The npm ci environment keeps proxy, CA and npm config variables, drops
# secrets and npm auth/token/password config, and ignores a NAME=value line
# that is only part of another variable's multi-line value.
mkdir -p "$TMPD/shim"
printf '#!/bin/sh\nenv | LC_ALL=C sort\n' >| "$TMPD/shim/npm"
chmod +x "$TMPD/shim/npm"
: >| "$TMPD/root/package.json"
( PATH="$TMPD/shim:$PATH" HTTPS_PROXY=http://proxy.test:3128 \
  NODE_EXTRA_CA_CERTS=/ca/bundle.crt npm_config_cafile=/ca/npm.crt \
  NPM_CONFIG_USERCONFIG=/cfg/npmrc NO_PROXY= MORPH_API_KEY=secret \
  http_proxy=http://proxy.test:3129 no_proxy=localhost SSL_CERT_FILE=/ca/ssl.crt \
  NPM_CONFIG__AUTH=secret npm_config__authToken=secret NPM_CONFIG_PASSWORD=secret \
  https_proxy=http://proxy.test:3130 ALL_PROXY=http://proxy.test:3131 all_proxy=http://proxy.test:3132 \
  NPM_CONFIG_OTP=secret npm_config_otp=secret npm_config_custom=secret \
  npm_config_key=secret npm_config_certfile=secret Npm_Config__AuthToken=secret \
  NPM_CONFIG_REGISTRY= npm_config_proxy=http://user:pw@proxy.test:3133 \
  GITHUB_TOKEN=secret MULTI="$(printf 'a\nNPM_CONFIG_FAKE=leak')"
  export PATH HTTPS_PROXY NODE_EXTRA_CA_CERTS npm_config_cafile \
    NPM_CONFIG_USERCONFIG NO_PROXY MORPH_API_KEY GITHUB_TOKEN MULTI \
    http_proxy no_proxy SSL_CERT_FILE NPM_CONFIG__AUTH npm_config__authToken \
    NPM_CONFIG_PASSWORD https_proxy ALL_PROXY all_proxy NPM_CONFIG_OTP npm_config_otp npm_config_custom \
    npm_config_key npm_config_certfile Npm_Config__AuthToken NPM_CONFIG_REGISTRY npm_config_proxy
  yellow_morph_do_install >| "$TMPD/npm-env"
  printf 'do_install=%s\n' "$?"
  grep -iE '^(npm_config_(key|certfile|registry|proxy)|https_proxy|ALL_PROXY|all_proxy|npm_config_otp|npm_config_custom|NPM_CONFIG_OTP|HTTPS_PROXY|http_proxy|no_proxy|NODE_EXTRA_CA_CERTS|SSL_CERT_FILE|npm_config_cafile|npm_config__authToken|NPM_CONFIG_(USERCONFIG|_AUTH|PASSWORD|FAKE)|NO_PROXY|MORPH_API_KEY|GITHUB_TOKEN|MULTI)=' "$TMPD/npm-env" )
# A failed npm ci and a missing manifest both fail the install; npm never runs
# without the manifest, and the cleanup leaves nothing that looks installed.
printf '#!/bin/sh\nprintf run >> "%s/npm-runs"\nexit 7\n' "$TMPD" >| "$TMPD/shim/npm"
( PATH="$TMPD/shim:$PATH"
  yellow_morph_do_install; printf 'npm_fails=%s\n' "$?"
  yellow_morph_cleanup_failed_install
  printf 'manifests_left=[%s]\n' "$(find "$CLAUDE_PLUGIN_DATA" -name 'package*.json' -print)"
  rm -f "$TMPD/root/package.json"
  yellow_morph_do_install 2>/dev/null; printf 'no_manifest=%s npm_runs=%s\n' "$?" "$(cat "$TMPD/npm-runs")" )
# The prewarm hook hands its lock to a background child under another pid; the
# child still releases it when npm ends.
mkdir -p "$TMPD/root/lib"
cp "$REPO_ROOT/plugins/yellow-morph/lib/install-morphmcp.sh" "$TMPD/root/lib/"
: >| "$TMPD/root/package.json"
# npm runs until the lock has been looked at (or for 10 s).
# shellcheck disable=SC2016 # The generated npm expands these.
printf '#!/bin/sh\ni=0\nwhile [ ! -e "%s/seen" ] && [ $i -lt 100 ]; do i=$((i + 1)); sleep 0.1; done\nprintf run > "%s/prewarm-npm"\n' "$TMPD" "$TMPD" >| "$TMPD/shim/npm"
( PATH="$TMPD/shim:$PATH"
  bash "$REPO_ROOT/plugins/yellow-morph/hooks/scripts/prewarm-morph.sh" </dev/null >/dev/null 2>&1 )
printf 'prewarm_holds=%s\n' "$([ -s "$lk/pid" ] && printf yes || printf no)"
: >| "$TMPD/seen"
for _ in 1 2 3 4 5 6 7 8 9 10; do [ -e "$lk" ] || break; sleep 1; done
printf 'prewarm_npm=%s prewarm_left=[%s]\n' "$(cat "$TMPD/prewarm-npm")" "$(find "$CLAUDE_PLUGIN_DATA" -maxdepth 1 -name '.install.lock*' -print)"
# A child whose npm ends at once waits for the handoff before it releases, and
# the hook never writes its pid into a lock that is not its own.
printf '#!/bin/sh\nexit 1\n' >| "$TMPD/shim/npm"
rm -f "$CLAUDE_PLUGIN_DATA"/package*.json
mkdir -p "$TMPD/slowhook"
# The hook is slow between starting the child and the handoff, and a signal
# meanwhile does not make the child release.
# shellcheck disable=SC2016 # The hook copy expands these.
sed 's/^disown$/disown; sleep 0.5; kill -TERM "$sub_pid"; sleep 0.5; ls -d "$CLAUDE_PLUGIN_DATA\/.install.lock" >"$TMPD\/held" 2>\/dev\/null/' \
  "$REPO_ROOT/plugins/yellow-morph/hooks/scripts/prewarm-morph.sh" >| "$TMPD/slowhook/prewarm.sh"
export TMPD
( PATH="$TMPD/shim:$PATH"; bash "$TMPD/slowhook/prewarm.sh" </dev/null >/dev/null 2>&1 )
printf 'fast_child_waits=%s\n' "$([ -s "$TMPD/held" ] && printf yes || printf no)"
for _ in 1 2 3 4 5 6 7 8 9 10; do [ -e "$lk" ] || break; sleep 1; done
printf 'fast_child_left=[%s]\n' "$(find "$CLAUDE_PLUGIN_DATA" -maxdepth 1 -name '.install.lock*' -print)"
# Another install holds the lock before the handoff: the child does not take its
# pid for the handoff, and leaves the shared directory and that lock alone.
printf '#!/bin/sh\nprintf run > "%s/stray-npm"\n' "$TMPD" >| "$TMPD/shim/npm"
# shellcheck disable=SC2016 # The hook copy expands these.
sed -e 's/^disown$/disown; printf 1 >"$CLAUDE_PLUGIN_DATA\/.install.lock\/new"; mv "$CLAUDE_PLUGIN_DATA\/.install.lock\/new" "$CLAUDE_PLUGIN_DATA\/.install.lock\/pid"/' \
  -e 's/-le 600 /-le 5 /' -e 's/^json_exit$/while kill -0 "$sub_pid" 2>\/dev\/null; do sleep 0.1; done; json_exit/' \
  "$REPO_ROOT/plugins/yellow-morph/hooks/scripts/prewarm-morph.sh" >| "$TMPD/slowhook/prewarm.sh"
( PATH="$TMPD/shim:$PATH"; bash "$TMPD/slowhook/prewarm.sh" </dev/null >/dev/null 2>&1 )
printf 'other_owner_npm=%s other_owner_pid=%s\n' "$([ -e "$TMPD/stray-npm" ] && printf run || printf no)" "$(cat "$lk/pid")"
rm -rf "$lk"
# A hook that dies before the handoff: the child gives up at once, without npm.
# shellcheck disable=SC2016 # The hook copy expands these.
sed -e 's/^disown$/disown; printf %s "$sub_pid" >"$TMPD\/orphan"; kill -9 $$/' \
  "$REPO_ROOT/plugins/yellow-morph/hooks/scripts/prewarm-morph.sh" >| "$TMPD/slowhook/prewarm.sh"
( PATH="$TMPD/shim:$PATH"; bash "$TMPD/slowhook/prewarm.sh" </dev/null; : ) >/dev/null 2>&1
for _ in 1 2 3 4 5; do kill -0 "$(cat "$TMPD/orphan")" 2>/dev/null || break; sleep 1; done
printf 'no_handoff_npm=%s no_handoff_left=[%s]\n' "$([ -e "$TMPD/stray-npm" ] && printf run || printf no)" "$(find "$CLAUDE_PLUGIN_DATA" -maxdepth 1 -name '.install.lock*' -print)"
