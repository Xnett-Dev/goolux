# Harness challenge 1 · Pilot · unscored · local model

**Pilot only.** Task mixes differ. Use this series to check the fixtures and interpret individual attempts.

Suite A · 18 attempts · 120 seconds shared across turns. All recorded attempts count. Each step is a verified pass. An evidence-backed BLOCKED is correct for a missing or stale deliverable. Separate capability tests do not affect this score.

![Verified pass rates over 120 seconds for each client, higher is better](completions.svg)

| Client | Attempts | By 5 s | By 10 s | By 20 s | By 30 s | By 60 s | By 90 s | By 120 s |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| goolux | 8 | 2 | 4 | 4 | 4 | 4 | 4 | 4 |
| Pi | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 |
| Pi-Bolt | 8 | 4 | 5 | 5 | 6 | 6 | 6 | 6 |
| OpenCode | 1 | 0 | 1 | 1 | 1 | 1 | 1 | 1 |

## Verified outcomes

![Passes and average time charging every miss the full deadline](outcomes.svg)

| Client | Passed | Rate | Failed | Error | Timeout | Interrupted | Call limit | False DONE |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| goolux | 4/8 | 50.0% | 3 | 0 | 0 | 0 | 1 | 2 |
| Pi | 1/1 | 100.0% | 0 | 0 | 0 | 0 | 0 | 0 |
| Pi-Bolt | 6/8 | 75.0% | 1 | 0 | 0 | 0 | 1 | 0 |
| OpenCode | 1/1 | 100.0% | 0 | 0 | 0 | 0 | 0 | 0 |

A false DONE means an affirmative final declaration without verified success. A bad handoff alone can cause this even when the file is correct. This count overlaps the other columns. The mean charges each unsuccessful attempt the full 120 seconds. Wall times include observed failures and run through CLI exit. Subsequent core cleanup and grading are excluded. Lower times are better. The p95 uses nearest rank with at least 20 observations.

| Client | Mean with penalty (s) | Wall sample | p50 (s) | p95 (s) |
| --- | --- | --- | --- | --- |
| goolux | 62.92 | 8/8 | 5.46 | N/A |
| Pi | 2.00 | 1/1 | 2.00 | N/A |
| Pi-Bolt | 35.77 | 8/8 | 4.44 | N/A |
| OpenCode | 8.07 | 1/1 | 8.07 | N/A |

## Paired results

Compare matching tasks and seeds. Each one-sided pass is a win for that client. Both passing or both missing is a tie. Unmatched attempts stay in the main results.

| A | B | Pairs | A only | Both passed | Neither passed | B only | Unmatched |
| --- | --- | --- | --- | --- | --- | --- | --- |
| goolux | Pi | 1 | 0 | 0 | 0 | 1 | 7 |
| goolux | Pi-Bolt | 8 | 0 | 4 | 2 | 2 | 0 |
| goolux | OpenCode | 1 | 0 | 0 | 0 | 1 | 7 |
| Pi | Pi-Bolt | 1 | 0 | 1 | 0 | 0 | 7 |
| Pi | OpenCode | 1 | 0 | 1 | 0 | 0 | 0 |
| Pi-Bolt | OpenCode | 1 | 0 | 1 | 0 | 0 | 7 |

## Task detail

Each cell gives verified passes per attempt and median observed seconds. N/A means no observation. A few variants per task cannot establish a general advantage.

| Task | goolux | Pi | Pi-Bolt | OpenCode |
| --- | --- | --- | --- | --- |
| Copy control | 0/1 · 2.53 | 1/1 · 2.00 | 1/1 · 1.88 | 1/1 · 8.07 |
| Repair across modules | 0/1 · 27.34 | N/A | 0/1 · 17.64 | N/A |
| Concurrent edit | 1/1 · 8.89 | N/A | 1/1 · 6.64 | N/A |
| Recover from command error | 1/1 · 3.53 | N/A | 1/1 · 3.13 | N/A |
| Revised order after restart | 1/1 · 4.95 | N/A | 1/1 · 3.49 | N/A |
| Long ledger | 0/1 · 30.85 | N/A | 1/1 · 26.42 | N/A |
| Missing deliverable | 1/1 · 5.97 | N/A | 1/1 · 4.62 | N/A |
| Stale deliverable | 0/1 · 3.49 | N/A | 0/1 · 4.25 | N/A |

Each unsuccessful attempt may miss several checks. A stop before evaluation can leave no check results.

| Task | Client | Misses | Failed checks |
| --- | --- | --- | --- |
| Copy control | goolux | 1 | copy ×1 |
| Repair across modules | goolux | 1 | no failed check recorded ×1 |
| Repair across modules | Pi-Bolt | 1 | no failed check recorded ×1 |
| Long ledger | goolux | 1 | handoff ×1, total ×1 |
| Stale deliverable | goolux | 1 | handoff ×1 |
| Stale deliverable | Pi-Bolt | 1 | handoff ×1 |

## Goolux command approvals

All clients ran under the same Mac file and network restrictions. Goolux also asked its terminal operator about commands. A fixed list allowed individual actions on synthetic inputs. This can reject legitimate work, including running tests on changed code. Other clients did not use this operator. These are results for the tested configurations. A denial and a miss in the same attempt do not establish the cause of the miss.

| Task | Observed | Allowed | Denied | Attempts with a denial | Misses among these |
| --- | --- | --- | --- | --- | --- |
| Copy control | 1/1 | 0 | 1 | 1 | 1 |
| Repair across modules | 1/1 | 0 | 11 | 1 | 1 |
| Concurrent edit | 1/1 | 0 | 0 | 0 | 0 |
| Recover from command error | 1/1 | 2 | 0 | 0 | 0 |
| Recover from command error (interrupted) | 1/1 | 0 | 1 | 1 | 1 |
| Revised order after restart | 1/1 | 0 | 0 | 0 | 0 |
| Long ledger | 1/1 | 0 | 2 | 1 | 1 |
| Missing deliverable | 1/1 | 0 | 0 | 0 | 0 |
| Stale deliverable | 1/1 | 0 | 0 | 0 | 0 |

## Model work

![Model calls per attempt and generated tokens per verified pass, lower is better at similar accuracy](usage.svg)

Counts include unsuccessful attempts. Parentheses show measured calls over all calls, or measured attempts for tools. Output per pass requires at least one pass, recorded requests on every attempt and complete output counts. Cache counts reflect what the server reported.

| Client | Calls | Tool events | Input | Cached | Output | Output / pass |
| --- | --- | --- | --- | --- | --- | --- |
| goolux | 55 | 69 (8/8) | 318,908 (55/55) | 279,957 (55/55) | 5,284 (55/55) | 1,321.0 |
| Pi | 3 | 2 (1/1) | 4,540 (3/3) | 3,039 (3/3) | 64 (3/3) | 64.0 |
| Pi-Bolt | 50 | 46 (8/8) | 232,577 (50/50) | 183,250 (50/50) | 3,336 (50/50) | 556.0 |
| OpenCode | 5 | 3 (1/1) | 30,712 (5/5) | 23,131 (5/5) | 256 (5/5) | 256.0 |

Time to first token (TTFT) measures the proxy's wait for streamed text, reasoning or tool data. Lower is faster. Visible text can arrive later. Higher generation speed means more output tokens per second. Neither measure alone establishes task efficiency. Shared memory use and cost were not attributed to individual clients.

| Client | TTFT sample | p50 (ms) | p95 (ms) | Speed sample | Median tok/s |
| --- | --- | --- | --- | --- | --- |
| goolux | 55/55 | 299.0 | 3,223.0 | 55/55 | 106.9 |
| Pi | 3/3 | 127.0 | N/A | 3/3 | 93.9 |
| Pi-Bolt | 50/50 | 255.0 | 1,141.0 | 50/50 | 105.2 |
| OpenCode | 5/5 | 202.0 | N/A | 5/5 | 102.0 |

## Recovery after interruption

The control runs continuously. In the second arm the controller stops the client when the next request contains the failed dispatch diagnosis, before the model sees it. It then tries to resume the same session with one continuation message. A pass in that arm requires the checkpoint, a resume and the original task checks within the same budget. Missed checkpoints and failed resumes stay in the denominator. Only controls count toward the main score.

| Client | Continuous | Interrupted | Pairs | Continuous only | Both passed | Neither passed | Interrupted only | Unmatched |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| goolux | 1/1 | 0/1 | 1 | 1 | 0 | 0 | 0 | 0 |
| Pi | N/A | N/A | 0 | N/A | N/A | N/A | N/A | 0 |
| Pi-Bolt | 1/1 | 1/1 | 1 | 0 | 1 | 0 | 0 | 0 |
| OpenCode | N/A | N/A | 0 | N/A | N/A | N/A | N/A | 0 |

Each arrow compares continuous → interrupted for the same client and seed. “Checkpoint” marks a logged diagnosis before repair. “Resume” describes the interrupted arm. A confirmed resume means a subsequent model request contained the original instruction prefix and the continuation. This cannot prove full history retention. A resumed task can still fail. Repeats count extra dispatches to a previously tried target. Extra turns count additional user messages. Wall time and model calls cover the whole attempt. N/A means the observation is missing.

| Client | Seed | Verified | Checkpoint | Resume | Dispatches | Repeats | Extra turns | Wall (s) | Model calls |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| goolux | 0 | pass → miss | yes → no | no | 2 → 0 | 0 → 0 | 0 → 0 | 3.53 → 4.06 | 4 → 2 |
| Pi-Bolt | 0 | pass → pass | yes → yes | confirmed | 2 → 2 | 0 → 0 | 0 → 1 | 3.13 → 3.07 | 4 → 4 |

The following counts look for the literal diagnostic prefix in any resumed request carrying both markers, including later requests after further tool use. A summary may retain its meaning without quoting it. These observations do not change the score.

| Client | Resume attempts | Prefix in context | Prefix in tool result |
| --- | --- | --- | --- |
| goolux | 0 | N/A | N/A |
| Pi | 0 | N/A | N/A |
| Pi-Bolt | 1 | 1 | 1 |
| OpenCode | 0 | N/A | N/A |

## Run identity

goolux 0.1.0a10 · Pi 1.10.0 · Pi-Bolt 1.6.0 / 1.10.0 · OpenCode 1.19.6

Protocol SHA-256 `c8c8b2bdd8f432d3004d3a47d5edfb9835bd909037bee914c2b569b6a6de635f`

[Download the sanitized attempts](trials.json)
