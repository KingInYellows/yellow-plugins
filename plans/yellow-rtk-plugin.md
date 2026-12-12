# Closed proposal for yellow-rtk

The [December 9 adoption decision](../docs/research/2026-12-09-rtk-adoption-decision.md)
supersedes this plan. The marketplace will neither ship a yellow-rtk plugin nor
recommend an opt-in recipe. The decision stands independently of the remaining
pilot readback. No paid replay follows.

## Evidence retained from the pilot

The December 6 preflight used RTK OSS 1.3.0, Claude Code 2.1.335 and
yellow-plugins `ac1c055be`. On a two-file Git porcelain fixture, the direct
output had 37 bytes and two complete lines. RTK returned 36 bytes and one
complete line. A shell read loop lost the last file. The NUL-delimited status
and name-status fixtures matched, and the failing Vitest assertion retained
the expected and received values. Those narrower checks leave the line-based
parser failure unresolved.

The project-local observation covered only five human-readable commands.
Its matched window runs from December 6 at 16:08:46 through December 13 at
16:08:46, 2026, in Chicago. Record retirement and final observations on
[CLAUDE-325](https://linear.app/kinginyellow/issue/CLAUDE-325). Keep WSL and
Windows samples separate.

Only a confirmed execution in the enrolled checkout and observation window
can establish exposure. A hook assignment, launch attempt or legacy event
alone cannot. Keep cancellations, expiry fallbacks and unverified events
separate. Exclude runs that cross the cutoff, including attributed child
usage. Do not extend a workflow's event-matching interval into its successor
when a child finishes late. Unmatched groups and missing exposure leave
savings unknown.
