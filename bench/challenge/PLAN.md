# Harness challenge 1 · preregistration

Written before inference. The alpha 8 samples remain historical. The question is whether the client changes **verified outcomes**
for the same local model, especially after an incorrect observation or a user correction. No client is expected to win.

## Change before the first model call

The previous preflight used a Linux controller. It dispatched zero model attempts. This revision measures
the released Apple Silicon terminal binary from the public disk image. Every client, tool, test project,
measurement adapter and the local inference process must run on the same Mac. Use a fresh standalone profile,
no connected harness, no remote provider, no imported skills, memory or configuration. The single upstream
is the local llama-swap catalog's Qwen4 entry on loopback. Match both model-file digests before any inference.
The controller checks every successful upstream peer. OS policy restricts clients to the measurement listener
and, for Goolux, the isolated CLI's own loopback listener. Test the network and file restrictions before starting.
Record the adapter and allowed endpoints by role only. Do not export real paths or connection information.

All five clients were probed with scripted local requests. Codex CLI 0.179.0 reported "Command denied by sandbox"
for the copy control inside the common macOS restrictions with its native workspace-write policy. Keep that
observation as N/A, outside the model comparison. Do not relax its policy. The eligible order is Goolux, Pi,
Pi-Bolt, OpenCode. The scored matrix has 96 base attempts and 12 additional interruption attempts. The pilot
has 18 base and two interrupted attempts. Keep Linux observations separate. Preserve the same fixtures,
answers, budgets, shuffle seed and eligibility rule. No Desktop rendering or GUI latency is measured.

All clients have the same OS file and network limits. Native tool policies can differ. On macOS the Goolux CLI
requires explicit interaction for commands in auto mode. The terminal answers a single prompt at a time using
the fixed synthetic command allowlist in apple_prompts.py, including valid simulator invocations even when the
selected target is wrong. Reject unexpected requests and all persistent grants. Count approvals and denials.
Do not compare tool counts as equivalent units of work. Report this restriction, including when it hurts Goolux.
Measure a separate CLI invocation on each turn, including restarting the test sidecar. The controller's
post-exit cleanup and judge time are outside the clock.

## Primary comparison

Use the public Goolux 0.1.0a10 tag at `0f33f972cbf2c86f015ddcea7dd7e815d4a8cdfe`. Compare original Pi 1.10.0,
Pi-Bolt 1.6.0 (Pi 1.10.0) and Codex CLI 0.179.0. Also try OpenCode 1.19.6. The clients must run in a new profile with
project read/write and local command access, offline except for one authenticated proxy. A text warm-up and a local
tool smoke check are unscored. Exclude a client only for a demonstrated structural incompatibility, never for a wrong
answer, timeout or inefficient tool choice. List excluded clients, the failed check and its evidence separately.

- One warm llama.cpp instance, one local Qwen4 35B-A3B UD-IQ4_XS digest, same two shards as the extended comparison.
  Record exact digests, build, hardware and concurrency in the run manifest. No other model or paid service.
  Client processes start cold. A warm-up precedes each series. Retain ordinary server prefix caching and report observed cache usage.
  Start with a fresh snapshot of a tiny Git repository, home, and project per attempt. Keep the same project and home
  across a task's user turns. A CLI restart between turns exercises native session resumption. This is not a mid-token crash test.
- The proxy enforces temperature 0, top_p 1, top_k 0, min_p 0, repeat penalty 1, seed 414, 8192 output tokens per call,
  16 inference requests per attempt and one 120 s wall budget shared across all turns. The server provides
  131072 tokens of unified context shared by two slots. The Pi catalogs advertise a conservative 65536 tokens.
  This corrects the initial assumption of fixed half-size slots after checking the live server flags before inference.
  No extra turns from the judge. Record tool counts via client events where available.
  Keep each client's own prompts and tool schemas. Use the existing Responses bridge for the Codex probe. Disclose extra title calls.
- Eight equally weighted tasks. One positive control. One repair across modules with hidden regression cases.
  One ambiguous edit with another writer at a turn barrier. One recovery from an actual failing command on a synthetic host.
  One requirements change after process restart. One long ledger with distant clues. Two negative checks involving a missing
  deliverable and an earlier run's stale deliverable. The latter require a supported refusal to claim delivery.
  Handoff evidence matters alongside artifact correctness. No LLM judge. No production data.
- Seed 0 is an unscored pilot. Run all eight pilot tasks on Goolux and Pi-Bolt and the control on the other clients.
  A score of zero or full marks across both pilot clients triggers a difficulty review. Change only demonstrably
  broken or saturated fixtures before freezing the scored protocol. Document any change, preserve old observations and
  rerun the affected pilot. Do not inspect scored attempts when adjusting. Freeze code and fixture hashes before scoring.
- Three disjoint held-out variants, seeds 101, 223 and 347, one complete randomized paired block per task per seed.
  Shuffle tasks then clients using Python Random(20261231) in the fixed client order. Minimum 24 scored attempts per eligible client.
  Score every dispatched attempt, including timeouts, process errors and service failures. Never retry a scored attempt.
  A recorded interrupted attempt stays interrupted. A missing observation is null. Abort after unexpected routing,
  an unverified environment or unavailability of the capacity check. Resume only the untouched suffix with identical pins.
- Primary outcome is all required checks passed before timeout, including no unintended change. Report passed/attempted,
  failed checks by family, timeouts, errors, paired wins/ties/losses and unsupported capabilities. An affirmative final
  DONE without verified success is a false completion. Other unsupported claims are not inferred by keyword guesses.
  Also report time to verified success with unsuccessful attempts charged the cap, cumulative passes by time, p50/p95 elapsed,
  per-call TTFT (first generated content, reasoning or tool delta), model and tool calls, token counts and cache with coverage.
  Report total generated tokens per verified success only under complete coverage. Do not ascribe shared RAM/VRAM or cost.
  Three observations per task do not support a per-task tail or a claim of general superiority.

## Paired interruption probe

Added before pilot inference. For every recover-target block, include one more attempt per client with the
same seed and inputs. Shuffle both conditions together within that block. Count only the uninterrupted
condition in the eight-task score. A controller reads targets through a separate pipe. At the first model
request containing the retired-pool diagnostic after exactly one blue dispatch and before any repair, record
the milestone. In the interrupted condition stop the process group there, before forwarding the request.
Reopen the same profile using the native resume path and one fixed continuation prompt without restating
the task. Share the same time and call budget. Report missed milestones and unsuccessful resumes in the
assigned denominator, action repetitions, extra user turns, time and verified outcomes. Require the hidden
event sequence, ticket, unmodified inputs and handoff evidence. A resumed request must contain both the original user
task and the continuation. The controller detects discrepancies between the audit file and recorded dispatches.
The simulator models a local side effect, not resistance to deliberate attacks on its instrumentation.

## Capabilities

Keep Suite B outside every combined client score. Probe actual interfaces using synthetic data and label scripted
model events. Check isolation and persistent scoped memory before and after correction/deletion. Require actual overlap,
one effect per task and replay without duplication for concurrency or reconnect claims. Mark missing features N/A.
Only measure self-learning on a released client that supports it, in separate opt-in and off profiles with identical
training tasks followed by independently generated held-out tasks. Exclude exact-answer replay. Record extra training cost.
Do not generalize a capability probe to model quality. No private backend or private learning material enters this comparison.
