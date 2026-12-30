# Only for a fresh, isolated Windows CI machine without an existing installation.
$ErrorActionPreference = 'Stop'
$root = "$env:ProgramFiles\LensSync"
$key = 'HKLM:\SOFTWARE\Classes\CLSID\{761E0D51-B679-4563-85AD-A639C04C29D2}'
$meetKey = 'HKLM:\SOFTWARE\Classes\CLSID\{A3EC6127-92AD-4999-8666-912BD3E70010}'
if ((Test-Path $root) -or (Test-Path $key) -or (Test-Path $meetKey)) { throw 'Requires a clean Windows runner' }
function Invoke-Setup([string]$File) {
    $process = Start-Process -FilePath $File -ArgumentList '/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/SP-' -PassThru -Wait
    if ($process.ExitCode -ne 0) { throw "Unexpected installer exit $($process.ExitCode)" }
}
Invoke-Setup "$PSScriptRoot\..\artifacts\LensSync-Setup.exe"
$path = (Get-Item "$key\InprocServer32").GetValue('')
if ($path -ne "$root\LensSync.Camera.dll" -or !(Test-Path $path)) { throw 'Wrong camera COM path' }
if (!(Test-Path "$root\ui\index.html")) { throw 'Missing web bundle' }
foreach ($file in @('runtime/bin/java.exe','cloudflared.exe','lenssync-backend.jar')) {
    if (!(Test-Path "$root/$file")) { throw "Missing $file" }
}
node "$PSScriptRoot/test-quick.mjs" "$root"
if ($LASTEXITCODE -ne 0) { throw 'Installed quick pairing check failed' }
$desktop = Start-Process -FilePath "$root\LensSync.Desktop.exe" -PassThru
if (!$desktop.WaitForInputIdle(15000)) { throw 'No WPF message loop' }
Start-Sleep -Seconds 2
$desktop.Refresh()
if ($desktop.HasExited -or $desktop.MainWindowTitle -ne 'LensSync Desktop') { throw 'Desktop window did not open' }
if (!$desktop.CloseMainWindow() -or !$desktop.WaitForExit(12000) -or $desktop.ExitCode -ne 0) {
    throw 'Desktop did not exit cleanly'
}
Write-Output 'Verified application first-run window and normal close'
# An isolated runner can exercise a subsequent launch without touching a real
# account or service. The reserved .invalid host is mapped to installed files.
if ($env:GITHUB_ACTIONS -eq 'true') {
    $folder = Join-Path $env:LOCALAPPDATA 'LensSync'
    $config = Join-Path $folder 'studio.json'
    if (Test-Path $config) { throw 'Expected an unused runner profile' }
    $runtime = "${env:ProgramFiles(x86)}\Microsoft\EdgeWebView\Application\*\msedgewebview2.exe"
    if (Test-Path $runtime) {
        New-Item -Type Directory $folder -Force | Out-Null
        @{Site='https://lenssync.invalid'; Server='https://localhost:1'; Name='CI'} |
            ConvertTo-Json | Out-File $config -Encoding utf8NoBOM -NoClobber
        try {
            $studio = Start-Process -FilePath "$root\LensSync.Desktop.exe" -PassThru
            for ($i = 0; $i -lt 80; $i++) {
                Start-Sleep -Milliseconds 250
                $studio.Refresh()
                if ($studio.HasExited) { throw 'Desktop exited while loading the studio' }
                if ($studio.MainWindowTitle -eq 'Camera Studio - LensSync Desktop') { break }
            }
            if ($studio.MainWindowTitle -ne 'Camera Studio - LensSync Desktop') {
                throw 'The installed React studio did not report readiness over the WebView2 bridge'
            }
            if (!$studio.CloseMainWindow() -or !$studio.WaitForExit(12000) -or $studio.ExitCode -ne 0) {
                throw 'WebView2 studio did not exit cleanly'
            }
            Write-Output 'Verified installed React studio startup and WebView2 host message'
        } finally {
            Move-Item -LiteralPath $config -Destination "$env:RUNNER_TEMP\lenssync-ci-$([guid]::NewGuid()).json"
        }
    } else {
        Write-Warning 'This runner has no machine-wide WebView2 runtime. Studio startup unverified.'
    }
}
$meetPath = (Get-Item "$meetKey\InprocServer32").GetValue('')
if ($meetPath -ne "$root\LensSyncCamera.dll" -or !(Test-Path $meetPath)) { throw 'Wrong Meet camera COM path' }
python -m pip install --only-binary=:all: imageio-ffmpeg==0.6.0
if ($LASTEXITCODE -ne 0) { throw 'FFmpeg installation failed' }
$env:LENSSYNC_TEST_FFMPEG = python -c 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())'
if (!$env:LENSSYNC_TEST_FFMPEG -or !(Test-Path $env:LENSSYNC_TEST_FFMPEG)) { throw 'Missing FFmpeg' }
try {
    dotnet test "$PSScriptRoot\..\desktop\LensSync.Tests" -c Release --no-build --filter 'FullyQualifiedName~InstalledCameraTests' --logger 'console;verbosity=normal'
    if ($LASTEXITCODE -ne 0) { throw 'Meet camera capture failed' }
} finally {
    Remove-Item Env:LENSSYNC_TEST_FFMPEG
}
& "$PSScriptRoot\test-audio.ps1"
& "$PSScriptRoot\test-source.ps1"
Invoke-Setup "$root\unins000.exe"
if ((Test-Path $key) -or (Test-Path $path)) { throw 'Camera registration or binary remained after uninstall' }
if ((Test-Path $meetKey) -or (Test-Path $meetPath)) { throw 'Meet camera remained after uninstall' }
