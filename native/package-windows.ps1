$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$manifest = Join-Path $root 'src-tauri\Cargo.toml'
$dist = Join-Path $root 'dist'
$portable = Join-Path $dist 'LuciStudio-portable'
$exe = Join-Path $root 'src-tauri\target\release\luci-studio-native.exe'

# The Windows image these builds run on ships no UCRT app-local DLLs, so the
# gnullvm toolchain must link the CRT statically or the exe dies with
# STATUS_DLL_NOT_FOUND (0xC0000135) before any window appears.
# WebView2Loader.dll is a real runtime dependency and is copied beside the exe.
$env:RUSTFLAGS = '-C target-feature=+crt-static'

Write-Host '[1/3] Building portable release executable...'
cargo build --release --manifest-path $manifest
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

if (Test-Path -LiteralPath $portable) { Remove-Item -LiteralPath $portable -Recurse -Force }
New-Item -ItemType Directory -Path $portable -Force | Out-Null
Copy-Item -LiteralPath $exe -Destination (Join-Path $portable 'LuciStudio.exe') -Force
Copy-Item -LiteralPath (Join-Path $root 'target\release\WebView2Loader.dll') -Destination (Join-Path $portable 'WebView2Loader.dll') -Force
Copy-Item -LiteralPath (Join-Path $root 'README.md') -Destination (Join-Path $portable 'README.md') -Force
Set-Content -LiteralPath (Join-Path $portable 'portable.flag') -Value 'portable mode' -Encoding ascii
Write-Host "Portable build: $(Join-Path $portable 'LuciStudio.exe')"

Write-Host '[2/3] Creating portable ZIP...'
$zip = Join-Path $dist 'LuciStudio-portable.zip'
if (Test-Path -LiteralPath $zip) { Remove-Item -LiteralPath $zip -Force }
Compress-Archive -LiteralPath $portable -DestinationPath $zip -Force
Write-Host "Portable ZIP: $zip"

Write-Host '[3/3] Building Windows installer (requires Tauri CLI 2)...'
Push-Location (Join-Path $root 'src-tauri')
try {
    cargo tauri build
    if ($LASTEXITCODE -eq 0) {
        Write-Host "Installer created under $(Join-Path $root 'src-tauri\target\release\bundle\nsis\')"
    } else {
        Write-Host 'Installer build skipped or failed. Install Tauri CLI with: cargo install tauri-cli --version "^2"'
    }
} finally {
    Pop-Location
}
