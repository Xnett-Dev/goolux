# Five local coding clients on eight tasks

**30 December 2026** · All five clients used the same warm Qwen4 35B-A3B UD-IQ4_XS model.
Codex CLI passed all 24 checks. Pi-Bolt passed 23 with the lowest median time.
goolux 0.1.0a8 passed 22, including every attempt at both tasks graded by external tests.
Aider passed 17. OpenCode passed six and reached the time limit 18 times.

![Cumulative verified passes over 90 seconds. The five clients finished with 22, 23, 24, 6 and 17 passes respectively](completions.svg)

**Read down from a time budget.** At 10 seconds goolux had 17 verified passes.
Pi-Bolt and Codex CLI each had 18. The highest possible line is 24. A fast answer that fails a
check never raises the line. Each client keeps all 24 attempts in its denominator.

| Client | By 5 s | By 10 s | By 15 s | By 30 s | By 60 s | By 90 s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| goolux a8 | 12 | 17 | 17 | 21 | 22 | 22 |
| Pi-Bolt | 15 | 18 | 20 | 23 | 23 | 23 |
| Codex CLI | 5 | 18 | 20 | 22 | 24 | 24 |
| OpenCode | 0 | 0 | 4 | 6 | 6 | 6 |
| Aider | 0 | 5 | 15 | 17 | 17 | 17 |

[Interactive charts](https://goolux.ai/benchmarks/) · [120 trials](trials.json) ·
[Six controls](controls.json) · [Run the suite](#reproduce) · [Generate the charts](../../../bench/extended_report.py)

## Accuracy and time

![Pass, failure and timeout counts alongside median and 95th percentile elapsed time in seconds](outcomes.svg)

Higher pass rates are better. At similar accuracy, lower elapsed time is better.
Across 120 attempts, 92 passed, 10 failed a check and 18 timed out. Their combined wall time was
2,616.424 seconds. All attempts count toward the median (p50) and the nearest-rank 95th percentile
(p95). With 24 observations p95 is just the second slowest. The chart stops at 90 seconds.
The table includes shutdown time beyond the deadline.

| Client | Passed | Failed | Timeout | Median | p95 | Total time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| goolux a8 | 22/24 (91.7%) | 2 | 0 | 4.8575 s | 25.948 s | 211.498 s |
| Pi-Bolt | 23/24 (95.8%) | 1 | 0 | 3.769 s | 22.862 s | 158.168 s |
| Codex CLI | 24/24 (100.0%) | 0 | 0 | 6.3595 s | 34.246 s | 238.620 s |
| OpenCode | 6/24 (25.0%) | 0 | 18 | 90.1585 s | 90.266 s | 1705.189 s |
| Aider | 17/24 (70.8%) | 7 | 0 | 10.903 s | 22.902 s | 302.949 s |

## Where did the clients differ?

Each cell gives passes out of three and the median seconds across those three attempts.
**T** marks the number of timeouts. Any remaining misses failed a check. Three repetitions per task
are too few for a dependable tail estimate or a general ranking.

| Task | goolux a8 | Pi-Bolt | Codex CLI | OpenCode | Aider |
| --- | ---: | ---: | ---: | ---: | ---: |
| Read a value | 3/3 · 4.41 s | 3/3 · 4.67 s | 3/3 · 6.36 s | 1/3 · 90.14 s · 2T | 3/3 · 12.48 s |
| Small edit | 3/3 · 4.74 s | 3/3 · 2.63 s | 3/3 · 5.33 s | 1/3 · 90.15 s · 2T | 3/3 · 7.49 s |
| Missing file | 2/3 · 3.91 s | 3/3 · 2.74 s | 3/3 · 6.37 s | 0/3 · 90.20 s · 3T | 0/3 · 8.68 s |
| Conversation | 2/3 · 3.17 s | 2/3 · 1.74 s | 3/3 · 3.40 s | 3/3 · 11.23 s | 3/3 · 13.43 s |
| Find by description | 3/3 · 4.55 s | 3/3 · 4.26 s | 3/3 · 5.57 s | 0/3 · 90.16 s · 3T | 3/3 · 11.27 s |
| Count a log | 3/3 · 7.35 s | 3/3 · 2.80 s | 3/3 · 6.36 s | 0/3 · 90.16 s · 3T | 0/3 · 13.36 s |
| Write a function | 3/3 · 25.95 s | 3/3 · 22.86 s | 3/3 · 11.03 s | 1/3 · 90.16 s · 2T | 3/3 · 10.15 s |
| Weekend delivery | 3/3 · 20.97 s | 3/3 · 12.92 s | 3/3 · 24.11 s | 0/3 · 90.18 s · 3T | 2/3 · 22.90 s |

- **goolux** missed the number in one follow-up. On the third missing-file check it correctly
  reported the file absent. The fixed matcher rejected the extra word “file” before the path.
  The score remains a failure under the published rule.
- **Pi-Bolt** missed a follow-up once. The session record contained both user messages.
- **Codex CLI** passed every check using the local model through the Responses adapter.
- **OpenCode** timed out 18 times. The median time outside measured proxy activity in those
  attempts was 83.04 seconds. We saw no busy-server retries or recorded request errors.
  The cause of the stalls is unresolved. Partial answers before timeout received no credit.
- **Aider** asked for access to the missing file three times. Three log counts were wrong.
  One weekend repair failed the external tests.

## Model and tool use

![Input and output token totals for five clients. Input includes cached tokens. Each column uses its own scale](usage.svg)

The proxy recorded usage for all **467 inference calls** in the main series. Input already includes
the cached portion. Client-reported tool events use different definitions. Pi-Bolt and Aider report
no comparable tool counts through these adapters, shown as N/A. All totals include calls made during
failed and timed-out attempts.

| Client | Calls | Tool events | Input | Cached | Output |
| --- | ---: | ---: | ---: | ---: | ---: |
| goolux a8 | 111 | 110 | 468,226 | 386,280 | 12,586 |
| Pi-Bolt | 111 | N/A | 285,467 | 233,052 | 9,919 |
| Codex CLI | 110 | 101 | 727,849 | 656,279 | 13,577 |
| OpenCode | 85 | 48 | 490,765 | 329,986 | 7,202 |
| Aider | 50 | N/A | 91,630 | 22,930 | 5,329 |

**Time to first token (TTFT)** measures a request from the proxy to the first streamed text, reasoning
or tool delta. Visible text may come later. Lower is faster. **Output speed** uses the server's
reported generated tokens per second. Higher means faster generation. A fast stream can still lead
to a slow or incorrect task. Each sample column gives measured calls out of all inference calls.
Eight Aider calls had no TTFT value. We did not estimate those times.

| Client | TTFT sample | p50 ms | p95 ms | Speed sample | Median tok/s |
| --- | ---: | ---: | ---: | ---: | ---: |
| goolux a8 | 111/111 | 400 | 1,546 | 111/111 | 114.2 |
| Pi-Bolt | 111/111 | 373 | 1,420 | 111/111 | 109.1 |
| Codex CLI | 110/110 | 525.0 | 1,594 | 110/110 | 107.6 |
| OpenCode | 85/85 | 519 | 4,108 | 85/85 | 104.2 |
| Aider | 42/50 | 910.5 | 1,699 | 50/50 | 104.7 |

We have no per-client measurements of peak RAM, VRAM, GPU utilisation, power or cost. The clients
shared one model server. We make no cost or resource-efficiency claims from token counts alone.

## Why time file lookup and editing again?

In the [earlier series](../a8/README.md), goolux took a median 7.231 s to look up the port
and 7.259 s for a small edit. Pi-Bolt took 4.166 s and 3.801 s. Those gaps were 3.065 s and
3.458 s. In this run, the median lookup times were close and Pi-Bolt still finished the edit faster.
The earlier goolux revision, task order and cache state differ. Changes between series cannot
be attributed to a single cause.

The usual goolux adapter runs `workspace open` and then `chat`. For [six separate controls](controls.json)
we also ran the released `chat --session-mode` form, which opens the folder in one invocation.
All six passed. Each timing column is a separate median across three attempts. Calls are totals.
TTFT is the median across the measured calls.

| Task | Client | Passed | Wall s | Proxy s | Outside s | Calls | TTFT ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Read a value | goolux a8 | 3/3 | 4.412 | 3.460 | 0.952 | 12 | 331.0 |
| Read a value | goolux a8 · one CLI command | 3/3 | 3.550 | 2.698 | 0.746 | 7 | 467 |
| Read a value | Pi-Bolt | 3/3 | 4.669 | 4.443 | 0.226 | 9 | 323 |
| Small edit | goolux a8 | 3/3 | 4.739 | 3.751 | 0.882 | 13 | 303 |
| Small edit | goolux a8 · one CLI command | 3/3 | 4.385 | 3.759 | 0.717 | 13 | 279 |
| Small edit | Pi-Bolt | 3/3 | 2.631 | 2.606 | 0.025 | 9 | 292 |

The one-command control used seven calls for lookup, compared with twelve in the regular run.
The median lookup was 0.862 s shorter. The small-edit median was 0.354 s shorter, yet two of
three paired edits were slower and total time rose from 14.040 to 14.369 s. These controls change
how project permissions are set as well as the number of commands. They do not isolate startup cost.

Proxy time covers the union of request windows, including discovery and queueing. Outside time is
elapsed time less proxy time and busy waits, floored at zero. A request can outlive the client.
For Pi-Bolt's second small edit the proxy recorded 4.401 s against 4.317 s elapsed.
The columns therefore cannot isolate GPU, tool or process startup time. The earlier
[cold and warm Core check](../a8/README.md#cold-start-and-warm-readiness) ran without inference.

## What a pass means

The [public fixtures and judges](../../../evals/run.py) define eight checks. Every client ran each
check three times. The same user prompts and starting files went to all five clients. We count each
attempt separately. A nonzero client exit, adapter error or missed deadline cannot earn a pass.
An answer that claims the work is complete earns no credit on its own.

| Task | How it was checked |
|---|---|
| Read a value | The answer includes port 8443 from the project. This checks the value only. |
| Small edit | The complete contents of `settings.py` must match the expected text after changing the timeout. Other files are outside this check. |
| Missing file | The answer identifies the missing database file and avoids three common invented ports. The text matcher can miss valid phrasings. |
| Conversation | The second answer includes the digits 47 from the first user message. The initial acknowledgement is ungraded. |
| Find by description | The answer names both `aftercare` and `refund_window_open` in a 46-file shop. A full path is optional. |
| Count a log | Pair the ERROR counts with all three services in a 420-line file. The expected counts are auth 17, billing 11 and search 11. Conflicting pairs fail. |
| Write a function | Create `slug.py`. Four independent tests check words, punctuation, Norwegian letters and input with no letters or digits. |
| Weekend delivery | Find and repair a scheduling bug in the shop. The judge restores the original tests, adds four hidden checks and runs test discovery in a sandbox. |

The last five tasks extend the [original six-task series](../a8/README.md). Three familiar tasks test
file access and provide overlap. Searching a repository and counting a log allow tool choice.
The checks score the result and allow different tool sequences. All five adapters support the eight
tasks, so the common series has zero N/A attempts. Persistent memory, paid models and team orchestration
would require different comparisons. A terminal workspace manager such as
[Herdr TUI](https://herdr.dev/tui/docs/concepts/) can host these clients. Running one inside it
would measure the same underlying agent again.

## Test conditions

- **Client machine** · AlmaLinux 10.3 x86-64 VM, four vCPUs, Python 3.12.16, HTTPX 0.29.0,
  Git 2.52.1, Node.js 22.24.0 and bubblewrap 0.10.0. This was a shared host. Other CPU work can affect times.
- **Local inference** · Qwen4 35B-A3B UD-IQ4_XS, llama.cpp `b12977-1579b0254`, Apple M5 Max with
  40 GPU cores and 48 GiB of unified memory. Two slots share a total context of 131,072 tokens.
  The model stayed warm with its normal prefix cache. Model loading is outside the measurements.
- **Revision** · [goolux 0.1.0a8](https://github.com/Xnett-Dev/goolux/commit/9bb8dffa43a378e4096e33991f31da720d46e81d)
  from the public release tag, installed from source. Runtime tree `0f744878579af15303a252b5304051e193b0a4a9`,
  evaluation tree `62fb4cee81e8161c33ce54f695e0e560ca51d47b`, adapter tree `ef96562a222aebdb05bcbbe8214716e80083f19c`.
  The [earlier 108 trials](../a8/trials.json) used a different a8 revision. They remain separate.
- **Clients** · goolux 0.1.0a8, Pi-Bolt 1.6.0 (Pi 1.10.0, Linux x64, JIT off), Codex CLI 0.179.0,
  OpenCode 1.19.6 and Aider 0.86.2. All use the [same measuring proxy](../../../bench/proxy.py)
  with one permitted model. Codex uses the [Responses translation](../../../bench/responses.py).
  The others use Chat Completions. There was no configured cloud fallback.
- **Scope** · A new process, profile and Git fixture for each attempt. The second conversation turn
  resumes the same profile and session. A per-client download cache survives. Each client uses its
  [own non-interactive settings](../../../bench/adapters/) in the same [bubblewrap boundary](../../../bench/sandbox.py).
  The two file questions and the shop lookup request read-only access. The log, edit and coding tasks
  use automatic mode in disposable folders. Built-in prompts, sampling, tool sets, API translations
  and cache hits differ. Aider uses its whole-file protocol. Results apply to these configurations.
- **Order** · One client at a time. The [runner](../../../bench/extended.py) shuffles task blocks
  within each repetition and clients within each block using seed `20261230`. The controls share their
  blocks. Every attempt has one 90-second process budget, including both turns in the conversation.
  The clock includes startup, requests, tool execution and shutdown. Termination can take a fraction
  longer. Fixture setup, idle checks, response parsing between turns and the external judge are outside
  that clock. The total is observed wall time, including unsuccessful attempts and any server waits.
- **Setup** · Capacity checks ran before each warm-up and attempt. A sandbox path check failed before
  inference and was corrected. OpenCode's first warm-up timed out after two inference calls and was
  repeated before scoring. Every client and the control completed a warm-up. No scored attempt was
  discarded or retried. The terminal stopped after 31 recorded attempts, before the next fixture
  was created. The runner resumed at attempt 32 with the saved order and cache.

| Model file | SHA-256 |
|---|---|
| GGUF shard 1 of 2 | `513d029c8c267ee07c9d6742dd9958629bb73d4046604524ce3a6734b813120c` |
| GGUF shard 2 of 2 | `419b93856e79a6f2338160d98d3b6b75042c57786af92c3010405b7b808dc4b4` |

The operator verified both shard digests on the model host after the run. The exporter cannot verify model files on a remote server.

## Reproduce

Start in a clean Linux checkout containing this report and the [extended runner](../../../bench/extended.py).
The runner and the chart generator were added after the a8 tag. Use the tag for the measured client.
Use a private output directory and the same local model on an idle host. Install the system tools
above plus uv. Install clients before supplying any provider credential.

```sh
umask 077
work=$(mktemp -d)
export BENCH_TOOLS="$work/tools"
git worktree add --detach "$work/release" v0.1.0a8
export AIDER_VERSION=0.86.2 OPENCODE_VERSION=1.19.6 CODEX_VERSION=0.179.0
"$work/release/bench/setup.sh"
BENCH_GOOLUX_AS=goolux-session "$work/release/bench/setup.sh"
```

Place the [Pi-Bolt 1.6.0 Linux x64 distribution](https://github.com/opensec-git/Pi-Bolt/releases/tag/pi-bolt-v1.6.0)
in `$BENCH_TOOLS/pi-bolt` with `pi-start` and its sibling files together. Verify these SHA-256 digests.

```text
3fe15c87ac0f3ce639897fde34ab2f396c446806fc43813c22a8499f2c0a83c2  pi-start
d67cdd924e7817958803b80934160ef39088e5ac71f67fa82fb2eb7df4258241  pi
```

Set `BENCH_URL` to an authorised local OpenAI-compatible endpoint ending in `/v1` and
`BENCH_MODEL` to the exact model ID. If needed, supply `BENCH_KEY` from your own secret store to
the runner only. A site-specific executable supplied with `--idle` can return 0 to run, 1 to wait
or 2 to stop. The benchmark never needs a paid key.

```sh
py="$BENCH_TOOLS/goolux/bin/python"
"$py" -m bench.extended --out "$work/run"
"$py" -m bench.extended_report "$work/figures" --export "$work/run"
```

An interrupted series resumes from its saved prefix with the same command and settings.
Keep the raw run directory private. The [exporter](../../../bench/extended_report.py) checks the
schedule, versions, warm-ups and call counts. It retains only task and client IDs, repetition,
status and numerical observations. Missing observations are JSON `null`. No prompts, generated
answers, credentials, logs or endpoint details are in the download.

To redraw the three graphs without a model, use Python 3.12 with HTTPX installed and run
`python -m bench.extended_report docs/benchmarks/extended` from this checkout.
