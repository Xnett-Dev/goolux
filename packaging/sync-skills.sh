#!/bin/sh
# Copy the skills of the goolux-skills repository into the package as the built-in ones. They are changed there, not here.
#   packaging/sync-skills.sh [path to goolux-skills]
set -eu
default=$(dirname "$0")/../../goolux-skills
if [ ! -d "$default" ]; then default=$(dirname "$0")/../../xnloom-skills; fi
from=$(cd "${1:-$default}" && pwd)
to=$(cd "$(dirname "$0")/.." && pwd)/src/xnloom/skills/builtin
python3 "$from/check.py"
rm -rf "$to"
# SKILL.md and the files it refers to (templates, references); evals.yaml is for check.py only.
for skill in "$from"/skills/*/; do
  name=$(basename "$skill")
  (cd "$skill" && find . -type f ! -name evals.yaml) | while read -r file; do
    mkdir -p "$to/$name/$(dirname "$file")"
    cp "$skill/$file" "$to/$name/$file"
  done
done
echo "$(ls "$to" | wc -l) built-in skills from $(git -C "$from" describe --always --dirty)"
