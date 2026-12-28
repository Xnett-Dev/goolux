#!/bin/sh
# Copy the profiles of the goolux-model-profiles repository into the package as the built-in ones. They are changed there,
# not here.
#   packaging/sync-profiles.sh [path to goolux-model-profiles]
set -eu
default=$(dirname "$0")/../../goolux-model-profiles
if [ ! -d "$default" ]; then default=$(dirname "$0")/../../xnloom-model-profiles; fi
from=$(cd "${1:-$default}" && pwd)
to=$(cd "$(dirname "$0")/.." && pwd)/src/xnloom/routing/profiles
python3 "$from/check.py"
rm -rf "$to"
mkdir -p "$to"
cp "$from"/profiles/*.yaml "$to/"
echo "$(ls "$to" | wc -l) built-in model profiles from $(git -C "$from" describe --always --dirty)"
