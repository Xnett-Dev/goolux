#!/usr/bin/env bash
# Exercise both upgrades and the original rename in a throwaway container.
# packaging/test-upgrade.sh OLD_PACKAGE_DIR [NEW_PACKAGE_DIR] [fedora|el10|debian13|ubuntu24.04|ubuntu26.04...]
# Both directories must contain one matching set per target. The old directory is never modified.
set -euo pipefail
if [[ ${1:-} != --inside ]]; then
  old=$(realpath "${1:?supply the folder of previous packages}")
  new=$(realpath "${2:-dist}")
  shift; if (($#)); then shift; fi
  if (($# == 0)); then set -- fedora el10 debian13 ubuntu24.04 ubuntu26.04; fi
  for target; do
    case "$target" in
      fedora) image=registry.fedoraproject.org/fedora:45 ;;
      el10) image=docker.io/library/almalinux:10 ;;
      debian13) image=docker.io/library/debian:13 ;;
      ubuntu24.04) image=docker.io/library/ubuntu:24.04 ;;
      ubuntu26.04) image=docker.io/library/ubuntu:26.04 ;;
      *) echo "Unknown target $target" >&2; exit 2 ;;
    esac
    echo "== $target"
    podman run --rm --security-opt label=disable -v "$old":/previous:ro -v "$new":/current:ro \
      -v "$(realpath "$0")":/test-upgrade.sh:ro "$image" bash /test-upgrade.sh --inside "$target"
  done
  exit 0
fi
[[ -f /run/.containerenv && -d /previous && -d /current ]] || exit 2

target=$2
shopt -s nullglob
packages=(goolux)
if [[ $target != el10 ]]; then packages+=(goolux-desktop); fi
# Keep the package manager output for diagnostics. Never log a server's credentials.
transaction() {
  "$@" >/tmp/transaction.log 2>&1 || { tail -25 /tmp/transaction.log >&2; exit 1; }
}
case "$target" in
  fedora|el10)
    tag=fc45; if [[ $target == el10 ]]; then tag=el10; fi
    old=(/previous/{xnloom,goolux}-*."$tag".*.rpm)
    new=(/current/goolux-*."$tag".*.rpm)
    manage() { transaction dnf -y --setopt=install_weak_deps=False "$@"; }
    manage install shadow-utils util-linux
    ;;
  *)
    old=(/previous/{xnloom,goolux}*_*[~.]"$target"_*.deb)
    new=(/current/goolux*_*[~.]"$target"_*.deb)
    export DEBIAN_FRONTEND=noninteractive
    transaction apt-get update
    manage() { transaction apt-get -y --no-install-recommends "$@"; }
    ;;
esac
[[ ${#old[@]} == "${#packages[@]}" && ${#new[@]} == "${#packages[@]}" ]] || {
  echo "Expected one old and one new set of packages for $target" >&2; exit 2;
}
previous_name=${old[0]##*/}
previous_name=${previous_name%%[-_]*}
for file in "${old[@]}"; do
  [[ ${file##*/} == "$previous_name"[-_]* ]] || { echo "Mixed previous releases" >&2; exit 2; }
done
useradd -m tester
as() { runuser -u tester -- env HOME=/home/tester "$@"; }
echo "Fresh installation"
manage install "${new[@]}"
current_version=$(as goolux --version)
echo "$current_version"
[[ $(as goolux config path) == /home/tester/.config/goolux/xnett/config.yaml ]]
[[ $(as goolux config path) == "$(as xnloom config path)" ]]
as goolux sessions
as xnloom stop
[[ -s /home/tester/.local/share/goolux/xnett/xnloom.db ]]
manage remove "${packages[@]}"
[[ -s /home/tester/.local/share/goolux/xnett/xnloom.db ]]
# A legacy profile must take precedence over the fresh one. A previous goolux
# release uses the same paths, so set the new profile aside before starting it.
fresh_dir=/home/tester/.local/share/goolux/xnett
if [[ $previous_name == goolux ]]; then
  as mv "$fresh_dir" /home/tester/fresh
  fresh_dir=/home/tester/fresh
  if [[ -d /home/tester/.config/goolux/xnett ]]; then
    as mv /home/tester/.config/goolux/xnett /home/tester/fresh-config
  fi
  profile_dir=goolux/xnett
else
  profile_dir=xnloom
fi
data=/home/tester/.local/share/$profile_dir
fresh=$(sha256sum "$fresh_dir/xnloom.db")
echo "Previous installation"
manage install "${old[@]}"
previous_version=$(as xnloom --version)
echo "$previous_version"
[[ $previous_version != "$current_version" ]]
profile=$(as xnloom config path)
[[ $profile == "/home/tester/.config/$profile_dir/config.yaml" ]]
as mkdir -p "$(dirname "$profile")"
as sh -c 'umask 077; echo "{}" > "$1"' sh "$profile"
# Create a session through v1 even when the old package predates the session CLI.
as xnloom serve --background | as python3 -c '
import json, sys, urllib.request
server = json.load(sys.stdin)
request = urllib.request.Request(server["url"] + "/harness/v1/sessions",
    json.dumps({"title": "Upgrade sample"}).encode(),
    {"Authorization": "Bearer " + server["token"], "Content-Type": "application/json"})
with urllib.request.urlopen(request, timeout=10) as response:
    assert json.load(response)["id"]
'
sample=$(as xnloom sessions | grep -F 'Upgrade sample')
as xnloom stop
# A version from before the backup command must be able to read its own data after a rollback.
as cp -a "$data" /home/tester/saved
echo "Upgrade"
manage install "${new[@]}"
check() {
  [[ $(as goolux --version) == "$current_version" && $(as xnloom --version) == "$current_version" ]]
  [[ $(as goolux config path) == "$profile" && $(stat -c %a "$profile") == 600 ]]
  [[ $(as goolux serve --background | cat) == "$(as xnloom serve --background | cat)" ]]
  as goolux sessions | grep -Fx -- "$sample"
  as xnloom stop
  [[ "$fresh" == "$(sha256sum "$fresh_dir/xnloom.db")" ]]
  [[ /usr/bin/xnloom-tui -ef /usr/bin/goolux-tui ]]
  if [[ $target != el10 ]]; then
    [[ /usr/bin/xnloom-desktop -ef /usr/bin/goolux-desktop ]]
    [[ -f /usr/share/applications/goolux.desktop && ! -e /usr/share/applications/xnloom.desktop ]]
    for size in 16 32 48 64 128 256 512; do
      [[ -s /usr/share/icons/hicolor/${size}x${size}/apps/goolux.png ]]
    done
  fi
}
check
echo "Reinstall and restart"
manage reinstall "${new[@]}"
check
as goolux backup /home/tester/snapshot.tar.gz
as xnloom restore /home/tester/snapshot.tar.gz --yes
check
echo "Uninstall"
manage remove "${packages[@]}"
left=(/usr/bin/{xnloom,goolux}* /usr/share/applications/{xnloom,goolux}*.desktop /usr/share/icons/hicolor/*/apps/{xnloom,goolux}.*)
(( ${#left[@]} == 0 )) || { echo "Left over: ${left[*]}"; exit 1; }
[[ -f "$profile" && -s "$data/xnloom.db" && -s /home/tester/snapshot.tar.gz ]]
echo "Rollback with the previous version's data"
as mv "$data" /home/tester/after
as cp -a /home/tester/saved "$data"
manage install "${old[@]}"
[[ $(as xnloom --version) == "$previous_version" ]]
as xnloom sessions | grep -Fx -- "$sample"
as xnloom stop
echo "Passed $target"
