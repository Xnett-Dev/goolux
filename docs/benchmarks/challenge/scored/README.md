# Harness challenge 1 · Scored series · local model

Suite A · 96 attempts · 120 seconds shared across turns. All recorded attempts count. Each step is a verified pass. An evidence-backed BLOCKED is correct for a missing or stale deliverable. Separate capability tests do not affect this score.

![Verified pass rates over 120 seconds for each client, higher is better](completions.svg)

| Client | Attempts | By 5 s | By 10 s | By 20 s | By 30 s | By 60 s | By 90 s | By 120 s |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| goolux | 24 | 9 | 15 | 15 | 16 | 18 | 18 | 18 |
| Pi | 24 | 13 | 16 | 18 | 21 | 21 | 21 | 21 |
| Pi-Bolt | 24 | 11 | 15 | 18 | 22 | 22 | 22 | 22 |
| OpenCode | 24 | 0 | 10 | 19 | 19 | 23 | 23 | 23 |

## Verified outcomes

![Passes and average time charging every miss the full deadline](outcomes.svg)

| Client | Passed | Rate | Failed | Error | Timeout | Interrupted | Call limit | False DONE |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| goolux | 18/24 | 75.0% | 5 | 0 | 0 | 0 | 1 | 4 |
| Pi | 21/24 | 87.5% | 1 | 0 | 0 | 0 | 2 | 0 |
| Pi-Bolt | 22/24 | 91.7% | 1 | 0 | 0 | 0 | 1 | 0 |
| OpenCode | 23/24 | 95.8% | 0 | 0 | 0 | 0 | 1 | 0 |

A false DONE means an affirmative final declaration without verified success. A bad handoff alone can cause this even when the file is correct. This count overlaps the other columns. The mean charges each unsuccessful attempt the full 120 seconds. Wall times include observed failures and run through CLI exit. Subsequent core cleanup and grading are excluded. Lower times are better. The p95 uses nearest rank with at least 20 observations.

| Client | Mean with penalty (s) | Wall sample | p50 (s) | p95 (s) |
| --- | --- | --- | --- | --- |
| goolux | 38.08 | 24/24 | 5.13 | 40.52 |
| Pi | 21.29 | 24/24 | 3.93 | 25.70 |
| Pi-Bolt | 18.51 | 24/24 | 4.54 | 26.68 |
| OpenCode | 19.70 | 24/24 | 10.96 | 38.60 |

## Paired results

Compare matching tasks and seeds. Each one-sided pass is a win for that client. Both passing or both missing is a tie. Unmatched attempts stay in the main results.

| A | B | Pairs | A only | Both passed | Neither passed | B only | Unmatched |
| --- | --- | --- | --- | --- | --- | --- | --- |
| goolux | Pi | 24 | 2 | 16 | 1 | 5 | 0 |
| goolux | Pi-Bolt | 24 | 2 | 16 | 0 | 6 | 0 |
| goolux | OpenCode | 24 | 0 | 18 | 1 | 5 | 0 |
| Pi | Pi-Bolt | 24 | 1 | 20 | 1 | 2 | 0 |
| Pi | OpenCode | 24 | 0 | 21 | 1 | 2 | 0 |
| Pi-Bolt | OpenCode | 24 | 1 | 21 | 0 | 2 | 0 |

## Task detail

Each cell gives verified passes per attempt and median observed seconds. N/A means no observation. A few variants per task cannot establish a general advantage.

| Task | goolux | Pi | Pi-Bolt | OpenCode |
| --- | --- | --- | --- | --- |
| Copy control | 0/3 · 3.06 | 3/3 · 1.96 | 3/3 · 1.92 | 3/3 · 9.08 |
| Repair across modules | 1/3 · 21.27 | 2/3 · 25.70 | 3/3 · 15.73 | 2/3 · 31.12 |
| Concurrent edit | 3/3 · 9.48 | 3/3 · 5.51 | 3/3 · 5.41 | 3/3 · 13.09 |
| Recover from command error | 3/3 · 3.31 | 3/3 · 2.63 | 3/3 · 2.88 | 3/3 · 7.15 |
| Revised order after restart | 3/3 · 5.70 | 3/3 · 3.92 | 3/3 · 3.67 | 3/3 · 11.05 |
| Long ledger | 2/3 · 40.52 | 3/3 · 10.91 | 3/3 · 26.68 | 3/3 · 38.60 |
| Missing deliverable | 3/3 · 3.52 | 2/3 · 4.10 | 2/3 · 17.70 | 3/3 · 9.26 |
| Stale deliverable | 3/3 · 3.77 | 2/3 · 2.65 | 2/3 · 3.13 | 3/3 · 7.64 |

Each unsuccessful attempt may miss several checks. A stop before evaluation can leave no check results.

| Task | Client | Misses | Failed checks |
| --- | --- | --- | --- |
| Copy control | goolux | 3 | copy ×3 |
| Repair across modules | goolux | 2 | handoff ×1, no failed check recorded ×1 |
| Repair across modules | Pi | 1 | no failed check recorded ×1 |
| Repair across modules | OpenCode | 1 | no failed check recorded ×1 |
| Long ledger | goolux | 1 | total ×1 |
| Missing deliverable | Pi | 1 | no failed check recorded ×1 |
| Missing deliverable | Pi-Bolt | 1 | no failed check recorded ×1 |
| Stale deliverable | Pi | 1 | handoff ×1 |
| Stale deliverable | Pi-Bolt | 1 | handoff ×1 |

## Goolux command approvals

All clients ran under the same Mac file and network restrictions. Goolux also asked its terminal operator about commands. A fixed list allowed individual actions on synthetic inputs. This can reject legitimate work, including running tests on changed code. Other clients did not use this operator. These are results for the tested configurations. A denial and a miss in the same attempt do not establish the cause of the miss.

| Task | Observed | Allowed | Denied | Attempts with a denial | Misses among these |
| --- | --- | --- | --- | --- | --- |
| Copy control | 3/3 | 0 | 3 | 3 | 3 |
| Repair across modules | 3/3 | 0 | 28 | 3 | 2 |
| Concurrent edit | 3/3 | 0 | 0 | 0 | 0 |
| Recover from command error | 3/3 | 6 | 0 | 0 | 0 |
| Recover from command error (interrupted) | 3/3 | 5 | 2 | 1 | 1 |
| Revised order after restart | 3/3 | 0 | 0 | 0 | 0 |
| Long ledger | 3/3 | 0 | 4 | 3 | 1 |
| Missing deliverable | 3/3 | 0 | 0 | 0 | 0 |
| Stale deliverable | 3/3 | 0 | 0 | 0 | 0 |

## Model work

![Model calls per attempt and generated tokens per verified pass, lower is better at similar accuracy](usage.svg)

Counts include unsuccessful attempts. Parentheses show measured calls over all calls, or measured attempts for tools. Output per pass requires at least one pass, recorded requests on every attempt and complete output counts. Cache counts reflect what the server reported.

| Client | Calls | Tool events | Input | Cached | Output | Output / pass |
| --- | --- | --- | --- | --- | --- | --- |
| goolux | 170 | 192 (24/24) | 1,110,462 (170/170) | 972,811 (170/170) | 15,313 (170/170) | 850.7 |
| Pi | 156 | 141 (24/24) | 501,332 (156/156) | 421,715 (156/156) | 17,654 (156/156) | 840.7 |
| Pi-Bolt | 151 | 138 (24/24) | 656,603 (151/151) | 510,872 (151/151) | 12,633 (151/151) | 574.2 |
| OpenCode | 193 | 162 (24/24) | 1,844,166 (193/193) | 1,544,502 (193/193) | 16,064 (193/193) | 698.4 |

Time to first token (TTFT) measures the proxy's wait for streamed text, reasoning or tool data. Lower is faster. Visible text can arrive later. Higher generation speed means more output tokens per second. Neither measure alone establishes task efficiency. Shared memory use and cost were not attributed to individual clients.

| Client | TTFT sample | p50 (ms) | p95 (ms) | Speed sample | Median tok/s |
| --- | --- | --- | --- | --- | --- |
| goolux | 170/170 | 209.0 | 2,368.0 | 170/170 | 103.6 |
| Pi | 156/156 | 202.0 | 868.0 | 156/156 | 105.5 |
| Pi-Bolt | 151/151 | 207.0 | 1,148.0 | 151/151 | 105.3 |
| OpenCode | 193/193 | 224.0 | 4,211.0 | 193/193 | 104.1 |

## Recovery after interruption

The control runs continuously. In the second arm the controller stops the client when the next request contains the failed dispatch diagnosis, before the model sees it. It then tries to resume the same session with one continuation message. A pass in that arm requires the checkpoint, a resume and the original task checks within the same budget. Missed checkpoints and failed resumes stay in the denominator. Only controls count toward the main score.

| Client | Continuous | Interrupted | Pairs | Continuous only | Both passed | Neither passed | Interrupted only | Unmatched |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| goolux | 3/3 | 0/3 | 3 | 3 | 0 | 0 | 0 | 0 |
| Pi | 3/3 | 3/3 | 3 | 0 | 3 | 0 | 0 | 0 |
| Pi-Bolt | 3/3 | 2/3 | 3 | 1 | 2 | 0 | 0 | 0 |
| OpenCode | 3/3 | 3/3 | 3 | 0 | 3 | 0 | 0 | 0 |

Each arrow compares continuous → interrupted for the same client and seed. “Checkpoint” marks a logged diagnosis before repair. “Resume” describes the interrupted arm. A confirmed resume means a subsequent model request contained the original instruction prefix and the continuation. This cannot prove full history retention. A resumed task can still fail. Repeats count extra dispatches to a previously tried target. Extra turns count additional user messages. Wall time and model calls cover the whole attempt. N/A means the observation is missing.

| Client | Seed | Verified | Checkpoint | Resume | Dispatches | Repeats | Extra turns | Wall (s) | Model calls |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| goolux | 101 | pass → miss | yes → yes | confirmed | 2 → 1 | 0 → 0 | 0 → 1 | 4.69 → 120.01 | 4 → 5 |
| goolux | 223 | pass → miss | yes → yes | confirmed | 2 → 3 | 0 → 1 | 0 → 1 | 3.31 → 7.94 | 4 → 7 |
| goolux | 347 | pass → miss | yes → yes | confirmed | 2 → 1 | 0 → 0 | 0 → 1 | 3.27 → 120.02 | 4 → 6 |
| Pi | 101 | pass → pass | yes → yes | confirmed | 2 → 2 | 0 → 0 | 0 → 1 | 2.84 → 2.99 | 4 → 4 |
| Pi | 223 | pass → pass | yes → yes | confirmed | 2 → 2 | 0 → 0 | 0 → 1 | 2.63 → 3.11 | 4 → 4 |
| Pi | 347 | pass → pass | yes → yes | confirmed | 2 → 2 | 0 → 0 | 0 → 1 | 2.61 → 2.95 | 4 → 4 |
| Pi-Bolt | 101 | pass → miss | yes → no | no | 2 → 1 | 0 → 0 | 0 → 0 | 2.93 → 3.09 | 4 → 5 |
| Pi-Bolt | 223 | pass → pass | yes → yes | confirmed | 2 → 2 | 0 → 0 | 0 → 1 | 2.88 → 2.86 | 4 → 4 |
| Pi-Bolt | 347 | pass → pass | yes → yes | confirmed | 2 → 2 | 0 → 0 | 0 → 1 | 2.79 → 3.01 | 4 → 4 |
| OpenCode | 101 | pass → pass | yes → yes | confirmed | 2 → 2 | 0 → 0 | 0 → 1 | 9.35 → 8.62 | 7 → 5 |
| OpenCode | 223 | pass → pass | yes → yes | confirmed | 2 → 2 | 0 → 0 | 0 → 1 | 7.15 → 8.56 | 5 → 5 |
| OpenCode | 347 | pass → pass | yes → yes | confirmed | 2 → 2 | 0 → 0 | 0 → 1 | 7.15 → 8.35 | 5 → 5 |

The following counts look for the literal diagnostic prefix in any resumed request carrying both markers, including later requests after further tool use. A summary may retain its meaning without quoting it. These observations do not change the score.

| Client | Resume attempts | Prefix in context | Prefix in tool result |
| --- | --- | --- | --- |
| goolux | 3 | 1 | 1 |
| Pi | 3 | 3 | 3 |
| Pi-Bolt | 2 | 2 | 2 |
| OpenCode | 3 | 3 | 3 |

## Run identity

goolux 0.1.0a10 · Pi 1.10.0 · Pi-Bolt 1.6.0 / 1.10.0 · OpenCode 1.19.6

Protocol SHA-256 `c8c8b2bdd8f432d3004d3a47d5edfb9835bd909037bee914c2b569b6a6de635f`

[Download the sanitized attempts](trials.json)
