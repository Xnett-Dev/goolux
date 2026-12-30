"""One release identity for native installers and the Linux packages. Never publishes."""
import argparse
import hashlib
import json
import os
import re
import subprocess
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
NATIVE = {"windows-x64": "exe", "macos-arm64": "dmg"}


def require(ok, why):
    if not ok:
        raise ValueError(why)


def versions(version):
    m = re.fullmatch(r"(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:(a|b|rc)([1-9]\d?))?(\.dev0)?", version)
    require(m, "unsupported release version")
    major, minor, patch, stage, number, dev = m.groups()
    # Monotone numeric installer version. Reserve adjacent slots for dev0 and its release.
    rank = {"a": 0, "b": 200, "rc": 400, None: 600}[stage] + 2 * int(number or 0) + int(not dev)
    build = 602 * int(patch) + rank
    require(max(int(major), int(minor)) <= 255 and build <= 65535, "installer version overflow")
    semver = f"{major}.{minor}.{patch}"
    if stage or dev:
        semver += "-" + ((stage + "." + number) if stage else "pre") + (".dev.0" if dev else "")
    return semver, f"{major}.{minor}.{build}"


def source():
    init = ROOT / "src/xnloom/__init__.py"
    version = re.search(r'^__version__ = "([^"]+)"$', init.read_text(), re.M)[1]
    semver, native = versions(version)
    for folder, name in [("desktop", "goolux-desktop"), ("tui", "goolux-tui")]:
        cargo = ROOT / folder
        require(tomllib.loads((cargo / "Cargo.toml").read_text())["package"]["version"] == semver, folder)
        packages = tomllib.loads((cargo / "Cargo.lock").read_text())["package"]
        require([p["version"] for p in packages if p["name"] == name] == [semver], folder + " lock")
    require(json.loads((ROOT / "desktop/tauri.conf.json").read_text())["version"] == semver, "Tauri version")
    return version, native


def identity():
    version, native = source()
    sha = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    require(re.fullmatch("[0-9a-f]{40}", sha) and sha == os.getenv("GITHUB_SHA", sha), "wrong checkout")
    tag = "v" + version
    if os.getenv("GITHUB_REF_TYPE") == "tag":
        require(os.environ["GITHUB_REF_NAME"] == tag and ".dev" not in tag, "invalid release tag")
    return dict(version=version, native=native, commit=sha, tag=tag, run=os.getenv("GITHUB_RUN_ID", "local"),
                attempt=os.getenv("GITHUB_RUN_ATTEMPT", "local"))


def asset(path):
    require(path.is_file() and not path.is_symlink() and path.stat().st_size > 0, f"missing artifact {path.name}")
    with path.open("rb") as f:
        digest = hashlib.file_digest(f, "sha256").hexdigest()
    return dict(name=path.name, bytes=path.stat().st_size, sha256=digest)


def receipt(folder, platform, info):
    file = folder / f"goolux-{info['version']}-{platform}.{NATIVE[platform]}"
    return {**info, "platform": platform, "artifact": asset(file)}


def verify_native(folder, info):
    expected = set()
    for platform in NATIVE:
        record = folder / (platform + ".json")
        actual = receipt(folder, platform, info)
        require(not record.is_symlink() and json.loads(record.read_bytes()) == actual, "stale or corrupt " + platform)
        expected.update([record.name, actual["artifact"]["name"]])
    require({f.name for f in folder.iterdir()} == expected, "unexpected native files")
    return [folder / name for name in sorted(expected) if not name.endswith(".json")]


def linux(folder, version):
    v = re.sub(r"\.?(a|b|rc|dev)(\d+)", r"~\1\2", version)
    names = ("goolux", "goolux-desktop")
    expected = {f"{n}_{v}-1~{t}_amd64.deb": (n, v + "-1~" + t)
                for n in names for t in ("debian13", "ubuntu24.04", "ubuntu26.04")}
    for dist in ("el10", "fc45"):
        for n in (names if dist == "fc45" else names[:1]):
            expected[f"{n}-{v}-1.{dist}.x86_64.rpm"] = (n, v + "-1." + dist)
    files = sorted([*folder.glob("*.rpm"), *folder.glob("*.deb")])
    require({p.name for p in files} == set(expected), "incomplete or unexpected Linux package set")
    for p in files:
        if p.suffix == ".rpm":
            cmd = ["rpm", "-qp", "--qf", "%{NAME} %{VERSION}-%{RELEASE}", str(p)]
            found = subprocess.check_output(cmd, text=True).split()
        else:
            found = [subprocess.check_output(["dpkg-deb", "-f", str(p), k], text=True).strip()
                     for k in ("Package", "Version")]
        require(tuple(found) == expected[p.name], "wrong package metadata " + p.name)
    return files


def download_names(files):
    targets = [p.with_name(p.name.replace("~", ".")) for p in files]
    require(len(set(targets)) == len(files), "duplicate release asset")
    for old, new in zip(files, targets, strict=True):
        require(old == new or not (new.exists() or new.is_symlink()), "asset collision")
    for old, new in zip(files, targets, strict=True):
        if old != new:
            old.rename(new)
    return targets


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("command", choices=["env", "check", "gate", *NATIVE])
    parser.add_argument("--folder", type=Path, default=Path("dist"))
    args = parser.parse_args()
    info = identity()
    if args.command in ("env", "gate"):
        subprocess.run(["git", "diff", "--exit-code", "--quiet", "HEAD", "--"], cwd=ROOT, check=True)
    folder = args.folder
    if args.command == "env":
        with open(os.environ["GITHUB_ENV"], "a", encoding="utf-8") as out:
            for k in ("version", "native", "commit"):
                print("GOOLUX_" + ("NATIVE_VERSION" if k == "native" else k.upper()) + "=" + info[k], file=out)
    elif args.command in NATIVE:
        record = receipt(folder, args.command, info)
        (folder / (args.command + ".json")).write_text(json.dumps(record, sort_keys=True))
    elif args.command == "gate":
        require(os.environ.get("GITHUB_REF_TYPE") == "tag", "release requires a tag")
        files = verify_native(folder / "native", info) + linux(folder, info["version"]) + [folder / "goolux.cdx.json"]
        # GitHub converts tildes to dots on upload. Validate the original metadata
        # first, then hash the exact names users will download.
        files = download_names(files)
        release = folder / "platforms.json"
        release.write_text(json.dumps({**info, "artifacts": [asset(p) for p in files]}, indent=2) + "\n")
        (folder / "SHA256SUMS").write_text("".join(f"{asset(p)['sha256']}  {p.name}\n" for p in [*files, release]))
    print(json.dumps(info))


if __name__ == "__main__":
    main()
