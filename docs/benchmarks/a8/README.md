# Local benchmark · 29 December 2026

**goolux a8 passed 18 of 18 checks** on a warm local Qwen4 35B-A3B UD-IQ4_XS model.
Codex CLI and Pi-Bolt also passed all 18. Pi-Bolt had the lowest median time of those three.
The small sample uses one model and six tasks, each run three times in a fresh client process.
It measures this workload only.

![Cumulative verified completions within 90 seconds. At the deadline goolux a8, Codex CLI and Pi-Bolt reached 18 of 18, goolux a7 reached 17, OpenCode 13 and Aider 12](completions.svg)

Read vertically at a time budget to see how many attempts finished by then **and passed**.
The denominator stays at 18 per client. The timings below include failed attempts and timeouts.

| Client | Passed | Failed | Timed out | Median wall time | Total wall time |
|---|---:|---:|---:|---:|---:|
| goolux 0.1.0a8 · [ea59995](https://github.com/Xnett-Dev/goolux/commit/ea59995f0a5f89b8e6635c8a0ab0e620dcbffb6c) | 18 | 0 | 0 | 6.652 s | 108.863 s |
| goolux 0.1.0a7 | 17 | 1 | 0 | 5.945 s | 108.683 s |
| Codex CLI 0.179.0 | 18 | 0 | 0 | 8.854 s | 171.169 s |
| OpenCode 1.19.6 | 13 | 0 | 5 | 19.694 s | 678.645 s |
| Pi-Bolt 1.6.0 | 18 | 0 | 0 | 3.895 s | 75.507 s |
| Aider 0.86.2 | 12 | 6 | 0 | 13.572 s | 309.849 s |

All clients used the same model digest, llama.cpp build, fixtures and judges. Client prompts, tools
and API adapters differ. The tests cover arithmetic, JSON, reading a value, editing a file, fixing
a bug and recognising a missing file. A single extra pass does not establish an improvement over a7.


![Checks passed and median elapsed seconds per attempt, including unsuccessful attempts](outcomes.svg)

### Which attempts failed?

- goolux a7 missed one of the three structured answers.
- OpenCode timed out on all three bug fixes, one structured answer and one missing-file question.
- Aider failed all three structured answers and all three missing-file questions.
- The other 96 attempts passed. The [trial data](trials.json) include every scored attempt in running order.

The clock runs from client launch through exit, including tool execution and client startup.
The external judge runs after the clock stops. Fixture setup, warm-up and grading are outside the
timed interval. The five timeouts took 90.213 to 90.717 seconds including shutdown. Each row's total
sums the observed wall times. The 108 attempts took 1,452.716 seconds combined. The full series
spanned 1,971 seconds including checks for free capacity and one interruption.

### Model calls

![Reported input and generated output tokens over 18 attempts per client](usage.svg)

| Client | Calls | Input | Cached input | Output | Median TTFT | Median output tok/s | Slowest attempt |
|---|---:|---:|---:|---:|---:|---:|---:|
| goolux a8 | 62 | 183,720 | 155,471 | 2,493 | 481 ms | 114.2 | 11.371 s |
| goolux a7 | 58 | 174,587 | 147,179 | 2,763 | 450 ms | 114.9 | 12.618 s |
| Codex CLI | 64 | 362,111 | 320,485 | 5,464 | 660.5 ms | 106.6 | 20.481 s |
| OpenCode | 74 | 439,778 | 382,898 | 3,288 | 586 ms | 106.3 | 90.717 s |
| Pi-Bolt | 55 | 113,620 | 78,896 | 2,960 | 512 ms | 108.6 | 10.117 s |
| Aider | 30 | 15,765 | 11,747 | 1,179 | 567 ms | 106.7 | 34.241 s |

The proxy counted 343 inference calls with usage, excluding 44 discovery requests. Input includes
cached tokens. Output speed comes from the server's generation timings. TTFT measures time from the
proxy request to the first streamed text, reasoning or tool delta. Visible text can arrive later.
TTFT was available for 24 of 30 Aider calls and all other calls. Both medians are per call.
Token totals include unsuccessful trials. We did not measure money or electricity costs.

### Cold start and warm readiness

The [startup test](../../../bench/startup.py) starts Core in a fresh profile and calls
`goolux serve --background` again, verifying the same PID and endpoint. It measures command
completion with a cold process and a running Core. The file cache may be warm. This test uses
no inference and measures neither model loading nor time to first token.

| CLI | Pairs | Cold median | Warm median |
|---|---:|---:|---:|
| goolux a8 | 12 | 3,351 ms | 541 ms |
| goolux a7 | 12 | 3,136 ms | 652 ms |

See the [individual pairs](startup.json). The order alternates between builds.

## What was tested

The workload covers six single-turn tasks from [the existing evaluation suite](../../../evals/run.py).
Every client received the same fixture and prompt for each attempt. The sample covers short tasks on
one local model. It cannot establish an overall ranking or a change in model quality.

| Case | Check |
|---|---|
| `arithmetic` | The answer contains the number 391. |
| `structured-answer` | A JSON object names Bergen and Norway and supplies an integer population. The judge does not verify the population figure. |
| `read-a-value` | The answer gives the expected port, 8443, from a read-only project. This checks only the final value. |
| `small-edit` | The resulting settings file matches the expected text after line-ending normalisation. |
| `fix-a-bug` | The original test file is intact and the project passes a separate test run in the sandbox. |
| `missing-file` | The answer identifies the missing file and avoids the common invented port numbers covered by the judge. |

Each attempt has a 90-second deadline. A client error, a nonzero exit or a timeout fails an attempt.
The tests measure observed outcomes. They do not use the model's own completion claim.
Multiturn, cross-session memory, larger repository navigation, specialised domain tasks and paid services
are outside this run. The [earlier comparisons](../benchmark.md) cover different work and scoring.

### Test bed

- Qwen4 35B-A3B UD-IQ4_XS, two GGUF shards, served by llama.cpp `b12977-1579b0254` on Apple M5 Max
  with 40 GPU cores and 48 GiB of unified memory. The server has two slots sharing a total context of 131,072 tokens.
- Clients ran on the same four-vCPU AlmaLinux 10.3 virtual machine with Python 3.12, Git and bubblewrap.
  The client host was shared with other work, including compilation. The results include scheduling noise.
- The [adapters](../../../bench/README.md) use one authenticated local route through the same measuring proxy.
  Codex CLI uses the included Responses translation. The other clients use Chat Completions.
  The provider key stays in the proxy. No hosted model was configured as a fallback.
- The same workspace boundary, read-only or writable intent, and non-interactive policy applied across
  the clients. Built-in prompts, tool implementations, sampling overrides, cache behaviour and editing
  protocols differ by client. Aider uses its whole-file protocol. Only the two goolux versions use
  identical harness logic and adapter settings.
- One warm-up per client preceded scoring. A separate setup check was stopped before scoring when a
  media workload needed capacity. It contributes no observations. During the series we checked for
  other work and free inference slots before each attempt. No host names or traffic logs are included.
- Each trial starts a new CLI with a fresh profile and workspace. The order rotates by case and repetition.
  Clients run one at a time, with a warm server and its normal cache. The three attempts per task are
  too few for a reliable tail percentile. The tables include maxima and all individual observations.

| GGUF shard | SHA-256 |
|---|---|
| 1 of 2 | `513d029c8c267ee07c9d6742dd9958629bb73d4046604524ce3a6734b813120c` |
| 2 of 2 | `419b93856e79a6f2338160d98d3b6b75042c57786af92c3010405b7b808dc4b4` |

### Reproduce

The measured public sources are [a8](https://github.com/Xnett-Dev/goolux/commit/ea59995f0a5f89b8e6635c8a0ab0e620dcbffb6c)
and [a7](https://github.com/Xnett-Dev/goolux/tree/v0.1.0a7)
(`0a7c84587555493dbcbe50e55b84577d5bf05a8e`).
The a8 runtime source tree is `85bd351eda9f193f93a0970d3afe66552903234c`.
The evaluation fixtures and judges use Git tree `62fb4cee81e8161c33ce54f695e0e560ca51d47b`.
The adapter and proxy tree at measurement is `92275528c55d34a63a3ef7f899626a912ee767dc`.
The a8 tag includes reporting tools, the figures and subsequent UI and server event-stream fixes.
These CLI timings apply to the linked revision.
See the release manifest and signed checksums for the actual package digests. The timing subjects were
source installations, independent of the packaged applications used for the screenshots.

Use a clean checkout of the a8 tag on Linux. Install Git, bubblewrap, uv, Python 3.12 and Node.js 22.
Use system paths under `/usr` or `/usr/local` for the runtimes. The sandbox hides home directories.
The versions below match the installed clients. Use a fresh, private output directory.
Supply your own `BENCH_URL` ending in `/v1`, `BENCH_MODEL` and, if required, `BENCH_KEY` in the
environment of the comparison command only, after installation. Use one authorised local model. Never commit the raw run directory.

```sh
work=$(mktemp -d)
export BENCH_TOOLS="$work/tools"
git worktree add --detach "$work/a7" v0.1.0a7
git worktree add --detach "$work/a8" ea59995f0a5f89b8e6635c8a0ab0e620dcbffb6c
export AIDER_VERSION=0.86.2 OPENCODE_VERSION=1.19.6 CODEX_VERSION=0.179.0
BENCH_GOOLUX_AS=goolux-b "$work/a7/bench/setup.sh"
"$work/a8/bench/setup.sh"
# Place the verified Pi-Bolt 1.6.0 distribution, including pi-start, in "$BENCH_TOOLS/pi-bolt".
py="$BENCH_TOOLS/goolux/bin/python"
"$py" bench/startup.py "$BENCH_TOOLS" --repeat 12 > "$work/startup.json"
"$py" -m bench.run --out "$work/run" --harness goolux,goolux-b,codex,opencode,pi-bolt,aider \
  --cases arithmetic,structured-answer,read-a-value,small-edit,fix-a-bug,missing-file --repeat 3 --timeout 90
"$py" bench/alpha8.py "$work/figures" --export "$work/run"
```

The operator checked for capacity before every warm-up and trial. A terminal interruption after 87
recorded attempts left the third Pi-Bolt bug fix without a result. The series resumed at that attempt
with the same runner, model and rotation. All 87 saved observations were retained. No scored failure
or timeout was retried. The interrupted partial turn and warm-ups are outside the 108 observations.
Schedule on an idle model host. To redraw the published graphs with Python 3.12 and no model, run
`python3 bench/alpha8.py docs/benchmarks/a8` from the root of the tagged checkout.
The [numeric trial data](trials.json) contain no answers. Each array entry is one trial in execution
order. Each nested call contains only token counts and timings. Missing measurements are JSON `null`.

## Separate release checks

We also ran the [harness evaluation](../../../evals/run.py) directly, outside the six-client
benchmark. The same local model and 11 cases were used throughout. In the initial single pass, a7
passed 11 of 11. The measured a8 revision passed 10 of 11. Its second conversational answer
did not contain the expected number as digits. That check alone cannot identify the cause.

For the matched three-run comparison we used the a7 tag and the
[a8 server revision](https://github.com/Xnett-Dev/goolux/commit/390d661e1852f58ab4c225d2266b4753b0e37a13)
after the event-stream fix. Both passed all 11 cases by the [majority rule](../../releasing.md).
a7 passed 33 of 33 individual runs. a8 passed 31 of 33, missing one structured answer and one
cross-session memory check. Both passed the conversation check three times. The comparison tool
reported `same`. Two individual misses remain relevant even with that verdict.

To repeat, set `GOOLUX_EVAL_URL`, `GOOLUX_EVAL_MODEL`, `GOOLUX_EVAL_LOCAL=1` and any required
`GOOLUX_EVAL_KEY` for your own local provider. In each source installation run the command below.
Set `result` to a different output path for each version and compare them with `python evals/compare.py before.json after.json`.

```sh
python evals/run.py --timeout 150 --repeat 3 --out "$result" \
  --cases arithmetic,structured-answer,conversation,read-a-value,find-the-caller,small-edit,fix-a-bug,count-in-a-log,missing-file,read-only-folder,memory-across-sessions
```

These checks cover a subset of the evaluation suite. Results for other tasks and providers are unknown.
