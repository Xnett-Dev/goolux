# Windows desktop for x64

Download `goolux-0.1.0a10-windows-x64.exe` from the [0.1.0a10 release](https://github.com/Xnett-Dev/goolux/releases/tag/v0.1.0a10).
The installer version is `0.1.21`. This first Windows preview targets x64.
There is no Windows ARM64 download for this release.

**The EXE has no Authenticode publisher signature.** Keep SmartScreen enabled.
If Windows blocks installation, wait for a platform-signed release.

## Verify and install

1. Back up your profile. Save the EXE, `SHA256SUMS`, `SHA256SUMS.asc`
   and `goolux-release-key.asc` from the same release in a new folder.
2. Open PowerShell in that folder and use GnuPG to [confirm the release key fingerprint](installation.md#verify-the-download).
   Stop if it differs. Verify the signature and calculate the installer checksum.

   ```powershell
   gpg --dearmor --output goolux-release.gpg goolux-release-key.asc
   gpgv --keyring "$PWD/goolux-release.gpg" SHA256SUMS.asc SHA256SUMS
   Get-FileHash .\goolux-0.1.0a10-windows-x64.exe -Algorithm SHA256
   ```

3. Require a good signature and an exact match with the EXE entry in `SHA256SUMS`
   (letter case does not matter). GPG verification is separate from Windows publisher checks.
4. Run the installer for your account. Open goolux and choose your model in Settings.

## Build and test on Windows

Build only on a fresh native runner with the full CPython 3.12 distribution, MSVC Rust, the Windows SDK,
cargo-tauri 2, WebView2, Node and PowerShell 7.4 or newer. Build the common UI first with
`npm ci` and `npm run build` in `ui`. From the repository root, use the release workflow's
`GOOLUX_COMMIT`, canonical version and numeric Windows version.

    pwsh -File packaging/windows/build.ps1 -Version $version -NativeVersion $nativeVersion -Arch x64 -OutputDir dist
    pwsh -File packaging/windows/smoke.ps1 -Version $version -Installer "dist/goolux-$version-windows-x64.exe"

Building for ARM64 requires a native ARM64 runner and compatible dependency wheels.
The NSIS smoke test requires a disposable CI runner with a graphical session. It starts the actual window,
checks the authenticated loopback server, exercises user-bound encryption and removes the app.
The published x64 installer passed the native smoke test. A separate build of the same source
preserved a test profile across two installs and an uninstall.

## Profile and rollback

The per-user installer includes the same Tauri app, UI and harness. The app launches only its bundled
interpreter, with isolated imports. Settings, sessions and memory stay in the profile under
`%APPDATA%\goolux\xnett` or the existing legacy profile. DPAPI protects provider credentials and the local
server token for this Windows account. An earlier portable profile with unencrypted secrets needs manual
migration before use. Keep the profile private. Desktop processes belonging to your account can use it.

Use Settings to configure a local model or connect to a remote harness over HTTPS. The same approval
and workspace rules apply. POSIX terminals and Linux sandbox jobs need a compatible remote host.

This is the first public Windows installer. For future upgrades, keep a copy of this installer.
Close the app and stop its shared background server before updating or removing it. In the install directory run
`.\runtime\python.exe -I -X utf8 -m xnloom stop`. Back up the stopped profile. Keep the previous installer
and its corresponding profile backup together. Verify the new version, reconnect, open a test chat and check
that history survives. To roll back, stop the server, remove the new app, reinstall the previous verified build
and restore its matching profile on the same machine and account. Test upgrades and rollback on disposable
Windows before promotion. Never overwrite live user data during tests.
