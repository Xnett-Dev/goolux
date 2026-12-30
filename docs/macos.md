# macOS desktop candidate

The native arm64 build is for Apple Silicon. A native Intel runner can build
the x86_64 variant in a separate job. Each DMG contains the Tauri window
and the same web interface and Python harness as the other desktop builds.
No system Python is needed on the target. This candidate still requires
native acceptance, Developer ID signing and notarization before distribution.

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

Keep a copy of the previous signed app. Replace the whole app and confirm
that the same sessions reopen. To roll back, stop the server and restore
the prior app and its matching profile backup. To uninstall, disconnect
accounts first, stop the server and move the app to Trash. The user profile
remains on disk.
