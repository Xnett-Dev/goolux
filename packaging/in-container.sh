#!/usr/bin/env bash
# The part of build-rpm.sh that runs inside the build container.
set -euo pipefail
version=$(sed -n 's/^__version__ = "\(.*\)"/\1/p' /src/src/xnloom/__init__.py)
# Python's 0.2.0.dev0, 0.2.0rc1 and 0.2.0a2.dev0 are 0.2.0~dev0, 0.2.0~rc1 and 0.2.0~a2~dev0 in RPM, which sort before 0.2.0.
rpm_version=$(printf '%s' "$version" | sed -E 's/\.?(a|b|rc)([0-9]+)/~\1\2/; s/\.?dev([0-9]+)$/~dev\1/')
license=$(sed -n 's/^license = "\(.*\)"/\1/p' /src/pyproject.toml)
stage=/tmp/stage lib=$(rpm --eval %_libdir)/goolux

python3 -m venv --without-pip "$lib"
mkdir /tmp/build && tar -C /src --exclude=./dist --exclude=node_modules --exclude="./.venv*" --exclude=./.git --exclude=./tui/target \
  --exclude=./desktop/target --exclude=./ui/build --exclude=./ui/test-results -c . | tar -C /tmp/build -x
python3 -m pip --python "$lib/bin/python" install --quiet --root-user-action=ignore "/tmp/build[server,mcp,keyring]"
# In the copy: the build of Tauri writes schema files beside its source.
[ "$SYSTEM" = el10 ] || (cd /tmp/build/desktop && cargo build --release --locked --target-dir /target)
(cd /tmp/build/tui && cargo build --release --locked --target-dir /target)

mkdir -p "$stage/usr/bin" "$stage$lib"
cp -a "$lib/." "$stage$lib/"
ln -s "${lib/#\/usr/..}/bin/goolux" "$stage/usr/bin/goolux"
install -m755 /target/release/goolux-tui "$stage/usr/bin/"
ln -s goolux "$stage/usr/bin/xnloom"
ln -s goolux-tui "$stage/usr/bin/xnloom-tui"
options=() compiled=(tui)
if [ "$SYSTEM" = el10 ]; then
  options=(--without desktop)
else
  compiled+=(desktop)
  install -m755 /target/release/goolux-desktop "$stage/usr/bin/"
  ln -s goolux-desktop "$stage/usr/bin/xnloom-desktop"
  desktop-file-install --dir "$stage/usr/share/applications" /src/packaging/goolux.desktop
  install -Dm644 /src/ui/public/logo.svg "$stage/usr/share/icons/hicolor/scalable/apps/goolux.svg"
  for size in 16 32 48 64; do
    install -Dm644 "/src/brand/micro/icon-${size}.png" "$stage/usr/share/icons/hicolor/${size}x${size}/apps/goolux.png"
  done
  for size in 128 256 512; do
    install -d "$stage/usr/share/icons/hicolor/${size}x${size}/apps"
    magick -background none /src/desktop/icons/icon.png -resize "${size}x${size}" "$stage/usr/share/icons/hicolor/${size}x${size}/apps/goolux.png"
  done
fi
install -d "$stage/usr/share/licenses/goolux"
XN_PYTHON_LIB="$lib" python3 /src/packaging/notices.py /src "$stage/usr/share/licenses/goolux/THIRD-PARTY.txt" "${compiled[@]}"
[ ! -f /src/LICENSE ] || install -m644 /src/LICENSE "$stage/usr/share/licenses/goolux/"
rpmbuild -bb --quiet "${options[@]}" --define "_rpmdir /tmp/rpms" --define "xn_version $rpm_version" --define "xn_release $RELEASE" \
  --define "xn_python $(python3 -c 'import sys; print("%d.%d" % sys.version_info[:2])')" \
  --define "xn_license ${license:-LicenseRef-Unreleased}" --define "xn_stage $stage" /src/packaging/goolux.spec
# An unknown macro is only a warning to rpmbuild, and a package that nobody can install.
if rpm -qp --requires --provides /tmp/rpms/*/*.rpm | grep '%{'; then echo "unexpanded macro in the package" >&2; exit 1; fi
rm -f /dist/goolux-*"$(rpm --eval %dist)".*.rpm; cp /tmp/rpms/*/*.rpm /dist/
