#!/usr/bin/env bash
# The part of build-deb.sh that runs inside the build container: the same contents as the RPMs (in-container.sh), laid out
# the Debian way, as two packages: goolux and goolux-desktop. Needs RELEASE and TARGET (debian13, ubuntu24.04, ...).
set -euo pipefail
version=$(sed -n 's/^__version__ = "\(.*\)"/\1/p' /src/src/xnloom/__init__.py)
# Python's 0.2.0.dev0, 0.2.0rc1 and 0.2.0a2.dev0 are 0.2.0~dev0, 0.2.0~rc1 and 0.2.0~a2~dev0 here as in RPM: before 0.2.0.
deb_version=$(printf '%s' "$version" | sed -E 's/\.?(a|b|rc)([0-9]+)/~\1\2/; s/\.?dev([0-9]+)$/~dev\1/')
# The release is told apart in the revision, as the RPM's dist tag does: 0.2.0-1~debian13. Upgrading the system sorts it higher.
full="$deb_version-$RELEASE~$TARGET"
arch=$(dpkg --print-architecture)
python=$(python3 -c 'import sys; print("%d.%d" % sys.version_info[:2])')
next=$(python3 -c 'import sys; print("%d.%d" % (sys.version_info[0], sys.version_info[1] + 1))')
maintainer="Xnett <45281117+r0lfi@users.noreply.github.com>"
lib=/usr/lib/goolux stage=/tmp/stage
core=$stage/goolux desk=$stage/goolux-desktop

python3 -m venv --without-pip "$lib"
mkdir /tmp/build && tar -C /src --exclude=./dist --exclude=node_modules --exclude="./.venv*" --exclude=./.git --exclude=./tui/target \
  --exclude=./desktop/target --exclude=./ui/build --exclude=./ui/test-results -c . | tar -C /tmp/build -x
python3 -m pip --python "$lib/bin/python" install --quiet --no-cache-dir --root-user-action=ignore "/tmp/build[server,mcp,keyring]"
# In the copy: the build of Tauri writes schema files beside its source.
(cd /tmp/build/desktop && cargo build --release --locked --target-dir /target)
(cd /tmp/build/tui && cargo build --release --locked --target-dir /target)

# goolux: the command line, the server and the terminal interface.
mkdir -p "$core/usr/bin" "$core$lib" "$core/usr/share/doc/goolux" "$core/DEBIAN"
cp -a "$lib/." "$core$lib/"
ln -s ../lib/goolux/bin/goolux "$core/usr/bin/goolux"
install -m755 /target/release/goolux-tui "$core/usr/bin/"
ln -s goolux "$core/usr/bin/xnloom"
ln -s goolux-tui "$core/usr/bin/xnloom-tui"
XN_PYTHON_LIB="$lib" python3 /src/packaging/notices.py /src "$core/usr/share/doc/goolux/THIRD-PARTY.txt" tui desktop
licence=$(sed -n 's/^license = "\(.*\)"/\1/p' /src/pyproject.toml)
{
  echo "Format: https://www.debian.org/doc/packaging-manuals/copyright-format/1.0/"
  echo "Upstream-Name: goolux"
  echo "Comment: The parts compiled into the programs, with their licences, are in THIRD-PARTY.txt; the Python packages in"
  echo " $lib carry their own licence files."
  echo
  echo "Files: *"
  echo "Copyright: Xnett"
  echo "License: ${licence:-LicenseRef-Unreleased}"
  if [ -f /src/LICENSE ]; then sed 's/^$/./; s/^/ /' /src/LICENSE; else echo " Not released under a licence yet."; fi
} > "$core/usr/share/doc/goolux/copyright"

# goolux-desktop: the window, its menu entry and icons.
mkdir -p "$desk/usr/bin" "$desk/usr/share/doc" "$desk/DEBIAN"
install -m755 /target/release/goolux-desktop "$desk/usr/bin/"
ln -s goolux-desktop "$desk/usr/bin/xnloom-desktop"
desktop-file-install --dir "$desk/usr/share/applications" /src/packaging/goolux.desktop
install -Dm644 /src/ui/public/logo.svg "$desk/usr/share/icons/hicolor/scalable/apps/goolux.svg"
resize=(magick) && command -v magick >/dev/null || resize=(convert)     # ImageMagick 6 on Ubuntu 24.04
for size in 16 32 48 64; do
  install -Dm644 "/src/brand/micro/icon-${size}.png" "$desk/usr/share/icons/hicolor/${size}x${size}/apps/goolux.png"
done
for size in 128 256 512; do
  install -d "$desk/usr/share/icons/hicolor/${size}x${size}/apps"
  "${resize[@]}" -background none /src/desktop/icons/icon.png -resize "${size}x${size}" "$desk/usr/share/icons/hicolor/${size}x${size}/apps/goolux.png"
done
cp -a "$core/usr/share/doc/goolux" "$desk/usr/share/doc/goolux-desktop"

# What the programs link against, as packages of this release (dpkg-shlibdeps wants a debian/control beside it).
shlibs() {
  local dir; dir=$(mktemp -d)
  mkdir "$dir/debian" && printf 'Source: goolux\n\nPackage: goolux\nArchitecture: any\n' > "$dir/debian/control"
  local found; found=$(cd "$dir" && dpkg-shlibdeps -O "$@" | sed -n 's/^shlibs:Depends=//p')
  rm -rf "$dir"
  [ -n "$found" ] || { echo "dpkg-shlibdeps found no libraries for $*" >&2; exit 1; }
  echo "$found"
}
size() { du -sk --exclude=DEBIAN "$1" | cut -f1; }
control() {   # dir package depends recommends description...
  local dir=$1 package=$2 depends=$3 recommends=$4; shift 4
  local old=${package/goolux/xnloom}
  {
    echo "Package: $package"
    echo "Version: $full"
    echo "Architecture: $arch"
    echo "Maintainer: $maintainer"
    echo "Installed-Size: $(size "$dir")"
    echo "Depends: $depends"
    echo "Provides: $old (= $full)"
    echo "Replaces: $old"
    echo "Conflicts: $old"
    [ -z "$recommends" ] || echo "Recommends: $recommends"
    echo "Section: devel"
    echo "Priority: optional"
    printf 'Description: %s\n' "$1"; shift
    for line in "$@"; do printf ' %s\n' "$line"; done
  } > "$dir/DEBIAN/control"
}
tui_libs=$(shlibs "$core/usr/bin/goolux-tui")
desktop_libs=$(shlibs "$desk/usr/bin/goolux-desktop")
# The bundled Python packages are this package's own; they need only the Python they were installed with.
control "$core" goolux "python$python, python3 (>= $python~), python3 (<< $next), bubblewrap, $tui_libs" \
  "ripgrep, git" "Local-first AI harness: command line and local server" \
  "goolux, by Xnett. Chat, build and automate with your own models, skills and tools."
control "$desk" goolux-desktop "goolux (= $full), $desktop_libs" "" \
  "goolux desktop, the window of the local-first AI harness" "goolux desktop: the window of goolux, by Xnett."
grep -q 'libwebkit2gtk-4.1' "$desk/DEBIAN/control" || { echo "the desktop app does not depend on WebKitGTK 4.1" >&2; exit 1; }

mkdir /tmp/debs
for dir in "$core" "$desk"; do
  find "$dir" -path "$dir/DEBIAN" -prune -o -type d -exec chmod 755 {} +
  dpkg-deb --root-owner-group -Zxz --build "$dir" /tmp/debs/ >/dev/null
done
rm -f /dist/goolux*_*"~$TARGET"_*.deb; cp /tmp/debs/*.deb /dist/
for deb in /tmp/debs/*.deb; do echo "dist/$(basename "$deb") $(du -h "$deb" | cut -f1)"; done
