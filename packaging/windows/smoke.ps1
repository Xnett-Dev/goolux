# Disposable runner only. Do not share an existing user's install or profile.
param([Parameter(Mandatory)][string]$Installer, [Parameter(Mandatory)][string]$Version)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
if (!$IsWindows -or $env:CI -ne 'true' -or !$env:RUNNER_TEMP) { throw 'Requires a clean Windows CI runner.' }
$work = New-Item -Type Directory -Path (Join-Path $env:RUNNER_TEMP ([guid]::NewGuid().ToString()))
$env:GOOLUX_HOME = "$work/Profile å"
$install = "$work/Desktop test"
$exe = "$install/goolux-desktop.exe"
$core = "$install/runtime/python.exe"
$installerProcess = Start-Process -FilePath (Resolve-Path $Installer) -ArgumentList "/S /D=$install" -PassThru -Wait
if ($installerProcess.ExitCode -ne 0 -or !(Test-Path $exe)) { throw 'Desktop install failed.' }
try {
    $identity = Get-Content -Raw "$install/runtime/release.json" | ConvertFrom-Json
    if ($identity.commit -cne $env:GOOLUX_COMMIT -or $identity.version -cne $Version -or $identity.nativeVersion -cne $env:GOOLUX_NATIVE_VERSION) { throw 'Wrong installation.' }
    $binary = (Get-Item $exe).VersionInfo
    $numeric = "$($binary.FileMajorPart).$($binary.FileMinorPart).$($binary.FileBuildPart)"
    if ($numeric -cne $identity.nativeVersion) { throw 'Desktop binary version differs from release metadata.' }
    $actual = & $core -I -X utf8 -m xnloom --version
    if ($actual -cne "goolux $Version") { throw 'Wrong installed Core.' }
    python packaging/desktop_check.py $Version $core -I -X utf8 -m xnloom
    $window = Start-Process $exe -PassThru
    for ($attempt=0; $attempt -lt 45; $attempt++) {
        if ($window.HasExited) { throw 'Unexpected window exit.' }
        if (Test-Path "$env:GOOLUX_HOME/server.json") { break }
        Start-Sleep -Seconds 1
    }
    & $core -I -X utf8 -c 'from xnloom.server import local; from xnloom import config; row=local.running(); assert row and row["url"].startswith("http://127.0.0.1:"); config.set_secret("test","sample"); assert config.get_secret("test")=="sample"; config.set_secret("test",None)'
    $window.Refresh()
    if (!$window.CloseMainWindow() -or !$window.WaitForExit(15000)) { throw 'Desktop did not close.' }
} finally {
    & $core -I -X utf8 -m xnloom stop
    if (Test-Path "$env:GOOLUX_HOME/server.json") { throw 'Harness did not drain.' }
    $removal = Start-Process "$install/uninstall.exe" -ArgumentList '/S' -Wait -PassThru
    if ($removal.ExitCode -ne 0 -or (Test-Path $exe) -or (Test-Path $core)) { throw 'Uninstall failed.' }
    if (!(Test-Path "$env:GOOLUX_HOME/secrets.json")) { throw 'Uninstaller removed user profile.' }
}
