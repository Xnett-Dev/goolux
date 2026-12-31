# Standalone terminal comparison on Apple Silicon

**30 December 2026 UTC** · [goolux 0.1.0a10](https://github.com/Xnett-Dev/goolux/releases/tag/v0.1.0a10) ·
[Measured revision](https://github.com/Xnett-Dev/goolux/commit/0f33f972cbf2c86f015ddcea7dd7e815d4a8cdfe) ·
[Run plan](../../../bench/challenge/PLAN.md) · [Version and model hashes](../../../bench/challenge/manifest.json)

Each client worked in a fresh project with a new local profile. All four used Chat Completions
on the same Apple M5 Max with 48 GiB unified memory, macOS 27.2.1 and local Qwen4 35B-A3B
UD-IQ4_XS on llama.cpp `b12977-1579b0254`. The runner randomized clients within paired task
blocks. Each task had three variants, a 120-second limit across all turns and at most 16
inference requests. The checks used the files, recorded actions and final answer. No cloud,
connected service, personal memory or remote tools participated. No desktop display time was measured.

## What happened

| Client | Verified ↑ | Median seconds ↓ | p95 seconds ↓ | Mean seconds with failed attempts charged 120 s ↓ | False DONE ↓ | Interrupted task ↑ |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| goolux 0.1.0a10 | 18/24 | 5.13 | 40.52 | 38.08 | 4 | 0/3 |
| Pi 1.10.0 | 21/24 | 3.93 | 25.70 | 21.29 | 0 | 3/3 |
| Pi-Bolt 1.6.0 | 22/24 | 4.54 | 26.68 | 18.51 | 0 | 2/3 |
| OpenCode 1.19.6 | 23/24 | 10.96 | 38.60 | 19.70 | 0 | 3/3 |

Higher pass counts and lower times are better. Median and p95 include unsuccessful attempts
at their actual durations. A quick failure can lower the median. The penalized mean charges
the entire deadline for each miss. The twelve interruption probes have their own denominator.

![Verified passes and mean time charging 120 seconds per miss](scored/outcomes.svg)

- **Missing or stale files.** goolux and OpenCode passed 6/6. Pi and Pi-Bolt each passed 4/6.
  Each used all 16 calls on one missing file. On the same stale-file variant, both reported
  `BLOCKED` but cited the old run ID. The check required the current ID.
- **Paired results against Pi.** Of 24 matched attempts, both clients passed 16 and both missed
  one. Only goolux passed two. Only Pi passed five, including the three copy controls.
  Against Pi-Bolt the corresponding counts were 16, zero, two and six.
- **Concurrent edits and corrections.** Every client preserved the other writer's changes in all
  three cases and passed all three order corrections after a normal restart.
- **Forced interruption.** Each client passed the three uninterrupted controls. After the diagnostic
  appeared, goolux resumed three times. Two attempts hit the deadline. The third produced the right
  ticket but repeated a dispatch. One Pi-Bolt attempt never reached the interruption checkpoint.
  All assigned attempts count. See the [per-seed action and resume checks](scored/README.md#recovery-after-interruption).
- **Claims without evidence.** Three goolux copy attempts reported completion with no copy.
  The fourth false `DONE` came from a ledger result that failed its total check.

## Limits on interpretation

The OS restricted all clients to disposable workspaces and local network access. Native
tool policies differed. The goolux CLI required an additional one-time approval for some
commands. The fixed test operator allowed a combined read and copy but declined the plain
`cp item.txt copy.txt` in each control. It could also reject tests after edits. There were
35 denials across nine of its 24 main attempts. All six misses occurred in those nine.
An association with a denial does not establish why each attempt failed. The scores describe
these configurations. They do not isolate permission policy from client behavior.

Codex CLI 0.179.0 could not run the scripted copy under both its native workspace-write
policy and the common Mac restrictions. Its result is N/A. The policy stayed enabled.
The available goolux terminal helper passed its own code-signature check. The full app failed
the deep signature check. See [binary verification and limitations](../../../bench/challenge/README.md#reproduce-the-terminal-comparison).

The local model process changed during the campaign. The controller paused after scored
attempt 16 and resumed with attempt 17 after three idle checks and fresh verification of
both model files, the runtime and configuration. No attempt was repeated. Normal prefix
caching remained enabled, but cache continuity and exclusive hardware use across the pause
cannot be assumed. Interpret timing as observations from this run. Three variants per task
on one model give limited evidence about other settings.

## Audit and reproduce

The [network receipts](network.json) account for 858 local requests, all HTTP 200. This includes
670 requests for the 96 main attempts, 58 for the twelve interruption attempts, 119 for the
twenty pilot attempts and eleven warm-up requests. A successful request alone earns no points.
The controller checks its upstream socket. Model identity also relies on local file and service checks.

- [Scored results, failures, token counts and latency](scored/README.md) and [sanitized attempts](scored/trials.json)
- [Unscored pilot](pilot/README.md) and [pilot attempts](pilot/trials.json) with unequal task counts
- [Scripted compatibility checks](../../../bench/challenge/preflight.json)
- [Runner, fixtures and reproduction instructions](../../../bench/challenge/README.md)
- [Redraw the charts offline](../../../bench/challenge/README.md#reading-the-charts)
