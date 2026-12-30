# Run from a clean checkout on a native Windows runner with CPython, MSVC Rust and cargo-tauri.
param(
    [Parameter(Mandatory)][ValidatePattern('^[0-9][0-9a-z.]+$')][string]$Version,
    [Parameter(Mandatory)][ValidatePattern('^[0-9]+\.[0-9]+\.[0-9]+$')][string]$NativeVersion,
    [ValidateSet('x64','arm64')][string]$Arch = 'x64',
    [string]$OutputDir = 'dist'
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
if (!$IsWindows -or $PSVersionTable.PSVersion -lt [version]'7.4') { throw 'Use PowerShell 7.4 or newer on Windows.' }
$output = [IO.Path]::GetFullPath($OutputDir)
$root = Resolve-Path "$PSScriptRoot/../.."
Push-Location $root
try {
    $commit = git rev-parse HEAD
    if ($commit -cnotmatch '^[a-f0-9]{40}$' -or $env:GOOLUX_COMMIT -cne $commit) { throw 'Unexpected source commit.' }
    if (!(Test-Path 'src/xnloom/server/ui/index.html')) { throw 'Build ui first.' }
    $target = if ($Arch -eq 'arm64') { 'aarch64-pc-windows-msvc' } else { 'x86_64-pc-windows-msvc' }
    if ((rustc -vV) -notcontains "host: $target") { throw 'Use the native MSVC toolchain.' }
    $runtime = New-Item -ItemType Directory -Path desktop/build/runtime
    $env:PYTHONUTF8 = '1'
    python packaging/windows/runtime.py $runtime.FullName $Arch
    python -m pip wheel -w desktop/build/wheels '.[server,mcp]'
    python -m pip install --disable-pip-version-check --no-index --no-compile --target "$runtime/site" --find-links desktop/build/wheels "goolux[server,mcp]==$Version"
    python packaging/notices.py . "$runtime/THIRD-PARTY.txt" desktop
    Copy-Item LICENSE "$runtime/GOOLUX-LICENSE.txt"
    Copy-Item NOTICE "$runtime/NOTICE"
    $reported = & "$runtime/python.exe" -I -B -X utf8 -m xnloom --version
    if ($reported -cne "goolux $Version") { throw 'Packaged Core version mismatch.' }
    & "$runtime/python.exe" -I -B -X utf8 -c 'from xnloom.server import app; from xnloom.windows import seal, unseal; assert unseal(seal("probe")) == "probe"'
    @{version=$Version; nativeVersion=$NativeVersion; commit=$commit; arch=$Arch} |
        ConvertTo-Json | Set-Content "$runtime/release.json" -Encoding utf8NoBOM
    Set-Location desktop
    cargo tauri icon icons/icon.png --output build/icons
    @{
        version=$NativeVersion
        bundle=@{
            active=$true
            icon=@('build/icons/icon.ico','icons/icon.png')
            resources=@{'build/runtime/'='runtime/'}
            windows=@{ nsis=@{ installMode='currentUser'; installerIcon='build/icons/icon.ico' } }
        }
    } | ConvertTo-Json -Depth 6 | Set-Content build/windows.json -Encoding utf8NoBOM
    $env:CARGO_TARGET_DIR = "$root/desktop/target"
    $folder = "target/$target/release/bundle/nsis"
    if (Test-Path $folder) { throw 'Use a fresh bundle directory.' }
    cargo tauri build --ci --target $target --bundles nsis --config build/windows.json -- --locked
    $files = @(Get-ChildItem "$folder/*.exe")
    if ($files.Count -ne 1) { throw 'Expected one installer.' }
    New-Item -ItemType Directory -Path $output -Force | Out-Null
    $installer = "$output/goolux-$Version-windows-$Arch.exe"
    [IO.File]::Copy($files[0].FullName, $installer, $false)
    Get-FileHash $installer -Algorithm SHA256
} finally { Pop-Location }
