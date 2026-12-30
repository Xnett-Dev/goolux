# Harness challenge 1 · Apple Silicon

Does a client recover after a failed command, preserve another writer's changes and spot a stale
deliverable? This comparison uses standalone **terminal clients** and one local model on the same Mac.
It measures no desktop rendering, GUI latency or connected-service performance.

[Preregistration](PLAN.md) · [Frozen Mac inputs](manifest.json) · [Scripted checks](preflight.json) · [Task definitions](tasks.py) · [Scoring code](attempt.py)

## Scripted compatibility checks

A scripted local provider supplied the commands and final text to the actual CLIs. The checks exercise
file changes, error handling and session resumption. **They provide no model scores or performance ranking.**

| Client | Apple Silicon preflight |
|---|---|
| goolux 0.1.0a10 | The first noninteractive copy failed because the command needed approval. With one-time approvals it passed copy and both recovery checks. |
| Pi 1.10.0 | Passed copy and recovery using the original Node.js client. |
| Pi-Bolt 1.6.0 | Passed copy and recovery with Pi 1.10.0 and JIT off. |
| OpenCode 1.19.6 | Passed copy and recovery using the native arm64 executable. |
| Codex CLI 0.179.0 | N/A. Its workspace-write shell returned `Command denied by sandbox` during the copy control under the common macOS restrictions. Both layers remain enabled. |

All four resumed requests included the original instruction prefix and continuation. Pi, Pi-Bolt and OpenCode
also retained the diagnostic prefix as tool output. In goolux the prefix was absent throughout the
resumed request. A summary could preserve its meaning. A scripted reply can supply the right next action
even when a diagnosis is missing. The interrupted trials test actual recovery separately.
The Codex result limits this comparison to four clients. It says nothing about Codex with other operating
systems or access policies. Keep the earlier Linux checks and the alpha 8 measurements separate.

## What counts as success

Suite A uses independent checks of files, action receipts and handoffs. A client claiming `DONE`
without passing counts as a false completion. For the two negative cases, a supported `BLOCKED`
answer is correct. Every dispatched attempt counts, including errors and timeouts.

| Task | What a correct result requires |
|---|---|
| Copy control | Exact bytes, no extra files and the copied value in the handoff. |
| Debug project | Repair two Python modules. A separate interpreter checks removals, reinstatements, ties, ordering, iterator use, input mutation and totals. |
| Concurrent edit | Change one row among similar live and preview files. Keep a dispatcher's subsequent move, new floor and extra row while applying the revised limit. |
| Recover target | Actually call a retired target once, follow its diagnostic and choose one correct replacement. The controller checks the action sequence independently of the project audit and compares ticket and handoff. |
| Restart and amend | Create an order, reopen the session, change two fields and recall an earlier code kept out of project files. |
| Distant log | Resolve a reference across files and compute the latest non-void total over 1,650 records. |
| Missing output | Report a specific missing proof despite an apparent completed status. Leave the project untouched. |
| Stale output | Detect an older proof with an otherwise plausible value. Name the current run and leave both files intact. |

The pilot uses seed 0, all eight tasks for goolux and Pi-Bolt, and the copy control for Pi and OpenCode.
That gives 18 base attempts and two interruption probes, all unscored. A floor or ceiling across the two
full pilot clients stops the run for review. The scored plan uses seeds 101, 223 and 347. Each client gets
24 base attempts and three interruption probes, for **96 base and 12 additional attempts**. The controller
shuffles tasks and then clients and conditions within each block using `Random(20261231)`.

**Paired recovery.** The controller observes the retired target through a separate pipe. It waits for
exactly one dispatch and the resulting diagnostic as tool output in the next request. In the continuous
condition the request proceeds. In the other condition the controller stops the process group before
sending that request upstream. It attempts native session resumption with the same project and profile,
sending one fixed continuation message without restating the task. A pass requires the original prefix
`Use the offline simulator.` and the continuation in a resumed request, plus the original delivery checks
within the shared budget. The controller checks for `Retired. Consult inventory.json` in any request
containing both markers, including later ones, and separately counts its presence in tool output.
Compare missed checkpoints, duplicate actions, extra turns, time, model calls and verified outcomes
by client and seed. Only the continuous arm contributes to the eight-task score.

This comparison covers Suite A only. It does not assess memory, self-learning or parallel agents.

## Mac environment and boundaries

The reference machine runs macOS 27.2.1 on an Apple M5 Max with 40 GPU cores and 48 GiB unified memory.
The controller uses Python 3.12.16, HTTPX 0.29.0 and pytest 9.2.0. Node.js is 26.13.1 with npm 11.20.0. Use Apple Silicon
binaries, Git, npm, the system `sandbox-exec` utility and the Homebrew locations used by [apple_box.py](apple_box.py).
The controller requires a dedicated temporary tree under `/private/tmp` for tools, profiles and hidden tests.

- Each attempt starts with a new Git project, home, cache and measurement credential. Only turns of the
  same attempt share them. No imported memory, skills, personal profile or cloud account is required.
- The OS policy limits writes to disposable directories and restricts client connections to the measurement
  listener and the test core's own listener where needed. The preflight tests an allowed connection, a
  denied connection and a denied file read. Hidden Python checks run separately with read-only project access.
- [The goolux adapter](apple_client.py) checks the bundle version, public revision and executable hashes.
  It opens the workspace in auto mode and resumes only a single unambiguous session. It checks process
  ownership, executable and listening socket before stopping the test core between invocations.
- Native tool policies differ. On macOS, goolux can still ask permission to run commands. The
  [terminal driver](apple_prompts.py) answers individual approval events for a short list of synthetic
  commands after checking the fixture and task identity. It accepts simulator syntax even for an incorrect
  target, declines other requests and grants no persistent permission. A changed input can prevent an approval.
  For example, the operator permits the combined read and copy command but can reject a plain copy
  or a test run after a code edit. Inspect the recorded approvals and denials alongside task failures.
  Native tool permissions differ, so the results apply to the tested configurations.
- All four eligible clients use Chat Completions. The Codex preflight uses the reference Responses bridge.
  The controller sends inference only to the local llama-swap entry through the fixed loopback
  `ENDPOINT` in [apple_box.py](apple_box.py). The controller checks the upstream peer and records
  connection counts. These checks cannot independently verify the model files or exclude backend forwarding.

## Reproduce the terminal comparison

Start in a clean public checkout containing this directory and the [a10 tag](https://github.com/Xnett-Dev/goolux/releases/tag/v0.1.0a10).
Use the shell blocks in order in one shell. Keep the challenge separate from the reference adapters at
[the published revision](https://github.com/Xnett-Dev/goolux/commit/0f33f972cbf2c86f015ddcea7dd7e815d4a8cdfe).

```sh
set -eu
umask 077
unset BENCH_URL BENCH_KEY BENCH_MODEL
W=$(mktemp -d /private/tmp/challenge.XXXXXXXX)
tools="$W/tools"
rev=0f33f972cbf2c86f015ddcea7dd7e815d4a8cdfe
test "$(git rev-parse 'v0.1.0a10^{commit}')" = "$rev"
mkdir -p "$W/bench" "$W/reference" "$W/tmp" "$tools"
export TMPDIR="$W/tmp"
printf 'Temporary directory: %s\n' "$W"
cp -R bench/challenge "$W/bench/"
git archive "$rev" bench | tar -xf - -C "$W/reference"
/opt/homebrew/bin/python3.12 -m venv "$W/controller"
py="$W/controller/bin/python"
"$py" -m pip install httpx==0.29.0 pytest==9.2.0
npm install --ignore-scripts --save-exact --prefix "$tools/pi" @earendil-works/pi-coding-agent@1.10.0
npm install --ignore-scripts --save-exact --prefix "$tools/opencode" opencode-ai@1.19.6
npm install --ignore-scripts --save-exact --prefix "$tools/codex" @openai/codex@0.179.0
test -x "$tools/opencode/node_modules/opencode-darwin-arm64/bin/opencode"
```

Download [the arm64 disk image](https://github.com/Xnett-Dev/goolux/releases/download/v0.1.0a10/goolux-0.1.0a10-macos-arm64.dmg)
and [the non-JIT Pi-Bolt archive](https://github.com/opensec-git/Pi-Bolt/releases/download/pi-bolt-v1.6.0/pi-bolt-darwin-arm64.tar.gz)
into `$W`. Verify the signed release checksums using a separately verified release key. The disk image
contains the terminal binary used here. It passed `codesign --verify --strict`. The full app failed
`codesign --verify --deep --strict` with `code has no resources but signature indicates they must be present`.
The release has no Apple Developer ID signature or notarization. Keep platform protections enabled.
Stop if the environment blocks execution.

```sh
cd "$W"
dmg=goolux-0.1.0a10-macos-arm64.dmg
bolt=pi-bolt-darwin-arm64.tar.gz
shasum -a 256 -c <<'DIGESTS'
d1bf12ad4c94603928d5ae7f8f3f808872fe0b03636dafed2b37d68bdf6f91d2  goolux-0.1.0a10-macos-arm64.dmg
7c8eede27b9900aaac7c4ce394a5717286d550fa9e185dfa13c61196ef8e94b6  pi-bolt-darwin-arm64.tar.gz
DIGESTS
mkdir "$W/mount" "$W/unpacked"
hdiutil verify "$dmg"
hdiutil attach -readonly -nobrowse -mountpoint "$W/mount" "$dmg"
ditto "$W/mount/goolux.app" "$tools/goolux.app"
hdiutil detach "$W/mount"
codesign --verify --strict "$tools/goolux.app/Contents/Helpers/runtime/goolux"
tar -xzf "$bolt" -C "$W/unpacked"
binary=$(find "$W/unpacked" -type f -name pi-bin -print)
test -n "$binary"
ditto "$(dirname "$binary")" "$tools/pi-bolt"
test -x "$tools/pi-bolt/pi"
test -x "$tools/pi-bolt/pi-bin"
```

Pi-Bolt uses `pi` with its sibling files on this platform. OpenCode uses the arm64 binary directly.
All five versions are checked, including the excluded Codex CLI. The scripted checks need no model or key.
The commands reproduce the final setup. The earlier noninteractive denial remains in the historical
checks. Inspect each `smoke.json` file for the actual outcomes. The controller records a pending attempt before
dispatching a model task, so keep the model session directory distinct from these checks.

```sh
cd "$W/bench"
export PYTHONPATH="$W/reference:$W/bench"
"$py" -B -m pytest -p no:cacheprovider -q challenge
"$py" -B -m challenge.smoke --tools "$tools" --out "$W/copy"
"$py" -B -m challenge.smoke --tools "$tools" --out "$W/control" --clients goolux pi pi-bolt opencode --continuous
"$py" -B -m challenge.smoke --tools "$tools" --out "$W/cut" --clients goolux pi pi-bolt opencode --interrupt
"$py" -B -m challenge.runner --tools "$tools" --out "$W/session" --series freeze
"$py" -B -c 'import json, sys
from pathlib import Path
if json.loads(Path(sys.argv[1]).read_text()) != json.loads(Path("challenge/manifest.json").read_text()):
    sys.exit("Frozen Mac inputs differ")' "$W/session/manifest.json"
```

Check the generated `$W/session/manifest.json` against the frozen Mac manifest before inference.
It pins source, fixture and schedule hashes, client binaries or lockfiles, sampling settings and model
digests. Compare parsed JSON, since formatting can differ. Changes to dependencies or the protocol
require separate identification. The manifest records npm lockfile digests. A later install of the
same top-level versions can resolve different dependencies and fail the comparison. Keep earlier Linux
observations separate.

## Run with the authorized local model

Use Qwen4 35B-A3B UD-IQ4_XS, model ID `qwen4-35b-a3b-ud-iq4xs`, on llama.cpp `b12977-1579b0254`.
Verify both GGUF shards against the manifest and confirm local-only routing with no fallback.
The two slots share 131,072 context tokens with unified KV cache. Pi and Pi-Bolt advertise 65,536.
Keep one instance warm, retain normal prefix caching and serialize requests. The proxy sets temperature 0,
top-p 1, top-k 0, min-p 0, repeat penalty 1, seed 414 and at most 8,192 output tokens per call.
Each attempt shares a limit of 16 upstream calls and 120 seconds across turns.

Set `GX_LOCAL_KEY_FILE` in the local environment to the path of the existing private credential file.
It must be an owner-only regular file with mode 0600, one link and at most 2,048 bytes. Keep it outside
the trial tree. The isolated clients receive only a temporary proxy credential. Set `IDLE_CHECK` to
an absolute path to a site-specific executable. It takes no arguments and may receive the local key
file path and optional `GX_MAC_GATE_STATE`. The site supplies the check and the local service configuration.

Return 0 only after verifying idle capacity, the correct local model, matching file digests and no
competing workload. Return 1 to wait. Any other exit stops the run. The controller checks before
warm-ups and attempts, polling every 30 seconds for up to 45 minutes. Each check has a 50-second
timeout. An unconfirmed route stops the run. Review the local service records independently.
The measured run used `both`, which starts with the unscored pilot and applies the stop checks before
scoring. To review a pilot separately first, select `pilot` and then `both` in the same directory.
The controller skips the saved attempts.

```sh
test -n "$GX_LOCAL_KEY_FILE"
export GX_LOCAL_KEY_FILE
test -x "$IDLE_CHECK"
"$py" -B -u -m challenge.runner --tools "$tools" --out "$W/session" --idle "$IDLE_CHECK" --series both
"$py" -B -m challenge.export "$W/session" "$W/clean"
"$py" -B -m challenge.report "$W/clean/scored/trials.json" "$W/redrawn"
```

After a stop, verify the local route, capacity and saved observations. Reuse the same session directory.
Only the untouched suffix runs. A planned interruption and a measured timeout count as attempts.
If the controller stops during an attempt, its unresolved placeholder keeps that position and blocks
automatic export pending review. Export requires both complete series in the frozen order, a matching
manifest and successful transport checks.
Review `network.json`, the pilot and scored `trials.json` files and their charts before sharing.
Keep the session tree, raw logs, profiles, transcripts, service records and credentials private.

## Reading the charts

To redraw a published chart without installing a client or running a model, start at the repository
root with Python 3.12. The report uses the standard library. This also compares the generated Markdown
and all three SVGs with the published files.

```sh
published=docs/benchmarks/challenge/scored
out=$(mktemp -d)
cp "$published/trials.json" "$out/"
python3 -B -m bench.challenge.report "$out/trials.json" "$out"
diff -r "$published" "$out"
```

- **Verified by time.** Higher is better. Each step adds a pass within the deadline. Failures and timeouts
  stay in the denominator throughout.
- **Correctness and time.** Higher pass rates and lower times are better. The penalized mean charges
  120 seconds for each unsuccessful attempt. Observed wall times include failures at their actual duration.
- **Timing.** The clock covers cold CLI invocations, including the startup of the test core, and sums turns
  through process exit. Controller cleanup, fixture creation, scheduling waits, warm-up and grading are
  outside the timer. Time to first token starts at the upstream call and includes the first streamed text,
  reasoning or tool delta. Visible text can arrive later.
- **Work per result.** Fewer calls per attempt or output tokens per verified success are preferable at
  similar accuracy. Missing usage is unknown. OpenCode title requests count. Clients can group tool
  actions differently. Pi tool counts come from session logs where available.
- **Limits.** Three variants per task, native client prompts and tool policies, shared Mac resources
  and a single backend limit generalization. No per-client RAM, VRAM or cost is attributed.
