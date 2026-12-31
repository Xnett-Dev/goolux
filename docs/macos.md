# macOS desktop for Apple Silicon

The [0.1.0a10 release](https://github.com/Xnett-Dev/goolux/releases/tag/v0.1.0a10) includes `goolux-0.1.0a10-macos-arm64.dmg`
for Apple Silicon. This first Mac preview includes Core and its Python runtime.
There is no Intel Mac download for this release.

**The app lacks Developer ID signing and Apple notarization.** Keep Gatekeeper
enabled. If macOS blocks the app, wait for a platform-signed release. Successful
launches in the release tests do not establish Gatekeeper acceptance after a browser download.

## Verify and install

1. Back up your profile. Download the DMG, `SHA256SUMS`, `SHA256SUMS.asc`
   and `goolux-release-key.asc` from the same release into an empty folder.
2. In Terminal, open that folder. Use GnuPG to [confirm the key fingerprint](installation.md#verify-the-download).
   Stop if it differs. Verify the signature, then calculate the DMG checksum.

   ```sh
   gpg --dearmor --output goolux-release.gpg goolux-release-key.asc
   gpgv --keyring "$PWD/goolux-release.gpg" SHA256SUMS.asc SHA256SUMS
   shasum -a 256 goolux-0.1.0a10-macos-arm64.dmg
   ```

3. Require a good signature and an exact match with the DMG entry in `SHA256SUMS`.
   GPG checks the release files. Gatekeeper checks the app separately.
4. Open the disk image, drag goolux.app to Applications and launch it from Finder.
   The installer version is `0.1.21`. Use a local model or connect to a harness over HTTPS.

Closing the window leaves Core running. Before replacing the app, quit it
and [stop the shared server](#profile-and-rollback).

## Build on a clean macOS runner

Check the desktop executable and bundled Core with the input path before
`-verify_arch`. Older Xcode tools read every argument after that flag as an architecture.

Use Xcode command line tools, Rust, Node 22 and Python 3.12. From the
release checkout, use the version, installer version and commit supplied by
the desktop workflow. Run these commands from the repository root.

```sh
(cd ui && npm ci --no-audit --no-fund && npm run build)
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install '.[server,keyring,mcp]' 'pyinstaller>=6.12,<7'
bash packaging/macos/build.sh
```

The build verifies the disk image and copies goolux.app from the mounted
volume into a temporary installation. A disposable profile checks the
bundled command, server reuse, authentication, version and shutdown.
The candidate appears under dist only after these checks.

## Native acceptance

If the initial macOS open event stalls, the app retries it once after three
seconds in the same process. This stops at window setup or the first Core
request. Check a cold start and repeated opens with a running server.
Verify the server process stays the same and the previous chat reopens.

On an approved build, open the DMG, drag goolux.app into Applications,
and open it in Finder. Follow the security prompts. Do not disable Gatekeeper.
Use the existing local model settings or pair a supported HTTPS server.
Check chat, file selection, approvals, session history, memory, team mode
and reconnect after quitting. Review every command carefully. Linux
bubblewrap isolation does not apply to macOS.

## Profile and rollback

The app uses the existing goolux or legacy profile under the user's config
and data directories. The default installed app uses Keychain for new
credentials. Unlock it before connecting. An explicit portable GOOLUX_HOME
profile uses its own private file instead.

Quitting the window leaves the shared server available to other clients.
Before upgrading or rolling back, finish jobs, back up the profile, quit
the app, then run the bundled command.

```sh
/Applications/goolux.app/Contents/Helpers/runtime/goolux stop
```

This is the first public Mac installer. For later upgrades, save your previous app.
Replace the whole app and confirm
that the same sessions reopen. To roll back, stop the server and restore
the prior app and its matching profile backup. To uninstall, disconnect
accounts first, stop the server and move the app to Trash. The user profile
remains on disk.
