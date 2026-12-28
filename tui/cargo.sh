#!/bin/sh
# cargo in a container, so the computer needs no Rust: tui/cargo.sh test | clippy | fmt | build --release
set -eu
cd "$(dirname "$0")"
. ../packaging/cache.sh
mkdir -p "$cache/registry" "$cache/tui-target"
podman image exists localhost/goolux-desktop-build || podman build -q -t localhost/goolux-desktop-build -f ../packaging/Containerfile.desktop ../packaging
exec podman run --rm --security-opt label=disable -e CARGO_TARGET_DIR=/target -e CARGO_TERM_COLOR=never -v "$PWD/..":/src -w /src/tui \
  -v "$cache/registry":/root/.cargo/registry -v "$cache/tui-target":/target localhost/goolux-desktop-build cargo "$@"
