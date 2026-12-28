#!/bin/sh
# Install the harnesses of the benchmark, each at a fixed version, in a folder of their own (nothing system-wide):
#   goolux    from this checkout's last commit, in a Python environment of its own
#   aider     from PyPI, in a Python environment of its own
#   opencode  and the Codex CLI from npm, each in a prefix of its own
# Needs git, uv (https://docs.astral.sh/uv/) and npm. Versions can be changed with the variables below.
#
#   bench/setup.sh                      # into ~/.local/share/goolux-bench/tools, or $BENCH_TOOLS
set -eu
AIDER_VERSION=${AIDER_VERSION:-0.86.2}
OPENCODE_VERSION=${OPENCODE_VERSION:-1.19.6}
CODEX_VERSION=${CODEX_VERSION:-0.179.0}
PYTHON_VERSION=${PYTHON_VERSION:-3.12}
here=$(cd "$(dirname "$0")/.." && pwd)
tools=${BENCH_TOOLS:-$HOME/.local/share/goolux-bench/tools}
mkdir -p "$tools"

source=$(mktemp -d)
trap 'rm -rf "$source"' EXIT
git -C "$here" archive HEAD | tar -x -C "$source"
as=${BENCH_GOOLUX_AS:-${BENCH_XNLOOM_AS:-goolux}}      # goolux-b: a second build beside the first, to compare the two (README, "Two builds")
case "$as" in
    xnloom) as=goolux ;;
    xnloom-b) as=goolux-b ;;
    xnloom-session) as=goolux-session ;;
    xnloom-session-b) as=goolux-session-b ;;
    .|..|*/*) echo "Choose one folder name with BENCH_GOOLUX_AS" >&2; exit 2 ;;
esac
rm -rf "${tools:?}/$as"
uv venv -q --python "$PYTHON_VERSION" "$tools/$as"
VIRTUAL_ENV="$tools/$as" uv pip install -q --compile-bytecode "$source[server,mcp]"
git -C "$here" rev-parse --short=12 HEAD > "$tools/$as/COMMIT"

if [ ! -x "$tools/aider/bin/aider" ] || [ "$("$tools/aider/bin/aider" --version 2>/dev/null)" != "aider $AIDER_VERSION" ]; then
    rm -rf "$tools/aider"
    uv venv -q --python "$PYTHON_VERSION" "$tools/aider"
    VIRTUAL_ENV="$tools/aider" uv pip install -q --compile-bytecode "aider-chat==$AIDER_VERSION"
fi
npm install --silent --no-fund --no-audit --prefix "$tools/opencode" "opencode-ai@$OPENCODE_VERSION"
npm install --silent --no-fund --no-audit --prefix "$tools/codex" "@openai/codex@$CODEX_VERSION"

echo "$as   $("$tools/$as/bin/goolux" --version) ($(cat "$tools/$as/COMMIT"))"
echo "aider    $("$tools/aider/bin/aider" --version)"
echo "opencode $("$tools/opencode/node_modules/.bin/opencode" --version)"
echo "codex    $("$tools/codex/node_modules/.bin/codex" --version)"
