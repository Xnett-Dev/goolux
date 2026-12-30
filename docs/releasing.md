# Releasing

Nothing is published by a script. A release is a decision of the maintainer, after the steps below have passed.

## 1. Is it better?

Record the exact source and package digests, model file digest and quantization, hardware, backend build,
API adapter and route class, fixture and judge revisions, order, timeout and setup. Separate independently
verified outcomes from model answers. Give elapsed wall time separately from summed medians. Omit performance
claims for unmeasured candidates. Keep prompts, host addresses and traffic logs private.

`evals/run.py` runs 30 cases through the whole harness against a real model, and judges each by what is on the disk and in the
answer, never by what the model says it did: chat, structured answers, a conversation, finding and reading, a small edit, a bug fix,
a new function, a rename across files, counting in a log, a missing file, a planted instruction, a read-only folder, memory
across sessions, and in a project of a few dozen files: finding code by what it does, a bug found only by following the calls,
and a change that breaks a test elsewhere. Commands and the code the model writes run in the sandbox; without one it does not run.

Twelve cases (category `domain`) are everyday technical work: a web page, an nginx site with HTTPS, a DNS zone with mail records,
systemd units, a hardened `sshd_config`, a Dockerfile with a compose file, an nftables firewall, restic backups, a PostgreSQL
database for an application, Postfix with logins on the submission port, Prometheus with alerts, and an Ansible role. Each is
judged by the real program's own check (`nginx -t`, `named-checkzone`, `systemd-analyze verify`, `sshd -t`, `hadolint`, `nft -c`
and loading the rules, `shellcheck`, a PostgreSQL server with the written `pg_hba.conf`, `postfix check`, `promtool`,
`ansible-lint`) and rules of good practice. The checks run in
containers without network, so nothing is installed: `podman build -t goolux-checkers evals/checkers`,
`podman pull docker.io/hadolint/hadolint:latest-alpine` and `podman pull docker.io/library/postgres:16` once; `--list` says what is missing. `--skills-off website,dns,...`
runs without some skills, to measure what they add:

```
python evals/run.py --cases dns-zone-mail,systemd-timer --repeat 3 --out with.json
python evals/run.py --cases dns-zone-mail,systemd-timer --repeat 3 --skills-off dns,systemd-services --out without.json
python evals/compare.py without.json with.json
```

```
export GOOLUX_EVAL_URL=http://127.0.0.1:11434/v1 GOOLUX_EVAL_MODEL=qwen3:8b   # GOOLUX_EVAL_KIND, _KEY, _LOCAL when needed
python evals/run.py --out before.json --repeat 3          # on the commit you compare with
python evals/run.py --out after.json --repeat 3           # on the candidate
python evals/compare.py before.json after.json            # better, same or worse, and why
```

A case passes when most of its runs pass. The comparison calls a candidate worse when any case that passed before fails now, and
better only when it passes more, or the same at clearly lower cost. Time alone never makes it better. Compare runs of the same
model; the report says when they differ. The judges have their own tests (`tests/test_evals.py`).

## 2. A release candidate

```
GOOLUX_PRIVATE_PATTERNS=~/private-patterns packaging/candidate.sh 0.2.0 out/
```

It takes the committed files of an allowlist (no history, nothing untracked), stops when any of them looks private (addresses of
private networks, keys, tokens, personal e-mail addresses, and the maintainer's own patterns from a file outside the repository),
builds the packages from that archive alone, lists their contents and scans them for known vulnerabilities, and writes the
changelog since the last tag `v*`, release notes, checksums and `manifest.json`. The version must be the one in
`src/xnloom/__init__.py`. `CANDIDATE_PACKAGES=0` makes a quick one without packages, marked incomplete.

## 3. The decision

Look at the manifest's checks, the evaluation and the release notes. Then tag the commit `v<version>` and push the tag: the Release
workflow builds the packages again on GitHub, scans them, and makes a **draft** release with the packages, the contents list
(`goolux.cdx.json`) and `SHA256SUMS`. Read the draft and add the release notes.
Sign the RPMs, create detached signatures for the DEBs and regenerate the checksums using the final download names.
Sign the checksum list, include the public key and verify the [download instructions](installation.md#verify-the-download) before publishing by hand. goolux is licensed under Apache-2.0 (`LICENSE`, `NOTICE`); the packages carry it.

## Versions and channels

Versions follow [semantic versioning](https://semver.org), written as Python writes them: `0.2.0.dev0` while it is being made,
`0.2.0b1` for a beta, `0.2.0` when stable.

| Channel | What it is | Where |
|---|---|---|
| Internal | every build of `main`, used by the maintainer before anything else | the maintainer's own package repository; not on GitHub |
| Nightly | `main` as it is at night | the Nightly workflow's artifact, kept for a week; never a release |
| Beta | a tag with `a`, `b` or `rc` (`v0.2.0b1`) | a draft pre-release |
| Stable | a tag without (`v0.2.0`), after it has been beta | a draft release |

A tag must be the version in `src/xnloom/__init__.py`, or the Release workflow stops. Every package includes a snapshot of the
[built-in skills](../src/xnloom/skills/builtin/) and [model profiles](../src/xnloom/routing/profiles/).
`goolux skills update` and `goolux profiles update` fetch user-installed libraries from their original sources.
Preserve those sources across upgrades. Check access while signed out before adding links to external repositories.

## Branches

`main` always passes CI and is what Nightly builds. Work happens on `feature/<what>` and `fix/<what>`, merged through a pull request
when it is more than a small change; `release/<version>` holds a release while it is stabilised, with only fixes; `develop` is used
only when several larger changes have to be tested together before `main`. Agents work in their own branches or worktrees, never
on `main`.

## On GitHub

| Workflow | When | What |
|---|---|---|
| CI | every push and pull request | `packaging/test.sh` (Python tests, ruff, the terminal interface's fmt, clippy and tests), the interface in Chromium and WebKit, pip-audit, npm audit, cargo audit, gitleaks over the whole history, and the packages with their SBOM and vulnerability scan |
| Desktop | release branches, tags via Release, or manual dispatch | macOS arm64 and Windows x64 are required. A manual dispatch on a private repository tests Windows only. |
| Nightly | every night with a new commit on `main` | the packages of `main` |
| Release | a tag `v*` | a draft release, as above |

Dependabot looks for updates once a month and opens one pull request per kind of dependency. It is a notice, not merged on
GitHub: the update is made and tested in the maintainer's repository and arrives with the next push of `main`.

The workflows run on GitHub's runners with a read-only token (only Release may create a draft release) and have no secrets: they
reach no private network and no model server. Evaluations against real models (`evals/run.py`) run on the maintainer's own
hardware, before a change is merged and before a tag.

## Channels of a platform

A platform that runs the core for others can offer `stable` and `development` side by side (see Channels in the protocol). A
candidate goes to `development` first, and becomes `stable` when it has been used there and the evaluation stays better or the
same.

## One release across platforms

The Python version defines the tag. Check it against Rust, Tauri and the numeric installer version
with `python3 packaging/platforms.py check`. For example, 0.1.0a9 maps to 0.1.0-a.9 and 0.1.19.
Never reuse the tag of an earlier alpha.

Build the Linux packages and both native installers from the same reviewed commit. The release
job fetches both native receipts from this run and attempt. Any missing, stale or changed file
blocks the draft. The manifest and checksums use the filenames users download.

Before publishing, test the installation, startup and rollback on each supported platform.
Review the scan, license inventory and native signatures. Check Developer ID and notarization on
macOS and Authenticode on Windows. A checksum alone does not establish publisher identity.
Sign the final checksums, verify every asset and approve the draft manually.
