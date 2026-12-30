# Windows desktop candidate

Build only on a fresh native runner with the full CPython 3.12 distribution, MSVC Rust, the Windows SDK,
cargo-tauri 2, WebView2, Node and PowerShell 7.4 or newer. Build the common UI first with
`npm ci` and `npm run build` in `ui`. From the repository root, use the release workflow's
`GOOLUX_COMMIT`, canonical version and numeric Windows version.

    pwsh -File packaging/windows/build.ps1 -Version $version -NativeVersion $nativeVersion -Arch x64 -OutputDir dist
    pwsh -File packaging/windows/smoke.ps1 -Version $version -Installer "dist/goolux-$version-windows-x64.exe"

Use arm64 with a native ARM64 runner and compatible dependency wheels. The candidate is unsigned.
The NSIS smoke test requires a disposable CI runner with a graphical session. It starts the actual window,
checks the authenticated loopback server, exercises user-bound encryption and removes the app.
Neither architecture has been verified on hardware yet.

The per-user installer includes the same Tauri app, UI and harness. The app launches only its bundled
interpreter, with isolated imports. Settings, sessions and memory stay in the profile under
`%APPDATA%\goolux\xnett` or the existing legacy profile. DPAPI protects provider credentials and the local
server token for this Windows account. An earlier portable profile with unencrypted secrets needs manual
migration before use. Keep the profile private. Desktop processes belonging to your account can use it.

Use Settings to configure a local model or connect to a remote harness over HTTPS. The same approval
and workspace rules apply. POSIX terminals and Linux sandbox jobs need a compatible remote host.

Close the app and stop its shared background server before updating or removing it. In the install directory run
`.\runtime\python.exe -I -X utf8 -m xnloom stop`. Back up the stopped profile. Keep the previous installer
and its corresponding profile backup together. Verify the new version, reconnect, open a test chat and check
that history survives. To roll back, stop the server, remove the new app, reinstall the previous verified build
and restore its matching profile on the same machine and account. Test upgrades and rollback on disposable
Windows before promotion. Never overwrite live user data during tests.
