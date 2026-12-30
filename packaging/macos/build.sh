#!/bin/bash
# Run on the native target architecture inside an isolated CI checkout.
set -euo pipefail
cd "$(dirname "$0")/../.."
[[ $(uname -s) == Darwin ]] || { echo "A native macOS runner is required." >&2; exit 1; }
arch=$(uname -m)
[[ "$arch" == arm64 || "$arch" == x86_64 ]]
: "${GOOLUX_VERSION:?}" "${GOOLUX_NATIVE_VERSION:?}" "${GOOLUX_COMMIT:?}"
test -s src/xnloom/server/ui/index.html
mkdir -p dist
work=$(mktemp -d "$PWD/dist/mac-build.XXXXXXXX")
image="$work/image"
contents="$image/goolux.app/Contents"
mkdir -p "$contents"/{MacOS,Helpers,Resources} "$work/goolux.iconset"
PLIST_OUT="$contents/Info.plist" python packaging/macos/metadata.py
export MACOSX_DEPLOYMENT_TARGET=13.0
export PYINSTALLER_CONFIG_DIR="$work/pyi-cache"
export TAURI_CONFIG="{\"version\":\"$GOOLUX_NATIVE_VERSION\"}"
cargo build --manifest-path desktop/Cargo.toml --release --locked --target-dir "$PWD/dist/mac-target"
install -m755 "$PWD/dist/mac-target/release/goolux-desktop" "$contents/MacOS/"
python -m PyInstaller --clean --noconfirm --onedir --name goolux \
  --distpath "$work/frozen" --specpath "$work" --workpath "$work/pyi" \
  --collect-all xnloom --collect-all uvicorn --collect-all keyring --collect-submodules mcp.client --copy-metadata mcp \
  --copy-metadata goolux --copy-metadata keyring packaging/macos/launcher.py
mv "$work/frozen/goolux" "$contents/Helpers/runtime"
for size in 16 32 128 256 512; do
  sips -z "$size" "$size" desktop/icons/icon.png --out "$work/goolux.iconset/icon_${size}x${size}.png" >/dev/null
  double=$((2 * size))
  sips -z "$double" "$double" desktop/icons/icon.png --out "$work/goolux.iconset/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$work/goolux.iconset" -o "$contents/Resources/goolux.icns"
cp LICENSE NOTICE "$contents/Resources/"
python packaging/notices.py . "$contents/Resources/THIRD-PARTY.txt" desktop
cp "$(python -c 'import sysconfig; print(sysconfig.get_path("stdlib"))')/LICENSE.txt" "$contents/Resources/PYTHON-LICENSE.txt"
plutil -lint "$contents/Info.plist"
lipo "$contents/MacOS/goolux-desktop" -verify_arch "$arch"
lipo "$contents/Helpers/runtime/goolux" -verify_arch "$arch"
ln -s /Applications "$image/Applications"
name="goolux-$GOOLUX_VERSION-macos-$arch.dmg"
test ! -e "dist/$name"
# Prefer the native image command when available. Older runners only have hdiutil.
if diskutil image create from -h 2>&1 | grep -- '--volumeName' >/dev/null; then
  diskutil image create from --format UDZO --volumeName goolux "$image" "$work/$name" </dev/null
else
  hdiutil create -volname goolux -srcfolder "$image" -format UDZO "$work/$name" </dev/null
fi
hdiutil verify "$work/$name"
mkdir "$work/mounted"
hdiutil attach -readonly -nobrowse -mountpoint "$work/mounted" "$work/$name"
trap 'hdiutil detach "$work/mounted"' EXIT
ditto "$work/mounted/goolux.app" "$work/Test Install/goolux.app"
python packaging/macos/smoke.py "$work/Test Install/goolux.app"
mv "$work/$name" "dist/$name"
