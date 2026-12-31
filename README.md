<p align="center">
  <img src="brand/goolux-banner.svg" alt="goolux" width="760">
</p>

# goolux

**Run an AI assistant on your own computer.** Open a project, ask a question, review a proposed
patch and check the test results before accepting the answer. goolux is an Apache-2.0 project from
[Xnett-Dev](https://github.com/Xnett-Dev). Bring a model server or choose a supported provider.

**[Official website — goolux.ai](https://goolux.ai/)** ·
**[Download 0.1.0a10 for Linux, macOS or Windows](https://github.com/Xnett-Dev/goolux/releases/tag/v0.1.0a10)** ·
**[Desktop demo (35 s)](https://goolux.ai/captures/desktop-a8.mp4)** ·
[Quick start](#quick-start) · [Screenshots](#how-it-looks) · [Benchmarks](#benchmarks) ·
[Security](SECURITY.md) · [Changelog](CHANGELOG.md)

| Start here | What you can do |
|---|---|
| **Desktop** | Choose a model, work in tabs, view a diff and approve individual actions. |
| **Terminal** | Run `goolux` in a project. Split panes, switch sessions and follow running tasks. |
| **CLI** | Run `goolux chat` for one answer. Add `--json` for a stream of events your script can read. |
| **Phone or browser** | [Pair a device](#on-your-phone) with the server on your computer and reopen a conversation. |

## Quick start

**Alpha preview.** Back up your profile and use a project you can restore. Already installed?
Read the [upgrade and rollback guide](docs/installation.md#version-upgrade-and-rollback)
and [migration steps for xnloom](docs/installation.md#upgrading-from-xnloom) before you change packages.

### Desktop previews

| System | Download | Installation |
|---|---|---|
| Apple Silicon Mac | `goolux-0.1.0a10-macos-arm64.dmg` | [macOS guide](docs/macos.md) |
| Windows x64 | `goolux-0.1.0a10-windows-x64.exe` | [Windows guide](docs/windows.md) |

Verify the [signed checksums](docs/installation.md#verify-the-download) first. The Windows EXE lacks
an Authenticode signature. The Mac app lacks Developer ID signing and notarization. Keep SmartScreen
and Gatekeeper enabled. If either blocks installation, wait for a platform-signed build.

### Linux x86-64

For Fedora 45, Debian 13 or Ubuntu 24.04 and 26.04, download the matching **goolux** and
**goolux-desktop** packages. For a terminal-only installation use just **goolux**.
EL10 ships the terminal, CLI and server only.

Download the files for **one** distribution into an empty folder and
[verify the signing key, signature and checksums](docs/installation.md#verify-the-download).
Then run the matching command in that folder.

| Distribution | Install or upgrade |
|---|---|
| Fedora 45 | `sudo dnf install ./goolux-*.fc45.x86_64.rpm` |
| EL10 | `sudo dnf install ./goolux-*.el10.x86_64.rpm` |
| Debian 13 | `sudo apt install ./goolux*.debian13_amd64.deb` |
| Ubuntu 24.04 | `sudo apt install ./goolux*.ubuntu24.04_amd64.deb` |
| Ubuntu 26.04 | `sudo apt install ./goolux*.ubuntu26.04_amd64.deb` |

With a local model server running, set up goolux, check the connection and open a project.

```sh
goolux setup
goolux models
goolux doctor
```

`setup` looks for servers on this computer and asks which ones to add. Models are installed separately.
If you already run Ollama, you can also configure it manually with `goolux provider add ollama`.
Use **Models** in Desktop to select a default or choose a model in a conversation.

Start with a read-only question in an existing project.

```sh
cd my-project
goolux chat --folder . --session-mode read -- "Where are the tests and how do I run them?"
goolux
```

The first command after `cd` applies read-only access to that conversation. The interactive terminal
uses the project's saved permissions. In Desktop, open the same folder and ask for a small change.
Review the proposed diff, decide whether to allow it, then check **How this was answered** for any
test results. A model can answer without verifying a change.

## How it looks

These screenshots come from the signed Fedora 45 candidate for **0.1.0a8**.
Both use a fresh profile and a scripted local model.
The [benchmark](#benchmarks) uses a real model in a separate run.

### Desktop

**[Watch the desktop demo](https://goolux.ai/captures/desktop-a8.mp4)** (0.1.0a8, 35 seconds).
A local Qwen4-35B-A3B model reads `price.txt` and calculates the cost of three items.

[![Watch the demo of the native goolux desktop window in standalone mode with a local model, project actions and a context sidebar](docs/images/goolux-desktop.png)](https://goolux.ai/captures/desktop-a8.mp4)

### Terminal

![The goolux terminal shows the proposed diff to forecast.py and asks for approval before writing](docs/images/goolux-terminal.png)

<details>
<summary>On a paired phone</summary>

<p align="center"><img src="docs/images/goolux-phone.png" alt="Chat on a paired phone using a disposable profile" width="275"></p>

</details>

## Benchmarks

### What changes when a local task goes wrong?

**OpenCode passed 23 of 24 checks, Pi-Bolt 22, Pi 21 and goolux 18.** Each standalone CLI
ran three variants of eight tasks on one Mac with local Qwen4 35B-A3B UD-IQ4_XS.
We tested the terminal binary in goolux 0.1.0a10. The earlier results below use different tasks.

![Verified completions over 120 seconds. OpenCode reached 23 of 24, Pi-Bolt 22, Pi 21 and goolux 18. Higher is better.](docs/benchmarks/challenge/scored/completions.svg)

Each step adds a verified result. Higher is better. Failures stay in the denominator.
**Where did goolux do better than Pi?** It checked all six missing or stale deliverables
correctly, matching OpenCode. Pi and Pi-Bolt each passed four. Both identified a stale file
but quoted the old run ID in one case. Three variants per task limit what we can conclude.

**Where did it fall short?** All four clients recovered from a failed command in 3/3 uninterrupted
trials. In the separate interruption test, Pi and OpenCode passed 3/3, Pi-Bolt 2/3 and goolux 0/3.
The goolux runs timed out twice and repeated an action once.

The clients shared OS restrictions. Their own tool permissions differed. The goolux test operator
rejected a valid copy command in all three controls. The CLI still reported `DONE` each time
with the file missing. These failures count. Codex CLI could not run the copy control under
the shared restrictions and is unscored.

[Full results and timing](docs/benchmarks/challenge/scored/README.md) ·
[Method and limitations](docs/benchmarks/challenge/README.md) ·
[108 attempts](docs/benchmarks/challenge/scored/trials.json) ·
[Model usage](docs/benchmarks/challenge/scored/usage.svg) ·
[Reproduce or redraw](bench/challenge/README.md) ·
[Interactive comparison](https://goolux.ai/benchmarks/)

### Eight tasks on the same local model

**goolux 0.1.0a8 passed 22 of 24 checks.** It passed all three attempts at writing a function
and all three at repairing a delivery bug. Codex CLI passed all 24 checks. Pi-Bolt had the lowest
median time at 3.77 seconds. These are results for one warm Qwen4 35B-A3B UD-IQ4_XS model.

![Verified completions by time. At 90 seconds goolux reached 22 of 24, Pi-Bolt 23, Codex CLI 24, OpenCode 6 and Aider 17](docs/benchmarks/extended/completions.svg)

**How to read the graph** · Pick a time along the top. A higher step means more tasks finished
correctly by then. At 10 seconds goolux had 17 passes, Pi-Bolt and Codex CLI had 18 each.
Failures and timeouts stay in the denominator. For similar pass rates, a lower median time is better.

| Client | Passed | Failed | Timeout | Median |
| --- | ---: | ---: | ---: | ---: |
| goolux a8 | 22/24 (91.7%) | 2 | 0 | 4.86 s |
| Pi-Bolt | 23/24 (95.8%) | 1 | 0 | 3.77 s |
| Codex CLI | 24/24 (100.0%) | 0 | 0 | 6.36 s |
| OpenCode | 6/24 (25.0%) | 0 | 18 | 90.16 s |
| Aider | 17/24 (70.8%) | 7 | 0 | 10.90 s |

Each client ran the same eight tasks three times on 30 December 2026. The median includes every
attempt. Process shutdown can take elapsed time just past the 90-second deadline.
One goolux follow-up missed a number. The other miss was a correct missing-file answer that the
fixed text check rejected. We kept the original scores for all clients.

[Interactive comparison](https://goolux.ai/benchmarks/) ·
[Tasks, versions and method](docs/benchmarks/extended/README.md) ·
[Outcomes and time](docs/benchmarks/extended/outcomes.svg) ·
[Tokens](docs/benchmarks/extended/usage.svg) ·
[120 trials](docs/benchmarks/extended/trials.json) ·
[Six separate controls](docs/benchmarks/extended/controls.json) ·
[Reproduce](docs/benchmarks/extended/README.md#reproduce)

### Earlier six-task comparison · 29 December 2026

**goolux a8 passed 18 of 18 checks** on a warm local Qwen4 35B-A3B UD-IQ4_XS model.
Codex CLI and Pi-Bolt also passed all 18. Pi-Bolt had the lowest median time of those three.
The small sample uses one model and six tasks, each run three times in a fresh client process.
It measures this workload only.

![Cumulative verified completions within 90 seconds. At the deadline goolux a8, Codex CLI and Pi-Bolt reached 18 of 18, goolux a7 reached 17, OpenCode 13 and Aider 12](docs/benchmarks/a8/completions.svg)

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

[Method, hardware, startup, TTFT and token use](docs/benchmarks/a8/README.md) ·
[108 trials](docs/benchmarks/a8/trials.json) · [Chart generator](bench/alpha8.py)

## Models and connections

A **provider** runs a model. The **harness** manages conversations, tools and permissions.
A session can use a specific model or let the router choose among eligible models.

| Provider | How to connect |
|---|---|
| Ollama, llama.cpp, LM Studio, MLX or vLLM | Add the running server in **Models** or use `goolux provider add llamacpp` for the local llama.cpp preset. |
| OpenAI-compatible endpoint | Use `goolux provider add lab --kind openai-compatible --url https://models.example.org/v1 --key` with your server's URL. |
| OpenAI API, Anthropic, Gemini, Mistral or OpenRouter | Use `goolux provider add openai` or the matching provider name and enter your own API key when prompted. |
| ChatGPT sign-in | `goolux provider add chatgpt` starts a separate browser sign-in flow. Availability depends on account access. |

Check a connection with `goolux provider test NAME`. Pass `--model provider/model` to `goolux chat`
to pin a model. The [provider guide](docs/guide.md#providers) covers authentication, context limits and pricing.
Web search and image generation each require separate configuration.

**Standalone** is the default. The server, sessions, memory and tool checks run on this computer.
A local model can run without a cloud account. **Connected** is optional. Under **Settings → Connections**,
add a trusted HTTPS server that implements the [Harness Protocol](docs/protocol.md).
The server supplies its own models, tools, rules and history. Your local sessions stay on your machine.
The [connection guide](docs/guide.md#standalone-and-connected) explains the differences.

## What the assistant remembers

- **Memory** stores short facts for a user, assistant, project or session. Inspect them with `goolux memory`.
  You can delete or export facts and turn memory off for a session. A conversation history is separate.
- **Skills** are instructions from [bundled procedures](src/xnloom/skills/builtin/) or sources you install.
  Matching skills can guide an answer. A skill cannot grant file, command or network permissions.
- **Tools** perform actions such as searching a folder, editing files and running tests. Optional
  [MCP servers](docs/extending.md#mcp-servers) add tools over standard input/output or HTTP.
  Check the server before enabling it and review its requests.
- **Self-learning** in the monitor displays the capabilities reported by the active harness. The standalone
  package has no background learning worker and does not train a model on conversations.
  Saved facts, skill instructions and local model performance statistics serve different purposes.

**Release scope.** Codex CLI is an independent benchmark participant. A Codex coordinator and
Telegram integration are outside this release.

## Permissions and privacy

Choose a mode for the project or limit a single session. The table covers ordinary project files.
It assumes no saved command approvals. Sensitive files and external tools have additional checks.

| Mode | Read files | Change files | Run commands |
|---|---|---|---|
| `read` | Yes | Blocked | Blocked |
| `ask` | Yes | Ask | Ask |
| `edit` | Yes | Yes | Ask |
| `auto` | Yes | Yes | In the sandbox |

File tools stay inside the open folder. Linux commands use bubblewrap with network access off by default.
If sandboxing is unavailable, review each command carefully before approving it. It runs with your user's rights.
The interactive shell is your own. Undo covers file-tool edits and cannot reverse arbitrary commands.

A remote model can see the conversation, context and tool results sent to it. Enable **Only local models**
and check which providers count as local. This includes private network addresses and servers marked local. Review web search, MCP servers
and any connected harness separately. Provider keys use the system keyring where available, with a user-only
file as fallback. Keep profiles, backups and logs private. See [Security](SECURITY.md) and
[the permissions guide](docs/guide.md#permissions).

## On your phone

The phone connects to the server on your computer. For a home-screen app on iOS, add the shortcut
**before** pairing and open it from the home screen. Safari and the installed app use separate storage.
The same shortcut works across server upgrades as long as you keep the address and pairing.

1. Make the computer reachable over [Tailscale](docs/installation.md#with-tailscale)
   or [your own proxy and VPN](docs/installation.md#nginx-proxy-manager-and-wireguard-step-by-step).
2. On the computer, open **Settings → Devices → Add a device** and create a code.
3. Scan the QR code or enter the code in the app. You can revoke a lost device under **Devices**.

See the [phone guide](docs/guide.md#on-your-phone) for network and pairing details.

## Build from source

Use the [tagged source](https://github.com/Xnett-Dev/goolux/tree/v0.1.0a10) and Python 3.12 or later.
The following builds the CLI and server in a virtual environment, then builds the browser UI with Node.js 22.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -e ".[server,mcp,keyring,dev]"
(cd ui && npm ci && npm run build)
goolux doctor
```

The terminal interface and native window use Rust. The [development guide](docs/development.md)
covers their dependencies, tests and container builds. With Podman, use `packaging/build-rpm.sh 1 fedora`
or `packaging/build-deb.sh 1 debian13` to build a matching pair of packages.
See [Architecture](docs/architecture.md) for the request lifecycle and approval checks.

## Troubleshooting

| Symptom | Check |
|---|---|
| No models appear | Start the provider, run `goolux models` and use `goolux provider test NAME`. |
| A command asks for approval in auto mode | Run `goolux doctor` and check that bubblewrap can start on your system. |
| Desktop opens a blank window | Check the [server log location](docs/guide.md#where-things-are) and run `goolux serve` in a terminal for diagnostics. |
| A paired phone cannot connect | Confirm that the computer is awake and reachable over your private network. Check **Settings → Devices** on the computer. |
| A connected server returns 401 | Sign in again under **Settings → Connections**. |

See [more troubleshooting steps](docs/guide.md#when-something-is-wrong).
The project uses the [Apache License 2.0](LICENSE). Contributions are currently closed.
Read [Contributing](CONTRIBUTING.md) and [how to report a security issue](SECURITY.md#report-a-problem).

## Earlier benchmarks

<details>
<summary>Historical results from December 2026, before the rename</summary>

These measurements use the names and versions recorded during testing. They cover earlier builds of the project.

### 0.1.0a6 and Pi-Bolt with one local model

**23 December 2026** · xnloom `787bf22433b2` · Pi-Bolt 1.6.0 · Qwen4 35B-A3B UD-IQ4_XS

On 17 shared tasks, **xnloom passed 194 of 204 attempts and Pi-Bolt passed 190** under stricter checks
applied after the run. Pi-Bolt had the lower median time, 3.71 seconds against 3.89.
One rename accounted for the difference in pass counts. A timeout also affected the totals.

![Strict checks and median time for each of the 17 tasks](docs/benchmarks/alpha-comparison.svg)

<details>
<summary>How a single timeout affected the totals</summary>

![Time and input tokens with and without the timeout](docs/benchmarks/alpha-timing.svg)

</details>

[Full results, original scores and test conditions](docs/benchmarks/benchmark.md)

### Earlier development measurements

The next two comparisons cover development commit `624050a2f122` on 22 December 2026.
Their versions, task sets and scoring rules differ from the alpha comparison above.

#### Four harnesses on 18 tasks

<!-- bench:start -->
**22 December 2026** · Qwen 4 35B-A3B IQ4_XS · Apple Silicon Mac

We ran the xnloom development candidate, Codex CLI, OpenCode and Aider three times per applicable task.
The chart covers the **17 tasks all four could attempt**. Only xnloom supports the extra cross-session memory
task in this configuration. It passed all three memory trials, for **54 of 54 trials overall**.

![Tasks passed, elapsed seconds, model calls and input tokens on 17 shared tasks](docs/images/four-harnesses.svg)

| Harness | Tasks passed | Trials passed | Elapsed | Model calls | Input tokens |
|---|---:|---:|---:|---:|---:|
| xnloom | 17/17 | 51/51 | 122.4 s | 67 | 310,019 |
| Codex CLI | 17/17 | 50/51 | 178.4 s | 74 | 505,610 |
| OpenCode | 16/17 | 47/51 | 1,329.6 s | 87 | 643,480 |
| Aider | 10/17 | 29/51 | 174.8 s | 33 | 46,354 |

Two successful trials out of three pass a task. The time, call and token columns sum the median for each task,
including failures. The suite was written for xnloom. Short runs can also mean that a harness stopped early.

[Detailed results and timing](docs/harness-comparison.md) · [How to run the suite](bench/README.md)

<details>
<summary>See the pass counts for all 18 tasks</summary>

![Number of successful trials per task and harness](docs/images/trial-results.svg)

</details>

<!-- bench:end -->

#### Editing Python and TypeScript together

The development candidate cut median task time from **26.75 to 13.40 seconds** and used **58% fewer tool calls**
than build 31. Both versions passed all **6 independent checks**. Each tackled two tasks three times with the same local model.

![Build 31 and candidate on six paired trials. Median time fell 50%, tool calls fell 58% and input tokens fell 66%.](docs/images/cross-language.svg)

One build 31 run took 179.2 seconds after repeated edits. The candidate also had the lower median on each task,
though it lost one of the six paired runs. These results cover an unreleased candidate and a small sample.

[See all 12 runs, token counts and test method](docs/cross-language.md)

</details>

## More

- [Installation](docs/installation.md): packages, first start, upgrade, rollback and removal
- [Guide](docs/guide.md): providers, permissions, memory, skills, MCP, settings and where things are kept
- [Extending](docs/extending.md): skills, model profiles, MCP servers, providers, built-in tools and how memory works
- [Harness Protocol](docs/protocol.md): what a client and a harness say to each other
- [Architecture](docs/architecture.md): the parts and how a request goes through them
- [Development](docs/development.md): source, tests and packages; [Contributing](CONTRIBUTING.md)
- [Releasing](docs/releasing.md): evaluations against real models, release candidates, versions, channels, branches and CI
- [Security](SECURITY.md) · [Changes](CHANGELOG.md) · [Licence](LICENSE): Apache-2.0 ([why](docs/licence.md))

## Name and logo

The name is written in lower case: goolux, also at the start of a sentence, and its parts the same way (goolux desktop,
goolux core, goolux CLI). The logo files, colours and fonts are in [brand/](brand/README.md).
